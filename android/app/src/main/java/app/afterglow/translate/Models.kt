package app.afterglow.translate

/** The languages on the tablet and those on their way. Main thread only. */
class Models(private val engine: Engine, private val net: Net, private val room: () -> Long, private val changed: () -> Unit) {
    private class Fetch(val anyNetwork: Boolean)

    var have: Set<String> = setOf(ENGLISH)
        private set
    private var listed = false
    private val busy = LinkedHashMap<String, Fetch>()
    private val errors = LinkedHashMap<String, String>()

    fun toMap(): Map<String, Any?> = mapOf(
        "all" to engine.all,
        "have" to have.toList(),
        "busy" to busy.keys.toList(),
        "waiting" to busy.filterValues { !allowed(it) }.keys.toList(),
        "sizes" to engine.sizes,
        "errors" to errors,
    )

    /** Calls back once it is known what is on the tablet. */
    fun ready(then: () -> Unit) {
        if (listed || engine.all.isEmpty()) return then()
        refresh(then)
    }

    fun refresh(then: () -> Unit = {}) = engine.installed {
        listed = true
        have = it + ENGLISH
        changed()
        then()
    }

    fun missing(vararg codes: String) = codes.filter { it !in have }.distinct()

    fun failed(code: String) = code in errors && code !in busy

    fun fetch(code: String, anyNetwork: Boolean) {
        if (code !in engine.all || code in have) return
        val running = busy[code]
        if (running != null) {
            if (!anyNetwork || running.anyNetwork) return
            // A download that waits for Wi-Fi can't change its mind: end it and start another one.
            val next = Fetch(true)
            busy[code] = next
            changed()
            engine.delete(code) { if (busy[code] === next) start(code, true) }
            return
        }
        start(code, anyNetwork)
    }

    private fun start(code: String, anyNetwork: Boolean) {
        errors.remove(code)
        if (room() < ROOM) {
            busy.remove(code)
            errors[code] = "space"
            return settle()
        }
        val mine = Fetch(anyNetwork)
        busy[code] = mine
        settle()
        engine.download(code, anyNetwork) { ok ->
            if (busy[code] !== mine) return@download
            busy.remove(code)
            if (ok) have = have + code else errors[code] = if (room() < ROOM) "space" else "failed"
            settle()
        }
    }

    fun drop(code: String) {
        if (code == ENGLISH || code !in engine.all) return
        busy.remove(code)
        errors.remove(code)
        have = have - code
        settle()
        engine.delete(code) { refresh() }
    }

    private fun allowed(f: Fetch) = if (f.anyNetwork) net.link != Link.NONE else net.link == Link.FREE

    private fun settle() {
        net.watch(if (busy.isEmpty()) null else changed)
        changed()
    }

    companion object {
        /** Built in, and what every other pair goes through. */
        const val ENGLISH = "en"

        /** The packed and the unpacked language lie side by side for a moment. */
        const val ROOM = 160_000_000L
    }
}
