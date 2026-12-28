package app.afterglow.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SessionPickerTest {
    private fun s(id: String, playing: Boolean = false, started: Long = 0, touched: Long = 0, titled: Boolean = true, own: Boolean = false) =
        SessionInfo(id, "pkg.$id", playing, started, touched, titled, own)

    private fun pick(vararg all: SessionInfo<String>, allow: List<String>? = null, current: String? = null) =
        SessionPicker.pick(all.toList(), allow, current)?.id

    @Test
    fun `nothing there, nothing picked`() = assertNull(pick())

    @Test
    fun `playing beats paused`() = assertEquals("b", pick(s("a", touched = 99), s("b", playing = true), current = "a"))

    @Test
    fun `the latest start wins`() {
        assertEquals("b", pick(s("a", true, 10), s("b", true, 20), s("c", true, 5), current = "a"))
        assertEquals("a", pick(s("a", true, 10), s("b", true, 10), current = "a"))
        assertEquals("b", pick(s("a", true, 10), s("b", true, 10), current = "b"))
    }

    @Test
    fun `after a pause it stays where it was`() {
        assertEquals("a", pick(s("a", touched = 1), s("b", touched = 50), current = "a"))
        assertEquals("b", pick(s("a", touched = 1), s("b", touched = 50), current = "gone"))
    }

    @Test
    fun `sessions without a title are passed over`() =
        assertEquals("a", pick(s("a"), s("voice", playing = true, started = 9, titled = false)))

    @Test
    fun `only allowed apps, but always our own player`() {
        val a = s("a", true, 5)
        val b = s("b", true, 9)
        assertEquals("a", pick(a, b, allow = listOf("pkg.a")))
        assertNull(pick(a, b, allow = emptyList()))
        assertEquals("me", pick(a, s("me", true, 1, own = true), allow = emptyList()))
        assertEquals("a", pick(a, b, allow = listOf("pkg.a"), current = "b"))
    }
}
