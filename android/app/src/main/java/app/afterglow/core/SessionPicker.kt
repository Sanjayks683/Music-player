package app.afterglow.core

/** One media session as the picker sees it. */
data class SessionInfo<K>(
    val id: K,
    val pkg: String,
    val playing: Boolean,
    /** When it last went from not playing to playing. */
    val startedAt: Long,
    /** When it last told us anything. */
    val touchedAt: Long,
    /** Has a title or an artist. Voice notes, games and idle sessions often have neither. */
    val titled: Boolean,
    /** Our own player is always allowed. */
    val own: Boolean = false,
)

object SessionPicker {
    /**
     * The session to follow. Something that plays beats something that does not, and the most recent start wins.
     * When nothing plays, stay with [current] so that a paused song does not jump to another app.
     */
    fun <K> pick(sessions: List<SessionInfo<K>>, allowApps: Collection<String>?, current: K?): SessionInfo<K>? {
        val usable = sessions.filter { it.titled && (it.own || allowApps == null || it.pkg in allowApps) }
        val best = compareBy<SessionInfo<K>> { it.startedAt }.thenBy { it.id == current }
        return usable.filter { it.playing }.maxWithOrNull(best)
            ?: usable.firstOrNull { it.id == current }
            ?: usable.maxByOrNull { it.touchedAt }
    }
}
