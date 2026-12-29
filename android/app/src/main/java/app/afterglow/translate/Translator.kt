package app.afterglow.translate

import android.content.Context
import java.util.concurrent.CopyOnWriteArrayList

/** Translates lyrics on the tablet. Main thread only. */
class Translator(private val context: Context) {
    private val listeners = CopyOnWriteArrayList<(Map<String, Any?>) -> Unit>()

    fun onChange(f: (Map<String, Any?>) -> Unit) {
        listeners += f
    }

    fun offChange(f: (Map<String, Any?>) -> Unit) {
        listeners -= f
    }

    /** `{all, have, busy, error?}`, see docs/BRIDGE.md. */
    fun state(): Map<String, Any?> = mapOf("all" to emptyList<String>(), "have" to emptyList<String>(), "busy" to emptyList<String>())

    /** [from] is a language code, or empty to find out. [reply] may be called several times; the last one says `done`. */
    fun translate(from: String, to: String, lines: List<String>, anyNetwork: Boolean, reply: (Map<String, Any?>) -> Unit) {
        reply(mapOf("from" to from, "to" to to, "lines" to lines.map { null }, "done" to true, "error" to "unsupported"))
    }

    fun fetch(code: String, anyNetwork: Boolean) {}

    fun drop(code: String) {}
}
