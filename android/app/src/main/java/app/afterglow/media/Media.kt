package app.afterglow.media

import android.os.SystemClock
import app.afterglow.core.PositionFix

/** What is playing, ready for the web layer. Immutable, so any thread may read it. */
data class Media(
    val key: String,
    val title: String,
    val artist: String,
    val album: String,
    val durationMs: Long,
    val fix: PositionFix,
    val app: String,
    val appLabel: String,
    val art: String,
    val volume: Double,
    val canSkip: Boolean,
    val canSeek: Boolean,
    val bt: Boolean = false,
    val snap: Boolean = false,
) {
    val playing get() = fix.playing

    fun toMap(now: Long = SystemClock.elapsedRealtime()): Map<String, Any?> = linkedMapOf(
        "key" to key,
        "title" to title,
        "artist" to artist,
        "album" to album,
        "duration" to durationMs / 1000.0,
        "pos" to fix.posMs / 1000.0,
        "ageMs" to fix.ageMs(now),
        "speed" to fix.speed,
        "playing" to playing,
        "app" to app,
        "appLabel" to appLabel,
        "art" to art,
        "volume" to volume,
        "canSkip" to canSkip,
        "canSeek" to canSeek,
        "bt" to bt,
        "snap" to snap,
    )
}

/** A track as a source reports it, before volume, app name and cover are added. */
data class TrackState(
    val key: String,
    val title: String,
    val artist: String,
    val album: String,
    val durationMs: Long,
    val fix: PositionFix,
    val canSkip: Boolean,
    val canSeek: Boolean,
    val art: List<ArtSource>,
    val rawPosMs: Long = fix.posMs,
    val rawUpdatedAt: Long = fix.atMs,
)

/** One player: another app's media session, or our own player. Main thread only. */
interface MediaSource {
    val pkg: String
    val own: Boolean
    val startedAt: Long
    val touchedAt: Long

    /** Reads the current state. `null` when there is nothing to show. */
    fun read(now: Long): TrackState?

    fun play()
    fun pause()
    fun next()
    fun previous()
    fun seekTo(ms: Long)
    fun playFromSearch(query: String, extras: android.os.Bundle) {}

    /** The songs after this one, as far as the player says. */
    fun upNext(): List<QueuedTrack> = emptyList()

    /** 0..1, or `null` if it uses the tablet's own volume. */
    fun remoteVolume(): Double? = null
    fun setRemoteVolume(v: Double) {}
    fun close() {}
}
