package app.afterglow.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TextFileTest {
    private fun bytes(vararg b: Int) = ByteArray(b.size) { b[it].toByte() }

    @Test
    fun `reads every usual encoding`() {
        val text = "நிலா - பாடகர்\nCafé – Señora"
        assertEquals(text, TextFile.decode(text.toByteArray()))
        assertEquals(text, TextFile.decode(bytes(0xEF, 0xBB, 0xBF) + text.toByteArray()))
        assertEquals(text, TextFile.decode(bytes(0xFF, 0xFE) + text.toByteArray(Charsets.UTF_16LE)))
        assertEquals(text, TextFile.decode(bytes(0xFE, 0xFF) + text.toByteArray(Charsets.UTF_16BE)))
        assertEquals("Café – Señora", TextFile.decode("Café – Señora".toByteArray(charset("windows-1252"))))
        assertEquals("", TextFile.decode(ByteArray(0)))
    }

    @Test
    fun `refuses what is no text`() {
        assertNull(TextFile.decode(bytes(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 2)))
    }

    @Test
    fun `cuts a long file at a whole line`() {
        val text = List(1_000) { "பாடல் $it" }.joinToString("\n")
        for (limit in 4_000..4_012) {
            val got = TextFile.read(text.byteInputStream(), limit)!!
            assertEquals(got, text.take(got.length))
            assertEquals('\n', text[got.length])
        }
        assertEquals(text, TextFile.read(text.byteInputStream()))
    }
}
