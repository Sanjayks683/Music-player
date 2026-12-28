package app.afterglow.local

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import app.afterglow.R
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.media.LocalSource
import app.afterglow.ui.MainActivity

/** Plays the audio files on the tablet, in the background too, with the usual media notification. */
@OptIn(UnstableApi::class)
class LocalPlayerService : MediaSessionService() {
    private lateinit var player: ExoPlayer
    private lateinit var session: MediaSession
    private var errorsInARow = 0

    override fun onCreate() {
        super.onCreate()
        setMediaNotificationProvider(
            DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.ic_stat_afterglow) },
        )
        player = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                /* handleAudioFocus = */ true,
            )
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .build()
        player.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) = skipBroken(error)
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) errorsInARow = 0
            }
        })
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        session = MediaSession.Builder(this, player).setSessionActivity(open).build()
        // Nobody binds to this service, so the notification has to be told about the session.
        addSession(session)
        app.hub.attachLocal(LocalSource(packageName, player, app.hub::requestRefresh))
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        if (intent?.action == ACTION_PLAY) {
            pending?.let { (tracks, index) -> start(tracks, index) }
            pending = null
        }
        return START_NOT_STICKY
    }

    private fun start(tracks: List<LocalTrack>, index: Int) {
        errorsInARow = 0
        player.setMediaItems(tracks.map(::item), index.coerceIn(tracks.indices), 0)
        player.prepare()
        player.play()
    }

    private fun item(t: LocalTrack) = MediaItem.Builder()
        .setMediaId(t.id.toString())
        .setUri(t.uri)
        .setMediaMetadata(
            MediaMetadata.Builder()
                .setTitle(t.title)
                .setArtist(t.artist)
                .setAlbumTitle(t.album)
                .setDurationMs(t.durationMs)
                .setArtworkUri("content://media/external/audio/albumart/${t.albumId}".toUri())
                .setIsPlayable(true)
                .build(),
        )
        .build()

    /** A missing or damaged file should not end the music. */
    private fun skipBroken(error: PlaybackException) {
        Log.w(TAG, "Could not play ${player.currentMediaItem?.mediaId}", error)
        if (++errorsInARow > 5 || !player.hasNextMediaItem()) return
        player.seekToNextMediaItem()
        player.prepare()
        player.play()
    }

    override fun onDestroy() {
        app.hub.detachLocal()
        session.release()
        player.release()
        super.onDestroy()
    }

    companion object {
        private const val ACTION_PLAY = "app.afterglow.PLAY"

        /** Handed over in memory: a long queue does not fit into an Intent. Main thread only. */
        private var pending: Pair<List<LocalTrack>, Int>? = null

        /** Call while one of our screens is visible. */
        fun play(context: Context, tracks: List<LocalTrack>, index: Int) {
            if (tracks.isEmpty()) return
            pending = tracks to index
            try {
                context.startService(Intent(context, LocalPlayerService::class.java).setAction(ACTION_PLAY))
            } catch (e: IllegalStateException) {
                pending = null
                Log.w(TAG, "Not allowed to start playback from the background", e)
            }
        }
    }
}
