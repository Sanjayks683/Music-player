package app.afterglow.translate

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OnlineFallbackEngineTest {
    private class StubBase : Engine {
        override var all = listOf("en", "hi", "ta")
        override val sizes = mapOf("hi" to listOf(30, 42), "ta" to listOf(33, 45))
        val onTablet = mutableSetOf("hi")
        val opened = ArrayList<String>()
        val downloaded = ArrayList<String>()

        override fun installed(then: (Set<String>) -> Unit) = then(onTablet.toSet())
        override fun download(code: String, anyNetwork: Boolean, then: (Boolean) -> Unit) {
            downloaded += code
            onTablet += code
            then(true)
        }
        override fun delete(code: String, then: () -> Unit) {
            onTablet -= code
            then()
        }
        override fun identify(text: String, then: (Map<String, Float>) -> Unit) = then(mapOf("pa" to 0.9f))
        override fun open(from: String, to: String): Engine.Interpreter {
            opened += "$from>$to"
            return object : Engine.Interpreter {
                override fun translate(line: String, then: (String?) -> Unit) = then("local:$line")
                override fun close() {}
            }
        }
    }

    @Test
    fun `adds Punjabi to supported and installed languages without adding a download size`() {
        val base = StubBase()
        val engine = OnlineFallbackEngine(base, runAsync = { it() }, postMain = { it() })
        assertEquals(listOf("en", "hi", "pa", "ta"), engine.all)
        assertFalse("pa" in engine.sizes)
        var have: Set<String> = emptySet()
        engine.installed { have = it }
        assertTrue("pa" in have)
        assertTrue("hi" in have)
    }

    @Test
    fun `delegates ML Kit pairs on-device and translates Punjabi pairs via online fallback`() {
        val base = StubBase()
        val fetched = ArrayList<Triple<String, String, String>>()
        val engine = OnlineFallbackEngine(
            base,
            fetch = { from, to, line ->
                fetched += Triple(from, to, line)
                if (to == "pa") "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ" else "Hello"
            },
            runAsync = { it() },
            postMain = { it() },
        )

        assertTrue(engine.needsModel("hi", "en"))
        assertFalse(engine.needsModel("en", "pa"))
        assertFalse(engine.needsModel("pa", "en"))
        assertFalse(engine.needsModel("hi", "pa"))

        var localOut: String? = null
        engine.open("hi", "en")!!.translate("नमस्ते") { localOut = it }
        assertEquals("local:नमस्ते", localOut)
        assertEquals(listOf("hi>en"), base.opened)

        var toPa: String? = null
        engine.open("en", "pa")!!.translate("Hello") { toPa = it }
        assertEquals("ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ", toPa)

        var fromPa: String? = null
        engine.open("pa", "en")!!.translate("ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ") { fromPa = it }
        assertEquals("Hello", fromPa)

        assertEquals(listOf(Triple("en", "pa", "Hello"), Triple("pa", "en", "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ")), fetched)
    }

    @Test
    fun `Translator translates into Punjabi immediately without downloading missing source models`() {
        val base = StubBase()
        val engine = OnlineFallbackEngine(
            base,
            fetch = { _, to, line -> if (to == "pa") "ਪੰਜਾਬੀ:$line" else "en:$line" },
            runAsync = { it() },
            postMain = { it() },
        )
        val net = object : Net {
            override val link = Link.FREE
            override fun watch(changed: (() -> Unit)?) {}
        }
        val translator = Translator(engine, net, { 1_000_000_000L }) { _, _ -> {} }
        val replies = ArrayList<Map<String, Any?>>()
        translator.translate("app", "ta", "", "pa", listOf("வணக்கம்"), anyNetwork = false) { replies += it }
        assertTrue(base.downloaded.isEmpty())
        assertEquals(listOf("ਪੰਜਾਬੀ:வணக்கம்"), replies.last()["lines"])
        assertEquals(true, replies.last()["done"])
        assertNull(replies.last()["error"])
    }

    @Test
    fun `parses multi-segment Google Translate JSON response into Gurmukhi text`() {
        val sample = """[[["ਦਿਲ ਮੇਰਾ ","My heart ",null,null,1],["ਗਾਉਂਦਾ ਰਿਹਾ","kept singing",null,null,1]],null,"en"]"""
        assertEquals("ਦਿਲ ਮੇਰਾ ਗਾਉਂਦਾ ਰਿਹਾ", OnlineFallbackEngine.parseGoogleTranslate(sample))
        assertNull(OnlineFallbackEngine.parseGoogleTranslate("not json"))
        assertNull(OnlineFallbackEngine.parseGoogleTranslate("[]"))
    }
}
