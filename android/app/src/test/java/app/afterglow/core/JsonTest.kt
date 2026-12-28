package app.afterglow.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class JsonTest {
    @Test
    fun `writes every kind of value`() {
        val json = Json.encode(linkedMapOf("s" to "a", "i" to 3, "l" to 9_000_000_000L, "b" to true, "n" to null, "list" to listOf(1, "x", emptyMap<String, Any>())))
        assertEquals("""{"s":"a","i":3,"l":9000000000,"b":true,"n":null,"list":[1,"x",{}]}""", json)
        assertEquals("null", Json.encode(null))
    }

    @Test
    fun `numbers are short and always valid`() {
        assertEquals("1", Json.encode(1.0))
        assertEquals("0.001", Json.encode(Position.STALL_SPEED))
        assertEquals("183.42", Json.encode(183.42))
        assertEquals("-0.5", Json.encode(-0.5))
        assertEquals("-12.034", Json.encode(-12.034))
        assertEquals("0.333", Json.encode(1f / 3))
        assertEquals("0", Json.encode(-0.0001))
        assertEquals("null", Json.encode(Double.NaN))
        assertEquals("null", Json.encode(Double.POSITIVE_INFINITY))
    }

    @Test
    fun `text survives a round trip in every script`() {
        val texts = listOf(
            "Quote \" backslash \\ slash / tab \t line \n return \r bell \u0007",
            "</script><!--", "தமிழ் காதல்", "हिन्दी गाना", "اردو نغمہ", "日本語の歌", "한국어 노래", "e\u0301", "🎵🏳️‍🌈", "a\u2028b\u2029c", "",
        )
        for (t in texts) assertEquals(t, JSONObject(Json.encode(mapOf("t" to t))).getString("t"))
    }

    @Test
    fun `separators and broken emoji never reach the page raw`() {
        val out = Json.encode("a\u2028\u2029\uD83C z")
        assertFalse(out.any { it == '\u2028' || it == '\u2029' || it.isSurrogate() })
        assertEquals("\"a\\u2028\\u2029\\ud83c z\"", out)
        assertEquals("\"🎵\"", Json.encode("🎵"))
    }
}
