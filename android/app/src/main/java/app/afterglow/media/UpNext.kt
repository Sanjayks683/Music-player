package app.afterglow.media

/** A song the player will play later. [durationMs] is 0 if it doesn't say. */
data class QueuedTrack(val title: String, val artist: String, val durationMs: Long)

/** The songs after the current one, nearest first. */
data class UpNext(val key: String, val tracks: List<QueuedTrack>) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "key" to key,
        "tracks" to tracks.map { mapOf("title" to it.title, "artist" to it.artist, "duration" to it.durationMs / 1000.0) },
    )
}
