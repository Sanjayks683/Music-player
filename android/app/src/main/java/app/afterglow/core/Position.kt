package app.afterglow.core

/** What a player says it is doing. STALLED: buffering or changing track, but about to play. */
enum class PlayState { PLAYING, STALLED, PAUSED }

/** A song position that was true at [atMs] (elapsedRealtime). */
data class PositionFix(val posMs: Long, val atMs: Long, val speed: Double, val playing: Boolean) {
    fun ageMs(now: Long): Long = if (playing) (now - atMs).coerceAtLeast(0) else 0
    fun positionAt(now: Long): Long = posMs + (ageMs(now) * speed).toLong()
}

/** Everything needed to work out where a song is. All times are elapsedRealtime milliseconds, 0 = unknown. */
data class PositionReport(
    /** As reported; negative means the player does not know. */
    val posMs: Long,
    /** When the player says [posMs] was true. */
    val updatedAt: Long,
    val speed: Double,
    val state: PlayState,
    /** When the last playback state reached us. */
    val stateAt: Long,
    /** When the current track's metadata reached us, or 0 if it was already there when we first looked. */
    val trackAt: Long,
    val durationMs: Long,
    val previousDurationMs: Long,
)

object Position {
    /** Practically standing still. The web clock reads a speed of exactly 0 as "not given". */
    const val STALL_SPEED = 0.001
    private const val END_SLACK_MS = 3_000

    fun resolve(r: PositionReport, now: Long): PositionFix {
        val moving = r.state == PlayState.PLAYING
        // Several players report speed 0 while playing.
        val speed = if (r.speed.isFinite() && r.speed > 0.05) r.speed.coerceAtMost(8.0) else 1.0
        val playing = r.state != PlayState.PAUSED
        val shownSpeed = if (r.state == PlayState.STALLED) STALL_SPEED else speed

        // Some players leave the time out, or use a clock that runs ahead of ours.
        // A timestamp only slightly ahead of elapsedRealtime is minor clock/binder skew: clamp to now instead of
        // falling back to stateAt, which could be seconds newer than posMs and jump the song backwards.
        var at = when {
            r.updatedAt in 1..now -> r.updatedAt
            r.updatedAt > now && r.updatedAt - now <= 5_000L -> now
            r.stateAt in 1..now -> r.stateAt
            else -> now
        }
        var pos = r.posMs
        if (pos < 0) {
            pos = 0
            at = if (r.trackAt in 1..now) r.trackAt else at
        }

        // Metadata for the next song can arrive well before its playback state. If the old position has run past the
        // end of a song, the new one started when its metadata did.
        if (moving && r.trackAt in 1..now && r.stateAt < r.trackAt) {
            val aged = pos + ((now - at) * speed).toLong()
            val pastThis = r.durationMs > 0 && aged > r.durationMs + 500
            val pastPrevious = r.previousDurationMs > 0 && aged >= r.previousDurationMs - END_SLACK_MS
            if (pastThis || pastPrevious) {
                pos = 0
                at = r.trackAt
            }
        }
        // If a player mixed clock epochs (e.g. uptimeMillis vs elapsedRealtime after deep sleep), age would wildly
        // overshoot the song length; fall back to when the update reached us.
        if (moving && r.durationMs > 0 && pos + ((now - at) * speed).toLong() > r.durationMs + 10_000) {
            at = if (r.stateAt in 1..now && pos + ((now - r.stateAt) * speed).toLong() <= r.durationMs + 10_000) r.stateAt else now
        }
        return PositionFix(pos, if (playing) at else now, shownSpeed, playing)
    }

    /** Target of a relative seek. */
    fun skip(fix: PositionFix, byMs: Long, durationMs: Long, now: Long): Long {
        val end = if (durationMs > 0) durationMs - 500 else Long.MAX_VALUE
        return (fix.positionAt(now) + byMs).coerceIn(0, end.coerceAtLeast(0))
    }
}
