package app.afterglow.translate

import android.content.Context

/**
 * Translates lyrics on the tablet. The app and the lock screen may both ask: their songs wait in one line, because two
 * languages in memory at once cost more than they give. Main thread only.
 */
class Translator(private val engine: Engine, net: Net, room: () -> Long, private val later: Later) {
    constructor(context: Context) : this(OnlineFallbackEngine(MlKitEngine(context)), AndroidNet(context), { context.filesDir.usableSpace }, mainLater)

    private class Job(
        val owner: Any,
        val to: String,
        val lines: List<String>,
        val anyNetwork: Boolean,
        val installedOnly: Boolean,
        val reply: (Map<String, Any?>) -> Unit,
    ) {
        var from = ""
        var known = false
        var over = false
        var at = 0
        var sent = 0
        var bad = 0
        val out = arrayOfNulls<String>(lines.size)
    }

    private val listeners = ArrayList<(Map<String, Any?>) -> Unit>()
    private val models = Models(engine, net, room, ::onModels)
    private val jobs = ArrayList<Job>()

    /** Said before: the other screen asks for the same song, and a chorus comes back in every version of it. */
    private val memory = object : LinkedHashMap<String, String>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<String, String>) = size > REMEMBERED
    }

    private var pair = ""
    private var voice: Engine.Interpreter? = null
    private var working = false
    private var turn = 0
    private var idle: () -> Unit = {}

    fun onChange(f: (Map<String, Any?>) -> Unit) {
        listeners += f
    }

    fun offChange(f: (Map<String, Any?>) -> Unit) {
        listeners -= f
    }

    /** See `translator` in docs/BRIDGE.md. */
    fun state(): Map<String, Any?> = models.toMap()

    /** Tells the listeners what there is, after a look at what is really on the tablet. */
    fun list() = models.refresh()

    /**
     * Translates [lines] in their order and ends what [owner] asked for before; without lines it only does that.
     * [from] is a language code or empty to find out, with [guess] as a hint. [reply] is called several times, first
     * with the language, then with more and more lines; the last one says `done`. [installedOnly] is for text whose
     * language is a shot in the dark: worth a try with what is on the tablet, but no reason to download anything.
     */
    fun translate(
        owner: Any,
        from: String,
        guess: String,
        to: String,
        lines: List<String>,
        anyNetwork: Boolean,
        installedOnly: Boolean = false,
        reply: (Map<String, Any?>) -> Unit,
    ) {
        cancel(owner)
        if (lines.isEmpty()) return
        val job = Job(owner, to, lines, anyNetwork, installedOnly, reply)
        jobs += job
        if (from.isNotEmpty()) return settle(job, from)
        val pieces = Language.samples(lines)
        listen(job, pieces, 0, ArrayList(), guess)
    }

    fun cancel(owner: Any) {
        jobs.filter { it.owner === owner }.forEach { it.over = true }
        jobs.removeAll { it.over }
        if (jobs.isEmpty()) rest()
    }

    fun fetch(code: String, anyNetwork: Boolean) = models.ready { models.fetch(code, anyNetwork) }

    fun drop(code: String) {
        if (code == Models.ENGLISH) return
        jobs.filter { it.known && (it.from == code || it.to == code) }.forEach { end(it, "download") }
        if (code in pair.split('>')) close()
        models.drop(code)
    }

    private fun listen(job: Job, pieces: List<String>, i: Int, votes: ArrayList<Map<String, Float>>, guess: String) {
        if (job.over) return
        if (i == pieces.size) return settle(job, Language.pick(votes, guess))
        engine.identify(pieces[i]) {
            votes += it
            listen(job, pieces, i + 1, votes, guess)
        }
    }

    /** The language is known. */
    private fun settle(job: Job, from: String) {
        job.from = from
        if (from == job.to) return end(job)
        if (from !in engine.all || job.to !in engine.all) return end(job, "unsupported")
        if (job.installedOnly) {
            return models.ready {
                if (job.over) return@ready
                if (engine.needsModel(job.from, job.to) && models.missing(job.from, job.to).isNotEmpty()) return@ready end(job, "unsupported")
                job.known = true
                next()
            }
        }
        job.known = true
        say(job, false)
        models.ready {
            if (job.over) return@ready
            if (engine.needsModel(job.from, job.to)) {
                for (code in models.missing(job.from, job.to)) if (!job.over) models.fetch(code, job.anyNetwork)
            }
            next()
        }
    }

    private fun onModels() {
        jobs.filter { it.known && engine.needsModel(it.from, it.to) && models.missing(it.from, it.to).any(models::failed) }.forEach { end(it, "download") }
        val state = state()
        listeners.toList().forEach { it(state) }
        next()
    }

    /** One line at a time, so a new song never waits longer than one line. */
    private fun next() {
        while (!working) {
            val job = jobs.firstOrNull { it.known && (!engine.needsModel(it.from, it.to) || models.missing(it.from, it.to).isEmpty()) } ?: return rest()
            if (job.at == job.lines.size) {
                end(job)
                continue
            }
            val line = job.lines[job.at].trim()
            val key = "${job.from}>${job.to}"
            val before = if (line.isEmpty()) "" else memory["$key|$line"]
            if (before != null) {
                job.out[job.at++] = before.ifEmpty { null }
                continue
            }
            speak(job, line, key)
        }
    }

    private fun speak(job: Job, line: String, key: String) {
        idle()
        if (pair != key || voice == null) {
            close()
            voice = engine.open(job.from, job.to)
            pair = key
        }
        val v = voice ?: return end(job, "failed")
        working = true
        val mine = ++turn
        fun heard(text: String?) {
            if (mine != turn || !working) return
            working = false
            forget()
            if (!text.isNullOrBlank()) memory["$key|$line"] = text.trim() else job.bad++
            if (!job.over) {
                job.out[job.at++] = text?.trim()?.ifEmpty { null }
                if (job.bad >= PATIENCE && job.out.all { it == null }) {
                    close()
                    end(job, "failed")
                    // Perhaps its files are gone.
                    models.refresh()
                } else if (job.at - job.sent >= if (job.sent == 0) FIRST else PORTION) {
                    say(job, false)
                }
            }
            next()
        }
        forget = later(STUCK) {
            if (mine == turn && working) {
                close()
                heard(null)
            }
        }
        v.translate(line, ::heard)
    }

    private var forget: () -> Unit = {}

    private fun say(job: Job, done: Boolean, error: String? = null) {
        job.sent = job.at
        val answer = linkedMapOf<String, Any?>("from" to job.from, "to" to job.to, "lines" to job.out.toList(), "done" to done)
        if (error != null) answer["error"] = error
        job.reply(answer)
    }

    private fun end(job: Job, error: String? = null) {
        if (job.over) return
        job.over = true
        jobs.remove(job)
        say(job, true, error)
        if (jobs.isEmpty()) rest()
    }

    /** Nothing to do: keep the languages in memory for the next song, but not for the whole evening. */
    private fun rest() {
        idle()
        if (voice != null) idle = later(LINGER) { if (!working) close() }
    }

    private fun close() {
        voice?.close()
        voice = null
        pair = ""
    }

    private companion object {
        const val REMEMBERED = 1200

        /** Lines in the first answer and in the ones after it. */
        const val FIRST = 3
        const val PORTION = 8

        /** This many failures without a single success end a song. */
        const val PATIENCE = 3
        const val STUCK = 30_000L
        const val LINGER = 45_000L
    }
}
