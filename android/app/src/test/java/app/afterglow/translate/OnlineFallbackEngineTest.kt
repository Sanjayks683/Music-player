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
    fun `adds Punjabi and Malayalam to supported and installed languages without adding download sizes`() {
        val base = StubBase()
        val engine = OnlineFallbackEngine(base, runAsync = { it() }, postMain = { it() })
        assertEquals(listOf("en", "hi", "ml", "pa", "ta"), engine.all)
        assertFalse("pa" in engine.sizes)
        assertFalse("ml" in engine.sizes)
        var have: Set<String> = emptySet()
        engine.installed { have = it }
        assertTrue("pa" in have)
        assertTrue("ml" in have)
        assertTrue("hi" in have)
    }

    @Test
    fun `delegates ML Kit pairs on-device and translates Punjabi and Malayalam pairs via online fallback`() {
        val base = StubBase()
        val fetched = ArrayList<Triple<String, String, String>>()
        val engine = OnlineFallbackEngine(
            base,
            fetch = { from, to, line ->
                fetched += Triple(from, to, line)
                when (to) {
                    "pa" -> "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ"
                    "ml" -> "നമസ്കാരം"
                    else -> "Hello"
                }
            },
            runAsync = { it() },
            postMain = { it() },
        )

        assertTrue(engine.needsModel("hi", "en"))
        assertFalse(engine.needsModel("en", "pa"))
        assertFalse(engine.needsModel("pa", "en"))
        assertFalse(engine.needsModel("ml", "en"))
        assertFalse(engine.needsModel("en", "ml"))
        assertFalse(engine.needsModel("pa-Latn", "en"))
        assertTrue(engine.supports("pa-Latn", "en"))
        assertTrue(engine.supports("pa-Latn", "pa"))
        assertTrue(engine.supports("ml-Latn", "en"))
        assertFalse(engine.supports("xx-Latn", "en"))

        var localOut: String? = null
        engine.open("hi", "en")!!.translate("नमस्ते") { localOut = it }
        assertEquals("local:नमस्ते", localOut)
        assertEquals(listOf("hi>en"), base.opened)

        var toPa: String? = null
        engine.open("en", "pa")!!.translate("Hello") { toPa = it }
        assertEquals("ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ", toPa)

        var fromMl: String? = null
        engine.open("ml", "en")!!.translate("നമസ്കാരം") { fromMl = it }
        assertEquals("Hello", fromMl)

        assertEquals(listOf(Triple("en", "pa", "Hello"), Triple("ml", "en", "നമസ്കാരം")), fetched)
    }

    @Test
    fun `transliterates romanized Punjabi directly to Gurmukhi or translates it to English`() {
        val base = StubBase()
        val translits = ArrayList<Pair<String, String>>()
        val fetched = ArrayList<Triple<String, String, String>>()
        val engine = OnlineFallbackEngine(
            base,
            fetch = { from, to, line ->
                fetched += Triple(from, to, line)
                "Your friend speaks"
            },
            translit = { lang, line ->
                translits += lang to line
                "ਤੇਰਾ ਯਾਰ ਬੋਲਦਾ"
            },
            runAsync = { it() },
            postMain = { it() },
        )

        var gurmukhi: String? = null
        engine.open("pa-Latn", "pa")!!.translate("Tera yaar bolda") { gurmukhi = it }
        assertEquals("ਤੇਰਾ ਯਾਰ ਬੋਲਦਾ", gurmukhi)
        assertTrue(fetched.isEmpty())

        var english: String? = null
        engine.open("pa-Latn", "en")!!.translate("Tera yaar bolda") { english = it }
        assertEquals("Your friend speaks", english)
        assertEquals(listOf(Triple("pa", "en", "ਤੇਰਾ ਯਾਰ ਬੋਲਦਾ")), fetched)
        assertEquals(listOf("pa" to "Tera yaar bolda", "pa" to "Tera yaar bolda"), translits)
    }

    @Test
    fun `Translator translates into Punjabi and from romanized Punjabi without downloading missing models`() {
        val base = StubBase()
        val engine = OnlineFallbackEngine(
            base,
            fetch = { _, to, line -> if (to == "pa") "ਪੰਜਾਬੀ:$line" else "en:$line" },
            translit = { _, _ -> "ਦਿਲ ਦਾ ਨੀ ਮਾੜਾ" },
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

        replies.clear()
        translator.translate("app", "pa-Latn", "", "en", listOf("Dil da ni mada"), anyNetwork = false) { replies += it }
        assertEquals(listOf("en:ਦਿਲ ਦਾ ਨੀ ਮਾੜਾ"), replies.last()["lines"])
        assertNull(replies.last()["error"])
    }

    @Test
    fun `parses Google Translate and Input Tools transliteration JSON responses`() {
        val sample = """[[["ਦਿਲ ਮੇਰਾ ","My heart ",null,null,1],["ਗਾਉਂਦਾ ਰਿਹਾ","kept singing",null,null,1]],null,"en"]"""
        assertEquals("ਦਿਲ ਮੇਰਾ ਗਾਉਂਦਾ ਰਿਹਾ", OnlineFallbackEngine.parseGoogleTranslate(sample))
        assertNull(OnlineFallbackEngine.parseGoogleTranslate("not json"))
        assertNull(OnlineFallbackEngine.parseGoogleTranslate("[]"))

        val tSample = """["SUCCESS",[["Munde pagel ne saare",["ਮੁੰਡੇ ਪਾਗਲ ਨੇ ਸਾਰੇ"],[],{"candidate_type":[0]}],[" dil da ni mada",[" ਦਿਲ ਦਾ ਨੀ ਮਾੜਾ"],[],{"candidate_type":[0]}]]]"""
        assertEquals("ਮੁੰਡੇ ਪਾਗਲ ਨੇ ਸਾਰੇ, ਦਿਲ ਦਾ ਨੀ ਮਾੜਾ", OnlineFallbackEngine.parseGoogleTransliterate(tSample))
        assertNull(OnlineFallbackEngine.parseGoogleTransliterate("""["FAILED"]"""))
        assertNull(OnlineFallbackEngine.parseGoogleTransliterate("bad"))
    }
}
