package app.afterglow.media

import android.app.ActivityOptions
import android.app.Notification
import android.app.PendingIntent
import android.app.SearchManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.MediaStore
import android.service.notification.StatusBarNotification
import android.util.Log
import android.view.KeyEvent
import androidx.core.content.ContextCompat
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.core.Position
import app.afterglow.core.PositionFix
import app.afterglow.core.SessionInfo
import app.afterglow.core.SessionPicker
import app.afterglow.mainHandler
import app.afterglow.ui.MainActivity
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * One view of whatever plays on the tablet: picks the session to follow, evens out the habits of different players and
 * tells everybody who listens. Main thread only, except [media].
 */
class MediaHub(private val context: Context) {
    private val sessions = context.getSystemService(MediaSessionManager::class.java)
    private val audio = context.getSystemService(AudioManager::class.java)
    private val listeners = CopyOnWriteArrayList<(Media?) -> Unit>()
    private val remote = LinkedHashMap<MediaSession.Token, RemoteSource>()
    private val hints = HashMap<String, NotificationHint>()
    private val labels = HashMap<String, String>()
    private val covers = object : LinkedHashMap<String, String>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<String, String>) = size > 64
    }
    private var local: LocalSource? = null
    private var current: MediaSource? = null
    private var watchers = 0
    /** The volume last asked for and the step it became, so a slider being dragged does not snap back to the step. */
    private var asked: Pair<Int, Double>? = null

    /**
     * Where a seek was aimed. Players take a moment to confirm one; until then this counts as the position, so the
     * lyrics jump at once and two quick skips add up.
     */
    private class Aim(val key: String, val posMs: Long, val at: Long)
    private var aim: Aim? = null
    private var lastRawKey = ""
    private var lastRawPos = -1L
    private var lastRawAt = -1L

    @Volatile
    var media: Media? = null
        private set

    /** Other players seen since the app started, for choosing which ones to follow. */
    @Volatile
    var knownApps: List<Map<String, String>> = emptyList()
        private set

    val playing get() = media?.playing == true

    /** Audio session to analyse: that of our own player, or 0 for everything the tablet plays. */
    val audioSession: Int get() = (current as? LocalSource)?.audioSession ?: 0

    private val refresh = Runnable { refresh() }
    private val settle = Runnable { refresh() }
    private val heartbeat = object : Runnable {
        override fun run() {
            if (playing) refresh()
            mainHandler.postDelayed(this, HEARTBEAT_MS)
        }
    }
    private val onSessions = MediaSessionManager.OnActiveSessionsChangedListener { follow(it.orEmpty()) }

    init {
        ContextCompat.registerReceiver(
            context,
            object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent) = requestRefresh()
            },
            IntentFilter("android.media.VOLUME_CHANGED_ACTION"),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        audio.registerAudioDeviceCallback(
            object : AudioDeviceCallback() {
                override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) = requestRefresh()
                override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) = requestRefresh()
            },
            mainHandler,
        )
        context.app.config.onChange { requestRefresh() }
    }

    fun onChange(f: (Media?) -> Unit) {
        listeners += f
    }

    fun offChange(f: (Media?) -> Unit) {
        listeners -= f
    }

    private val queueListeners = CopyOnWriteArrayList<(UpNext) -> Unit>()

    /** What the player will play next, as far as it says. */
    var queue = UpNext("", emptyList())
        private set

    fun onQueue(f: (UpNext) -> Unit) {
        queueListeners += f
    }

    fun offQueue(f: (UpNext) -> Unit) {
        queueListeners -= f
    }

    /** While somebody watches, positions are read again now and then, in case a player forgot to report a change. */
    fun watch(on: Boolean) {
        watchers = (watchers + if (on) 1 else -1).coerceAtLeast(0)
        if (on && watchers == 1) mainHandler.postDelayed(heartbeat, HEARTBEAT_MS)
        if (watchers == 0) mainHandler.removeCallbacks(heartbeat)
        if (on) requestRefresh()
    }

    // Sources

    /** Notification access is there: start following other apps. */
    fun connect(listener: ComponentName) {
        try {
            sessions.removeOnActiveSessionsChangedListener(onSessions)
            sessions.addOnActiveSessionsChangedListener(onSessions, listener, mainHandler)
            follow(sessions.getActiveSessions(listener))
        } catch (e: SecurityException) {
            Log.w(TAG, "No notification access", e)
        }
    }

    fun disconnect() {
        sessions.removeOnActiveSessionsChangedListener(onSessions)
        follow(emptyList())
    }

    private var refreshing = false

    private fun follow(controllers: List<MediaController>) {
        // Connect only to Spotify so no other app can hijack playback position or lyrics.
        val theirs = controllers.filter { it.packageName in SPOTIFY_PACKAGES }
        val tokens = theirs.mapTo(HashSet()) { it.sessionToken }
        remote.entries.removeAll { (token, source) -> (token !in tokens).also { if (it) source.close() } }
        theirs.forEachIndexed { i, c ->
            remote.getOrPut(c.sessionToken) { RemoteSource(c, i, hints::get, ::requestRefresh, ::drop, ::requestRefreshNow) }
        }
        val seen = theirs.map { it.packageName }.distinct().filter { p -> knownApps.none { it["app"] == p } }
        if (seen.isNotEmpty()) knownApps = knownApps + seen.map { mapOf("app" to it, "label" to label(it)) }
        requestRefresh()
    }

    private fun drop(source: RemoteSource) {
        remote.remove(source.controller.sessionToken)?.close()
        requestRefresh()
    }

    fun attachLocal(source: LocalSource) {
        local?.close()
        local = source
        requestRefresh()
    }

    fun detachLocal() {
        local?.close()
        local = null
        requestRefresh()
    }

    fun onNotification(sbn: StatusBarNotification) {
        val n = sbn.notification
        if (!n.isMedia() || sbn.packageName !in SPOTIFY_PACKAGES) return
        val text = { k: String -> n.extras.getCharSequence(k)?.toString()?.trim().orEmpty() }
        hints[sbn.packageName] = NotificationHint(text(Notification.EXTRA_TITLE), text(Notification.EXTRA_TEXT), n.getLargeIcon(), n.contentIntent)
        if (remote.values.any { it.pkg == sbn.packageName }) requestRefresh()
    }

    fun onNotificationGone(pkg: String) {
        hints.remove(pkg)
    }

    // State

    /** Players send title, state and cover in separate steps and any order. Wait a moment, then read it all at once. */
    fun requestRefresh() {
        if (!mainHandler.hasCallbacks(refresh)) mainHandler.postDelayed(refresh, DEBOUNCE_MS)
    }

    /** New tracks bypass debounce so lyrics start fetching immediately on midway song switches. */
    private fun requestRefreshNow() {
        mainHandler.removeCallbacks(refresh)
        if (!refreshing) refresh()
    }

    private fun refresh() {
        refreshing = true
        try {
            refreshInner()
        } finally {
            refreshing = false
        }
    }

    private fun refreshInner() {
        val now = SystemClock.elapsedRealtime()
        val all: List<MediaSource> = listOfNotNull(local) + remote.values
        val tracks = all.associateWith {
            try {
                it.read(now)
            } catch (e: RuntimeException) {
                Log.w(TAG, "Could not read ${it.pkg}", e)
                null
            }
        }
        val infos = all.map {
            SessionInfo(it, it.pkg, tracks[it]?.fix?.playing == true, it.startedAt, it.touchedAt, tracks[it] != null, it.own)
        }
        val source = SessionPicker.pick(infos, context.app.config.value.allowApps, current)?.id
        val track = tracks[source]
        val before = media
        current = source
        if (source == null || track == null) {
            media = null
            aim = null
            lastRawKey = ""
            lastRawPos = -1L
            lastRawAt = -1L
            follow(UpNext("", emptyList()))
            if (before != null) tell()
            return
        }

        // After a seek, even an unchanged report is meaningful: the player may have rejected it.
        val confirmingSeek = aim != null
        val rawFix = settled(track, now)
        val sameTrackPlay = before != null && before.key == track.key && before.playing == rawFix.playing &&
            abs(before.fix.speed - rawFix.speed) <= 0.01 && !confirmingSeek
        // Players emit refreshes for volume, cover art, cast info and extras; reuse the anchor if playback didn't move.
        val unchanged = sameTrackPlay && rawFix.playing && track.key == lastRawKey &&
            track.rawPosMs == lastRawPos && track.rawUpdatedAt == lastRawAt
        // Classic Spotify Android glitch: old posMs re-emitted with a newer timestamp (e.g. 2:44 snaps back to 2:14).
        val staleBackward = sameTrackPlay && rawFix.playing && track.key == lastRawKey &&
            track.rawPosMs >= 2_000L && track.rawPosMs == lastRawPos &&
            track.rawUpdatedAt > lastRawAt + 1_500L &&
            rawFix.positionAt(now) < before!!.fix.positionAt(now) - 1_500L
        val fix = if (unchanged || staleBackward) before!!.fix else rawFix
        if (!unchanged && !staleBackward) {
            lastRawKey = track.key
            lastRawPos = track.rawPosMs
            lastRawAt = track.rawUpdatedAt
        }
        val jumped = before != null && abs(fix.positionAt(now) - before.fix.positionAt(now)) > 1_000L
        val snap = before == null || before.key != track.key || before.playing != fix.playing ||
            abs(before.fix.speed - fix.speed) > 0.01 || jumped || confirmingSeek
        media = Media(
            key = track.key,
            title = track.title,
            artist = track.artist,
            album = track.album,
            durationMs = track.durationMs,
            fix = fix,
            app = source.pkg,
            appLabel = label(source.pkg),
            art = covers[track.key].orEmpty(),
            volume = volume(source),
            canSkip = track.canSkip,
            canSeek = track.canSeek,
            bt = isBluetoothOutput(),
            snap = snap,
        )
        context.app.art.request(track.key, track.art, ::onCover)
        // Look again shortly after a change: the length, the cover and the first position tend to trickle in.
        if (before?.key != track.key || (track.durationMs == 0L && (before?.playing != playing || before?.durationMs != 0L))) {
            mainHandler.removeCallbacks(settle)
            mainHandler.postDelayed(settle, if (before?.key != track.key) SETTLE_MS else 900L)
        }
        tell()
        follow(UpNext(track.key, source.upNext()))
    }

    private fun follow(next: UpNext) {
        if (next == queue) return
        queue = next
        queueListeners.forEach { it(next) }
    }

    private fun onCover(key: String, url: String) {
        if (covers.put(key, url) == url) return
        val m = media ?: return
        if (m.key == key) {
            media = m.copy(art = url, snap = false)
            tell()
        }
    }

    private fun tell() {
        val m = media
        listeners.forEach { it(m) }
    }

    private fun label(pkg: String) = labels.getOrPut(pkg) {
        try {
            val pm = context.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (_: PackageManager.NameNotFoundException) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }

    // Controls

    fun toggle() = if (playing) pause() else play()
    fun play() = act(KeyEvent.KEYCODE_MEDIA_PLAY) { play() }
    fun pause() = act(KeyEvent.KEYCODE_MEDIA_PAUSE) { pause() }
    fun next() = act(KeyEvent.KEYCODE_MEDIA_NEXT) { next() }
    fun previous() = act(KeyEvent.KEYCODE_MEDIA_PREVIOUS) { previous() }

    fun seek(seconds: Double) {
        if (seconds.isFinite()) jump((seconds * 1000).toLong().coerceAtLeast(0))
    }

    fun skip(seconds: Double) {
        val m = media ?: return
        jump(Position.skip(m.fix, (seconds * 1000).toLong(), m.durationMs, SystemClock.elapsedRealtime()))
    }

    private fun jump(ms: Long) {
        val m = media ?: return
        if (!m.canSeek) return
        val target = if (m.durationMs > 0) ms.coerceAtMost(m.durationMs) else ms
        val now = SystemClock.elapsedRealtime()
        aim = Aim(m.key, target, now)
        media = m.copy(fix = m.fix.copy(posMs = target, atMs = now), snap = true)
        tell()
        mainHandler.removeCallbacks(settle)
        mainHandler.postDelayed(settle, AIM_MS + 50)
        act(null) { seekTo(target) }
    }

    private fun settled(track: TrackState, now: Long): PositionFix {
        val a = aim ?: return track.fix
        val aimed = track.fix.copy(posMs = a.posMs, atMs = a.at)
        val there = abs(track.fix.positionAt(now) - aimed.positionAt(now)) < 1_500
        if (a.key == track.key && !there && now - a.at < AIM_MS) return aimed
        aim = null
        return track.fix
    }

    /** With nothing to follow, a media key at least wakes the player used last. */
    private fun act(key: Int?, f: MediaSource.() -> Unit) {
        val source = current
        try {
            if (source != null) {
                source.f()
            } else if (key != null) {
                audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key))
                audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key))
            }
        } catch (e: RuntimeException) {
            Log.w(TAG, "The player did not take the command", e)
        }
        requestRefresh()
    }

    private fun volume(source: MediaSource): Double {
        source.remoteVolume()?.let { return it }
        val step = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        asked?.let { if (it.first == step) return it.second }
        return step / audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1).toDouble()
    }

    fun setVolume(value: Double) {
        if (!value.isFinite()) return
        val v = value.coerceIn(0.0, 1.0)
        val source = current
        if (source?.remoteVolume() != null) {
            source.setRemoteVolume(v)
            return
        }
        val step = (v * audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).roundToInt()
        asked = step to v
        if (step == audio.getStreamVolume(AudioManager.STREAM_MUSIC)) return
        try {
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, step, 0)
        } catch (e: SecurityException) {
            Log.w(TAG, "Volume is locked by Do not disturb", e)
        }
    }

    /** Asks the active Spotify media session to search and play in the background. Returns false if no Spotify session is active. */
    fun playSearchInBackground(query: String, title: String = "", artist: String = "", album: String = ""): Boolean {
        val source = current as? RemoteSource ?: return false
        val extras = searchExtras(query, title, artist, album)
        return try {
            source.playFromSearch(query, extras)
            mainHandler.removeCallbacks(settle)
            mainHandler.postDelayed(settle, 600L)
            mainHandler.postDelayed({ requestRefresh() }, 1_800L)
            true
        } catch (e: RuntimeException) {
            Log.w(TAG, "Spotify did not accept playFromSearch", e)
            false
        }
    }

    /** Launches Spotify directly with a play-from-search or in-app search intent. [from] must be visible. */
    fun openSpotifySearch(from: Context, query: String, title: String = "", artist: String = "", album: String = "", autoPlay: Boolean = true) {
        val pkg = spotifyPackage()
        if (autoPlay && pkg != null) {
            val playIntent = Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).apply {
                setPackage(pkg)
                putExtras(searchExtras(query, title, artist, album))
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (tryStart(from, playIntent)) return
        }
        val searchIntent = Intent(Intent.ACTION_VIEW, Uri.parse("spotify:search:${Uri.encode(query)}")).apply {
            if (pkg != null) setPackage(pkg)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (tryStart(from, searchIntent)) return
        openPlayer(from)
    }

    private fun searchExtras(query: String, title: String, artist: String, album: String) = Bundle().apply {
        putString(SearchManager.QUERY, query)
        putString(MediaStore.EXTRA_MEDIA_FOCUS, if (title.isNotEmpty()) "vnd.android.cursor.item/audio" else "vnd.android.cursor.item/*")
        if (title.isNotEmpty()) putString(MediaStore.EXTRA_MEDIA_TITLE, title)
        if (artist.isNotEmpty()) putString(MediaStore.EXTRA_MEDIA_ARTIST, artist)
        if (album.isNotEmpty()) putString(MediaStore.EXTRA_MEDIA_ALBUM, album)
    }

    private fun spotifyPackage(): String? = SPOTIFY_PACKAGES.firstOrNull { pkg ->
        context.packageManager.getLaunchIntentForPackage(pkg) != null
    }

    private fun tryStart(from: Context, intent: Intent): Boolean = try {
        from.startActivity(intent)
        true
    } catch (e: RuntimeException) {
        Log.w(TAG, "Could not open Spotify intent ${intent.action}", e)
        false
    }

    /** Opens Spotify (or the active player). [from] must be visible. */
    fun openPlayer(from: Context) {
        val source = current
        if (source is RemoteSource) {
            val intents = listOfNotNull(source.controller.sessionActivity, hints[source.pkg]?.open)
            if (intents.any { send(from, it) }) return
            val launch = context.packageManager.getLaunchIntentForPackage(source.pkg) ?: return
            tryStart(from, launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } else {
            val pkg = spotifyPackage()
            val launch = pkg?.let { context.packageManager.getLaunchIntentForPackage(it) }
            if (launch != null) {
                tryStart(from, launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } else {
                from.startActivity(Intent(from, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
    }

    private fun send(from: Context, intent: PendingIntent): Boolean = try {
        // Since Android 14 the sender has to lend its right to open a screen.
        val options = if (Build.VERSION.SDK_INT >= 34) {
            ActivityOptions.makeBasic()
                .setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
                .toBundle()
        } else {
            null
        }
        intent.send(from, 0, null, null, null, null, options)
        true
    } catch (e: PendingIntent.CanceledException) {
        Log.i(TAG, "The player's own screen is gone", e)
        false
    }

    private fun isBluetoothOutput(): Boolean = try {
        audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { d ->
            when (d.type) {
                AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_HEARING_AID -> true
                else -> (Build.VERSION.SDK_INT >= 31 && (d.type == AudioDeviceInfo.TYPE_BLE_HEADSET || d.type == AudioDeviceInfo.TYPE_BLE_SPEAKER)) ||
                    (Build.VERSION.SDK_INT >= 33 && d.type == AudioDeviceInfo.TYPE_BLE_BROADCAST)
            }
        }
    } catch (_: RuntimeException) {
        false
    }

    private companion object {
        const val DEBOUNCE_MS = 60L
        const val SETTLE_MS = 350L
        const val AIM_MS = 1_500L
        const val HEARTBEAT_MS = 1_500L
        val SPOTIFY_PACKAGES = setOf(
            "com.spotify.music",
            "com.spotify.lite",
            "com.spotify.music.canary",
            "com.spotify.music.debug",
        )
    }
}
