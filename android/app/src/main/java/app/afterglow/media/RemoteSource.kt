package app.afterglow.media

import android.app.PendingIntent
import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.drawable.Icon
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Bundle
import android.os.SystemClock
import androidx.core.net.toUri
import app.afterglow.core.PlayState
import app.afterglow.core.Position
import app.afterglow.core.PositionReport
import app.afterglow.mainHandler
import kotlin.math.roundToInt

/** What a media notification says, for sessions that leave things out. */
data class NotificationHint(val title: String, val text: String, val icon: Icon?, val open: PendingIntent?)

/** Follows another app's media session. Main thread only. */
class RemoteSource(
    val controller: MediaController,
    /** Position in the system's list, which starts with the session most relevant now. */
    order: Int,
    private val hint: (pkg: String) -> NotificationHint?,
    private val onChange: () -> Unit,
    private val onGone: (RemoteSource) -> Unit,
    private val onTrack: () -> Unit = onChange,
) : MediaController.Callback(), MediaSource {
    override val pkg: String = controller.packageName
    override val own = false
    override var startedAt = SystemClock.elapsedRealtime() - order
        private set
    override var touchedAt = startedAt
        private set

    private var lastState = PlayState.PAUSED
    private var stalledSince = 0L
    private var stateAt = 0L
    private var metadataAt = 0L
    private var key: String? = null
    private var trackAt = 0L
    private var durationMs = 0L
    private var previousDurationMs = 0L
    private var playing = "" to ""

    /** The player's queue, asked for once and then kept up to date by the player: it can be thousands of rows long. */
    private var queue: List<QueueRow>? = null
    private var row = -1

    init {
        controller.registerCallback(this, mainHandler)
        lastState = classify(controller.playbackState?.state, startedAt)
    }

    override fun onPlaybackStateChanged(state: PlaybackState?) {
        val now = SystemClock.elapsedRealtime()
        stateAt = now
        touchedAt = now
        track(classify(state?.state, now), now)
        onChange()
    }

    override fun onMetadataChanged(metadata: MediaMetadata?) {
        metadataAt = SystemClock.elapsedRealtime()
        touchedAt = metadataAt
        val title = metadata.text(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
        val artist = metadata.text(
            MediaMetadata.METADATA_KEY_ARTIST,
            MediaMetadata.METADATA_KEY_ALBUM_ARTIST,
            MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE,
            MediaMetadata.METADATA_KEY_AUTHOR,
        )
        if ((title.isNotEmpty() || artist.isNotEmpty()) && (title to artist) != playing) {
            onTrack()
        } else {
            onChange()
        }
    }

    override fun onQueueChanged(queue: MutableList<MediaSession.QueueItem>?) {
        this.queue = Queues.read(queue)
        row = -1
        onChange()
    }

    override fun onAudioInfoChanged(info: MediaController.PlaybackInfo) = onChange()

    override fun onExtrasChanged(extras: Bundle?) = onChange()

    override fun onSessionDestroyed() = onGone(this)

    private fun track(next: PlayState, now: Long) {
        if (next != PlayState.PAUSED && lastState == PlayState.PAUSED) startedAt = now
        lastState = next
    }

    private fun classify(state: Int?, now: Long): PlayState = when (state) {
        PlaybackState.STATE_PLAYING, PlaybackState.STATE_FAST_FORWARDING, PlaybackState.STATE_REWINDING -> {
            stalledSince = 0
            PlayState.PLAYING
        }
        PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING, PlaybackState.STATE_SKIPPING_TO_NEXT,
        PlaybackState.STATE_SKIPPING_TO_PREVIOUS, PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM,
        -> {
            // Between two songs or brief streaming blips, hold PLAYING briefly so lyrics don't freeze and jerk forward.
            if (lastState == PlayState.PAUSED) {
                PlayState.PAUSED
            } else {
                if (stalledSince == 0L) stalledSince = now
                val stalledFor = now - stalledSince
                when {
                    stalledFor < STALL_GRACE_MS -> PlayState.PLAYING
                    stalledFor < STALL_LIMIT_MS -> PlayState.STALLED
                    else -> PlayState.PAUSED
                }
            }
        }
        else -> {
            stalledSince = 0
            PlayState.PAUSED
        }
    }

    override fun read(now: Long): TrackState? {
        val meta = controller.metadata
        val state = controller.playbackState
        track(classify(state?.state, now), now)
        val note = hint(pkg)

        var title = meta.text(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
        var artist = meta.text(
            MediaMetadata.METADATA_KEY_ARTIST,
            MediaMetadata.METADATA_KEY_ALBUM_ARTIST,
            MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE,
            MediaMetadata.METADATA_KEY_AUTHOR,
        )
        if (title.isEmpty() && artist.isEmpty() && note != null) {
            title = note.title
            artist = note.text
        }
        if (title.isEmpty() && artist.isEmpty()) return null

        val duration = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION)?.coerceAtLeast(0) ?: 0
        playing = title to artist
        // Album and duration often come late; they must not make it look like another song.
        val nextKey = "$pkg|$title|$artist"
        if (nextKey != key) {
            trackAt = if (key == null) 0 else if (metadataAt > trackAt) metadataAt else now
            previousDurationMs = durationMs
            key = nextKey
        }
        durationMs = duration

        val fix = Position.resolve(
            PositionReport(
                posMs = state?.position ?: -1,
                updatedAt = state?.lastPositionUpdateTime ?: 0,
                speed = state?.playbackSpeed?.toDouble() ?: 1.0,
                state = lastState,
                stateAt = stateAt,
                trackAt = trackAt,
                durationMs = duration,
                previousDurationMs = previousDurationMs,
            ),
            now,
        )
        val actions = state?.actions ?: 0
        return TrackState(
            key = nextKey,
            title = title,
            artist = artist,
            album = meta.text(MediaMetadata.METADATA_KEY_ALBUM),
            durationMs = duration,
            fix = fix,
            canSkip = actions == 0L || actions and PlaybackState.ACTION_SKIP_TO_NEXT != 0L,
            canSeek = actions and PlaybackState.ACTION_SEEK_TO != 0L,
            art = art(meta, note?.takeIf { it.title == title }),
            rawPosMs = state?.position ?: -1L,
            rawUpdatedAt = state?.lastPositionUpdateTime ?: 0L,
        )
    }

    override fun upNext(): List<QueuedTrack> {
        val rows = queue ?: try {
            Queues.read(controller.queue)
        } catch (_: RuntimeException) {
            // Too long for one transaction, or packed in a way only the player can unpack.
            emptyList()
        }.also { queue = it }
        if (rows.isEmpty()) return emptyList()
        val (title, artist) = playing
        val active = controller.playbackState?.activeQueueItemId ?: MediaSession.QueueItem.UNKNOWN_ID.toLong()
        // Search on from the row before, so that a song that is in the list twice is not taken for its first self.
        row = Queues.at(rows, active, title, artist, row - 1)
        return Queues.after(rows, active, title, artist, row - 1)
    }

    private fun art(meta: MediaMetadata?, note: NotificationHint?): List<ArtSource> = buildList {
        val bitmap: Bitmap? = BITMAP_KEYS.firstNotNullOfOrNull { meta?.getBitmap(it) }
        if (bitmap != null) add(ArtSource.Picture(bitmap))
        for (k in URI_KEYS) {
            val uri = meta?.getString(k)?.takeIf { it.isNotBlank() }?.toUri() ?: continue
            // Web addresses are left alone: this app talks to the lyrics service and nothing else.
            if (uri.scheme == ContentResolver.SCHEME_CONTENT) add(ArtSource.Content(uri))
        }
        note?.icon?.let { add(ArtSource.Symbol(it)) }
    }.distinct()

    private fun MediaMetadata?.text(vararg keys: String): String =
        keys.firstNotNullOfOrNull { k -> this?.getText(k)?.toString()?.trim()?.takeIf { it.isNotEmpty() } } ?: ""

    override fun play() = controller.transportControls.play()
    override fun pause() = controller.transportControls.pause()
    override fun next() = controller.transportControls.skipToNext()
    override fun previous() = controller.transportControls.skipToPrevious()
    override fun seekTo(ms: Long) = controller.transportControls.seekTo(ms)
    override fun playFromSearch(query: String, extras: Bundle) = controller.transportControls.playFromSearch(query, extras)

    /** Set while casting to a speaker or TV. */
    private val remoteInfo
        get() = controller.playbackInfo?.takeIf {
            it.playbackType == MediaController.PlaybackInfo.PLAYBACK_TYPE_REMOTE && it.maxVolume > 0
        }

    override fun remoteVolume(): Double? = remoteInfo?.let { it.currentVolume.toDouble() / it.maxVolume }

    override fun setRemoteVolume(v: Double) {
        remoteInfo?.let { controller.setVolumeTo((v * it.maxVolume).roundToInt(), 0) }
    }

    override fun close() = controller.unregisterCallback(this)

    companion object {
        const val STALL_GRACE_MS = 600L
        const val STALL_LIMIT_MS = 10_000L
        private val BITMAP_KEYS = listOf(
            MediaMetadata.METADATA_KEY_ALBUM_ART, MediaMetadata.METADATA_KEY_ART, MediaMetadata.METADATA_KEY_DISPLAY_ICON,
        )
        private val URI_KEYS = listOf(
            MediaMetadata.METADATA_KEY_ALBUM_ART_URI, MediaMetadata.METADATA_KEY_ART_URI, MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI,
        )
    }
}
