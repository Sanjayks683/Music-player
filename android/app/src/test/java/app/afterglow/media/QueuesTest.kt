package app.afterglow.media

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class QueuesTest {
    private fun rows(vararg titles: String, artist: String = "Night Ferry") =
        titles.mapIndexed { i, t -> QueueRow(100L + i, QueuedTrack(t, artist, 0)) }

    private fun next(rows: List<QueueRow>, id: Long, title: String, artist: String = "Night Ferry", last: Int = -1) =
        Queues.after(rows, id, title, artist, last).map { it.title }

    @Test
    fun `follows the marked row`() {
        assertEquals(listOf("C", "D"), next(rows("A", "B", "C", "D"), 101, "B"))
        assertEquals(emptyList<String>(), next(rows("A", "B"), 101, "B"))
    }

    @Test
    fun `finds the song by name when there is no marker`() {
        assertEquals(listOf("C"), next(rows("A", "B", "C"), -1, "b"))
    }

    @Test
    fun `a marker that was never moved on is not believed`() {
        assertEquals(listOf("D"), next(rows("A", "B", "C", "D"), 100, "C"))
    }

    @Test
    fun `the marker counts when the names are written differently`() {
        assertEquals(listOf("C"), next(rows("A", "B", "C"), 101, "B (From \"Film\")"))
    }

    @Test
    fun `a queue without the current song is all to come`() {
        assertEquals(listOf("B", "C"), next(rows("B", "C"), -1, "A"))
    }

    @Test
    fun `the same song twice`() {
        val list = rows("A", "B", "A", "C")
        assertEquals(listOf("B", "A", "C"), next(list, -1, "A"))
        assertEquals(listOf("C"), next(list, -1, "A", last = 1))
        assertEquals(2, Queues.at(list, 102, "A", "Night Ferry"))
    }

    @Test
    fun `two songs of one name are told apart by the artist`() {
        val list = listOf(QueueRow(1, QueuedTrack("Hello", "Adele", 0)), QueueRow(2, QueuedTrack("X", "Y", 0)), QueueRow(3, QueuedTrack("Hello", "Lionel Richie", 0)), QueueRow(4, QueuedTrack("Z", "Y", 0)))
        assertEquals(listOf("Z"), Queues.after(list, -1, "Hello", "Lionel Richie").map { it.title })
    }

    @Test
    fun `long queues and empty rows`() {
        val many = List(4_000) { QueueRow(it.toLong(), QueuedTrack(if (it % 2 == 0) "" else "Song $it", "", 0)) }
        val next = Queues.after(many, 10, "Song 11", "")
        assertEquals(Queues.AHEAD, next.size)
        assertEquals("Song 13", next.first().title)
        assertTrue(Queues.after(emptyList(), 1, "A", "B").isEmpty())
        assertEquals(300, Queues.clean("x".repeat(9_000)).length)
        assertEquals("", Queues.clean(null))
    }

    @Test
    fun `lengths are sent in seconds`() {
        val map = UpNext("k", listOf(QueuedTrack("A", "B", 183_500))).toMap()
        assertEquals(listOf(mapOf("title" to "A", "artist" to "B", "duration" to 183.5)), map["tracks"])
    }
}
