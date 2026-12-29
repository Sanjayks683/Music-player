package app.afterglow.media

import android.media.session.MediaSession
import android.os.BaseBundle

/** A song the player will play later. [durationMs] is 0 if it doesn't say. */
data class QueuedTrack(val title: String, val artist: String, val durationMs: Long)

/** The songs after the current one, nearest first. */
data class UpNext(val key: String, val tracks: List<QueuedTrack>) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "key" to key,
        "tracks" to tracks.map { mapOf("title" to it.title, "artist" to it.artist, "duration" to it.durationMs / 1000.0) },
    )
}

/** One row of a player's queue. [id] is what its playback state calls the current one by. */
data class QueueRow(val id: Long, val track: QueuedTrack)

/**
 * Makes sense of other apps' queues. Most were written for a car display: some hold the whole playlist, some only what
 * comes next, some never say which row is playing.
 */
object Queues {
    /** Enough for two hours of music. */
    const val AHEAD = 30

    /** A row beyond this is never looked at. */
    const val ROWS = 5_000
    private const val TEXT = 300

    /**
     * What follows the current song. [activeId] is the row the player says is playing, [last] the row it was at before,
     * for a playlist that has the same song twice.
     */
    fun after(rows: List<QueueRow>, activeId: Long, title: String, artist: String, last: Int = -1): List<QueuedTrack> {
        val at = at(rows, activeId, title, artist, last)
        // Not in there: the queue holds only what comes next, or is of another playlist, and then it does no harm.
        val rest = if (at < 0) rows.asSequence() else rows.asSequence().drop(at + 1)
        return rest.map { it.track }.filter { it.title.isNotEmpty() }.distinct().take(AHEAD).toList()
    }

    /** The row that is playing, or -1. */
    fun at(rows: List<QueueRow>, activeId: Long, title: String, artist: String, last: Int = -1): Int {
        val byId = rows.indexOfFirst { it.id == activeId }
        // Some never move the marker on. Believe it only if the title agrees or nothing else fits.
        if (byId >= 0 && rows[byId].track.title.same(title)) return byId
        val named = rows.indices.filter { rows[it].track.title.same(title) }
        val sung = named.filter { artist.isEmpty() || rows[it].track.artist.isEmpty() || rows[it].track.artist.contains(artist, true) || artist.contains(rows[it].track.artist, true) }
        val fit = sung.ifEmpty { named }
        return fit.firstOrNull { it > last } ?: fit.firstOrNull() ?: byId
    }

    private fun String.same(other: String) = isNotEmpty() && equals(other, ignoreCase = true)

    fun clean(s: CharSequence?): String = s?.let { it.subSequence(0, it.length.coerceAtMost(TEXT)).toString().trim() }.orEmpty()

    /** Keeps only names and lengths: rows also carry covers, and whatever else the player thought of. */
    fun read(queue: List<MediaSession.QueueItem?>?): List<QueueRow> = queue.orEmpty().take(ROWS).mapNotNull { item ->
        try {
            val d = item?.description ?: return@mapNotNull null
            QueueRow(item.queueId, QueuedTrack(clean(d.title), clean(d.subtitle), duration(d.extras)))
        } catch (_: RuntimeException) {
            // Extras of a type that only the player knows can't be unpacked here.
            null
        }
    }

    private fun duration(extras: BaseBundle?): Long = try {
        @Suppress("DEPRECATION")
        val v = extras?.get("android.media.metadata.DURATION")
        (v as? Number)?.toLong()?.takeIf { it in 1..DAY } ?: 0
    } catch (_: RuntimeException) {
        0
    }

    private const val DAY = 86_400_000L
}
