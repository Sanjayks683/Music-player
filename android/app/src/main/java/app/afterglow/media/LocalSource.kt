package app.afterglow.media

import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import app.afterglow.core.PlayState
import app.afterglow.core.Position
import app.afterglow.core.PositionReport
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.util.UnstableApi

/** Our own player, read directly. That is more exact than its media session and needs no notification access. */
@OptIn(UnstableApi::class)
class LocalSource(override val pkg: String, private val player: ExoPlayer, private val onChange: () -> Unit) : MediaSource, Player.Listener {
    override val own = true
    override var startedAt = 0L
        private set
    override var touchedAt = SystemClock.elapsedRealtime()
        private set
    private var last = PlayState.PAUSED

    /** For the beat analyser. 0 until the player has one. */
    val audioSession: Int get() = player.audioSessionId

    init {
        player.addListener(this)
    }

    override fun onEvents(player: Player, events: Player.Events) {
        touchedAt = SystemClock.elapsedRealtime()
        update()
        onChange()
    }

    private fun update() {
        val next = when {
            player.isPlaying -> PlayState.PLAYING
            player.playWhenReady && player.playbackState == Player.STATE_BUFFERING -> PlayState.STALLED
            else -> PlayState.PAUSED
        }
        if (next != PlayState.PAUSED && last == PlayState.PAUSED) startedAt = SystemClock.elapsedRealtime()
        last = next
    }

    override fun read(now: Long): TrackState? {
        val item = player.currentMediaItem ?: return null
        update()
        val meta = item.mediaMetadata
        val duration = player.duration.takeIf { it != C.TIME_UNSET } ?: meta.durationMs ?: 0
        val fix = Position.resolve(
            PositionReport(
                posMs = player.currentPosition,
                updatedAt = now,
                speed = player.playbackParameters.speed.toDouble(),
                state = last,
                stateAt = now,
                trackAt = 0,
                durationMs = duration,
                previousDurationMs = 0,
            ),
            now,
        )
        return TrackState(
            key = "$pkg|${item.mediaId}",
            title = meta.title?.toString().orEmpty(),
            artist = meta.artist?.toString().orEmpty(),
            album = meta.albumTitle?.toString().orEmpty(),
            durationMs = duration,
            fix = fix,
            canSkip = player.hasNextMediaItem(),
            canSeek = player.isCurrentMediaItemSeekable,
            art = item.localConfiguration?.uri?.let { listOf(ArtSource.Thumbnail(it.toString().toUri())) }.orEmpty(),
        )
    }

    override fun upNext(): List<QueuedTrack> {
        val timeline = player.currentTimeline
        if (timeline.isEmpty) return emptyList()
        // Repeating one song is no reason not to know the next.
        val repeat = if (player.repeatMode == Player.REPEAT_MODE_ONE) Player.REPEAT_MODE_OFF else player.repeatMode
        val first = player.currentMediaItemIndex
        val out = ArrayList<QueuedTrack>()
        var i = first
        while (out.size < Queues.AHEAD) {
            i = timeline.getNextWindowIndex(i, repeat, player.shuffleModeEnabled)
            if (i == C.INDEX_UNSET || i == first) break
            val meta = player.getMediaItemAt(i).mediaMetadata
            out += QueuedTrack(Queues.clean(meta.title), Queues.clean(meta.artist), meta.durationMs ?: 0)
        }
        return out
    }

    override fun play() {
        when (player.playbackState) {
            Player.STATE_ENDED -> player.seekToDefaultPosition(0)
            Player.STATE_IDLE -> player.prepare()
            else -> Unit
        }
        player.play()
    }

    override fun pause() = player.pause()
    override fun next() = player.seekToNext()
    override fun previous() = player.seekToPrevious()
    override fun seekTo(ms: Long) = player.seekTo(ms)
    override fun close() = player.removeListener(this)
}
