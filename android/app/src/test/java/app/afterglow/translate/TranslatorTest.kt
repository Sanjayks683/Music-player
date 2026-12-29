package app.afterglow.translate

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TranslatorTest {
    /** Answers only when told to, like the real one. */
    private class FakeEngine : Engine {
        override var all = listOf("en", "hi", "ja", "ta")
        override val sizes = mapOf("ta" to listOf(33, 45))
        val onTablet = mutableSetOf<String>()
        val todo = ArrayDeque<() -> Unit>()
        val downloads = LinkedHashMap<String, (Boolean) -> Unit>()
        val conditions = ArrayList<Pair<String, Boolean>>()
        val open = ArrayList<String>()
        var opened = 0
        var said = ArrayList<String>()
        var votes: Map<String, Float> = emptyMap()
        var speech: (String) -> String? = { "<$it>" }
        var silent = false

        override fun installed(then: (Set<String>) -> Unit) { todo += { then(onTablet.toSet()) } }
        override fun download(code: String, anyNetwork: Boolean, then: (Boolean) -> Unit) {
            conditions += code to anyNetwork
            downloads[code] = then
        }
        override fun delete(code: String, then: () -> Unit) {
            onTablet -= code
            downloads.remove(code)?.let { cancelled -> todo += { cancelled(false) } }
            todo += then
        }
        override fun identify(text: String, then: (Map<String, Float>) -> Unit) { todo += { then(votes) } }
        override fun open(from: String, to: String): Engine.Interpreter {
            val key = "$from>$to"
            open += key
            opened++
            return object : Engine.Interpreter {
                override fun translate(line: String, then: (String?) -> Unit) {
                    if (silent) return
                    todo += { said += line; then(speech(line)) }
                }
                override fun close() { open -= key }
            }
        }

        fun arrive(code: String) {
            onTablet += code
            downloads.remove(code)!!(true)
        }
        fun run(steps: Int = Int.MAX_VALUE) {
            var n = steps
            while (n-- > 0) (todo.removeFirstOrNull() ?: return)()
        }
    }

    private class FakeNet : Net {
        override var link = Link.FREE
        var changed: (() -> Unit)? = null
        override fun watch(changed: (() -> Unit)?) { this.changed = changed }
        fun turn(to: Link) { link = to; changed?.invoke() }
    }

    private class Timer(val run: () -> Unit)

    private val engine = FakeEngine()
    private val net = FakeNet()
    private var room = 1_000_000_000L
    private val timers = ArrayList<Pair<Long, Timer>>()
    private val translator = Translator(engine, net, { room }) { ms, run ->
        val t = ms to Timer(run)
        timers += t
        val forget: () -> Unit = { timers.remove(t) }
        forget
    }
    private val answers = ArrayList<Map<String, Any?>>()
    private val last get() = answers.last()

    private fun ask(vararg lines: String, from: String = "ta", guess: String = "", to: String = "en", owner: Any = "app", any: Boolean = false) =
        translator.translate(owner, from, guess, to, lines.toList(), any) { answers += it }

    private fun fire(ms: Long) = timers.filter { it.first == ms }.also { timers.removeAll(it) }.forEach { it.second.run() }

    @Test
    fun `translates in portions and ends with done`() {
        engine.onTablet += "ta"
        ask(*Array(14) { "l$it" })
        engine.run()
        assertEquals(listOf(0, 3, 11, 14), answers.map { a -> (a["lines"] as List<*>).count { it != null } })
        assertEquals("ta", answers.first()["from"])
        assertEquals("<l13>", (last["lines"] as List<*>)[13])
        assertEquals(listOf(false, false, false, true), answers.map { it["done"] })
        assertNull(last["error"])
    }

    @Test
    fun `asks for a missing language and waits for it`() {
        ask("one", from = "ta", to = "hi")
        engine.run()
        assertEquals(listOf("ta" to false, "hi" to false), engine.conditions)
        assertEquals(listOf("ta", "hi"), translator.state()["busy"])
        engine.arrive("ta")
        engine.run()
        assertFalse(last["done"] as Boolean)
        engine.arrive("hi")
        engine.run()
        assertEquals(listOf("<one>"), last["lines"])
        assertEquals(emptyList<String>(), translator.state()["busy"])
        assertNull(net.changed)
    }

    @Test
    fun `waits for Wi-Fi until mobile data is allowed`() {
        net.link = Link.METERED
        val seen = ArrayList<Any?>()
        translator.onChange { seen += it["waiting"] }
        ask("one")
        engine.run()
        assertEquals(listOf("ta"), translator.state()["waiting"])
        net.turn(Link.FREE)
        assertEquals(emptyList<String>(), seen.last())
        net.turn(Link.METERED)
        ask("one", any = true)
        engine.run()
        assertEquals(listOf("ta" to false, "ta" to true), engine.conditions)
        assertEquals(emptyList<String>(), translator.state()["waiting"])
        assertEquals(emptyMap<String, String>(), translator.state()["errors"])
        engine.arrive("ta")
        engine.run()
        assertEquals(listOf("<one>"), last["lines"])
    }

    @Test
    fun `says why a language could not be fetched`() {
        room = 1_000_000
        ask("one")
        engine.run()
        assertEquals("download", last["error"])
        assertEquals(mapOf("ta" to "space"), translator.state()["errors"])
        assertTrue(engine.conditions.isEmpty())
        room = 1_000_000_000
        ask("one")
        engine.run()
        engine.downloads.remove("ta")!!(false)
        assertEquals("download", last["error"])
        assertEquals(mapOf("ta" to "failed"), translator.state()["errors"])
    }

    @Test
    fun `a new song ends the old one after the line it is on`() {
        engine.onTablet += "ta"
        ask(*Array(50) { "old$it" })
        engine.run(4)
        val before = answers.size
        ask("new")
        engine.run()
        assertTrue(engine.said.count { it.startsWith("old") } < 5)
        assertEquals(listOf("<new>"), last["lines"])
        assertTrue(answers.drop(before).all { (it["lines"] as List<*>).size == 1 })
        assertEquals(1, engine.opened)
    }

    @Test
    fun `both screens get their answer and the second costs nothing`() {
        engine.onTablet += "ta"
        val lock = ArrayList<Map<String, Any?>>()
        ask("a", "b")
        translator.translate("lock", "ta", "", "en", listOf("b", "a"), false) { lock += it }
        engine.run()
        assertEquals(listOf("<a>", "<b>"), last["lines"])
        assertEquals(listOf("<b>", "<a>"), lock.last()["lines"])
        assertEquals(listOf("a", "b"), engine.said)
    }

    @Test
    fun `an owner that goes away is never answered again`() {
        engine.onTablet += "ta"
        ask("a", "b", "c")
        engine.run(2)
        val n = answers.size
        translator.cancel("app")
        engine.run()
        assertEquals(n, answers.size)
    }

    @Test
    fun `leaves memory after a while and comes back`() {
        engine.onTablet += "ta"
        ask("a")
        engine.run()
        assertEquals(listOf("ta>en"), engine.open)
        fire(45_000)
        assertTrue(engine.open.isEmpty())
        ask("b")
        engine.run()
        assertEquals(listOf("<b>"), last["lines"])
    }

    @Test
    fun `only one pair is in memory`() {
        engine.onTablet += listOf("ta", "hi")
        ask("a")
        translator.translate("lock", "hi", "", "en", listOf("b"), false) {}
        engine.run()
        assertEquals(listOf("hi>en"), engine.open)
    }

    @Test
    fun `finds the language itself`() {
        engine.onTablet += "ta"
        engine.votes = mapOf("ta" to 0.9f)
        ask("a", from = "")
        engine.run()
        assertEquals("ta", last["from"])
        assertEquals(listOf("<a>"), last["lines"])
        engine.votes = mapOf("hi-Latn" to 0.8f)
        ask("a", from = "")
        engine.run()
        assertEquals("hi-Latn", last["from"])
        assertEquals("unsupported", last["error"])
        engine.votes = emptyMap()
        ask("a", from = "", guess = "en")
        engine.run()
        assertNull(last["error"])
        assertEquals(true, last["done"])
    }

    @Test
    fun `gives up on a song it can't translate, not on single lines`() {
        engine.onTablet += "ta"
        engine.speech = { if (it == "a") null else "<$it>" }
        ask("a", "b", "c")
        engine.run()
        assertEquals(listOf(null, "<b>", "<c>"), last["lines"])
        engine.speech = { null }
        ask("d", "e", "f", "g", "h")
        engine.run()
        assertEquals("failed", last["error"])
        assertEquals(1, answers.takeLast(1).size)
    }

    @Test
    fun `a line that never ends does not block the rest`() {
        engine.onTablet += "ta"
        engine.silent = true
        ask("stuck", "b")
        engine.run()
        engine.silent = false
        fire(30_000)
        engine.run()
        assertEquals(listOf(null, "<b>"), last["lines"])
    }

    @Test
    fun `deleting a language ends what needs it`() {
        engine.onTablet += "ta"
        ask("a", "b", "c", "d")
        engine.run(3)
        translator.drop("ta")
        engine.run()
        assertEquals("download", last["error"])
        assertEquals(listOf("en"), translator.state()["have"])
        assertTrue(engine.open.isEmpty())
        translator.drop("en")
        assertEquals(listOf("en"), translator.state()["have"])
    }

    @Test
    fun `a tablet without a translator only says so`() {
        engine.all = emptyList()
        ask("a")
        ask("a", from = "")
        translator.fetch("ta", false)
        engine.run()
        assertEquals("unsupported", last["error"])
        assertEquals(emptyList<String>(), translator.state()["all"])
    }

    @Test
    fun `a song already in the language needs nothing`() {
        ask("a", from = "en")
        engine.run()
        assertEquals(listOf<String?>(null), last["lines"])
        assertEquals(true, last["done"])
        assertTrue(engine.said.isEmpty())
    }

    @Test
    fun `a guess in the dark downloads nothing`() {
        val heard = ArrayList<Map<String, Any?>>()
        engine.votes = mapOf("ja" to 0.9f)
        translator.translate("app", "", "", "en", listOf("a"), false, installedOnly = true) { heard += it }
        engine.run()
        assertTrue(engine.downloads.isEmpty())
        assertEquals("unsupported", heard.single()["error"])

        engine.onTablet += "ja"
        translator.list()
        translator.translate("app", "", "", "en", listOf("a"), false, installedOnly = true) { heard += it }
        engine.run()
        assertEquals(listOf("<a>"), heard.last()["lines"])
        assertEquals(true, heard.last()["done"])
    }
}
