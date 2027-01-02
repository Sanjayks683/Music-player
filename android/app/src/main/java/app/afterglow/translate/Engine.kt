package app.afterglow.translate

/**
 * What translating needs from the machine underneath; [MlKitEngine] is the real one. Called on the main thread, and
 * every answer comes back there. Nothing here ever throws: a tablet it doesn't run on simply knows no languages.
 */
interface Engine {
    /** Codes of the languages it can translate, or empty if it can't run here at all. */
    val all: List<String>

    /** Megabytes to download and megabytes on the tablet afterwards, by language. */
    val sizes: Map<String, List<Int>>

    fun installed(then: (Set<String>) -> Unit)

    /** Ends well or badly, but not before there is a network it may use. */
    fun download(code: String, anyNetwork: Boolean, then: (Boolean) -> Unit)

    /** Deletes a language, or ends its download. */
    fun delete(code: String, then: () -> Unit)

    /** Likely languages of a short text with how sure it is, 0..1. */
    fun identify(text: String, then: (Map<String, Float>) -> Unit)

    /** Whether this engine can translate from [from] to [to]. */
    fun supports(from: String, to: String): Boolean = from in all && to in all

    /** Whether translating [from] to [to] requires local models to be downloaded first. */
    fun needsModel(from: String, to: String): Boolean = true

    fun open(from: String, to: String): Interpreter?

    /** One pair of languages in memory. */
    interface Interpreter {
        fun translate(line: String, then: (String?) -> Unit)
        fun close()
    }
}

/** What the tablet is connected to, as far as downloads care. */
enum class Link { NONE, METERED, FREE }

/** Watches the connection only while somebody waits for it. */
interface Net {
    val link: Link
    fun watch(changed: (() -> Unit)?)
}

/** Runs something later on the main thread; call the result to forget it. */
typealias Later = (ms: Long, run: () -> Unit) -> (() -> Unit)
