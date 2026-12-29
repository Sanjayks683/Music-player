package app.afterglow.translate

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LanguageTest {
    @Test
    fun `samples the whole song in pieces the identifier can read`() {
        val lines = List(120) { "line number $it with a few more words" }
        val s = Language.samples(lines + lines)
        assertEquals(5, s.size)
        assertTrue(s.all { it.length <= 200 })
        assertTrue(s.first().startsWith("line number 0 ") && s.last().contains("line number 119"))
        assertEquals(listOf("a\nb"), Language.samples(listOf("a", "b ", "", "a")))
        assertEquals(listOf("x".repeat(500)), Language.samples(listOf("x".repeat(500))))
        assertEquals(emptyList<String>(), Language.samples(listOf(" ")))
    }

    @Test
    fun `the whole song decides`() {
        assertEquals("es", Language.pick(listOf(mapOf("es" to 0.9f), mapOf("es" to 0.8f, "pt" to 0.1f), mapOf("en" to 0.9f)), ""))
        assertEquals("he", Language.pick(listOf(mapOf("iw" to 0.9f)), ""))
        assertEquals("", Language.pick(listOf(mapOf("sn" to 0.2f), mapOf("mi" to 0.2f)), ""))
        assertEquals("", Language.pick(listOf(mapOf("und" to 1f)), ""))
    }

    @Test
    fun `the page's guess wins a close call only`() {
        assertEquals("hi", Language.pick(listOf(mapOf("mr" to 0.6f, "hi" to 0.35f)), "hi"))
        assertEquals("mr", Language.pick(listOf(mapOf("mr" to 0.98f, "hi" to 0.01f)), "hi"))
        assertEquals("en", Language.pick(listOf(mapOf("sn" to 0.2f)), "en"))
        assertEquals("en", Language.pick(emptyList(), "en"))
    }
}
