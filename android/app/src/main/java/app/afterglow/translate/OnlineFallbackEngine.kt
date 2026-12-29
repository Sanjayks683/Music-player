package app.afterglow.translate

import android.os.Handler
import android.os.Looper
import android.util.Log
import app.afterglow.TAG
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executor
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * Adds languages that ML Kit doesn't ship on-device (currently Punjabi, `pa`, in Gurmukhi script) by falling back to
 * an online translation endpoint. All other language pairs stay 100% on-device via [base], and the web layer caches
 * translated lines in IndexedDB so previously translated songs work offline.
 */
class OnlineFallbackEngine(
    private val base: Engine,
    private val extra: Set<String> = EXTRA,
    private val fetch: (from: String, to: String, line: String) -> String? = ::googleTranslate,
    private val runAsync: (() -> Unit) -> Unit = defaultAsync,
    private val postMain: (() -> Unit) -> Unit = defaultMain,
) : Engine {

    override val all: List<String> by lazy {
        if (base.all.isEmpty()) emptyList() else (base.all + extra).distinct().sorted()
    }

    override val sizes: Map<String, List<Int>> by lazy { base.sizes }

    override fun installed(then: (Set<String>) -> Unit) = base.installed { have ->
        then(if (all.isEmpty()) have else have + extra)
    }

    override fun download(code: String, anyNetwork: Boolean, then: (Boolean) -> Unit) {
        if (code in extra) return then(true)
        base.download(code, anyNetwork, then)
    }

    override fun delete(code: String, then: () -> Unit) {
        if (code in extra) return then()
        base.delete(code, then)
    }

    override fun identify(text: String, then: (Map<String, Float>) -> Unit) = base.identify(text, then)

    override fun needsModel(from: String, to: String): Boolean = from in base.all && to in base.all

    override fun open(from: String, to: String): Engine.Interpreter? {
        if (from in base.all && to in base.all) return base.open(from, to)
        if (from !in all || to !in all) return null
        return object : Engine.Interpreter {
            @Volatile
            private var open = true

            override fun translate(line: String, then: (String?) -> Unit) {
                if (!open) return then(null)
                runAsync {
                    val result = if (open) fetch(from, to, line) else null
                    postMain { then(if (open) result else null) }
                }
            }

            override fun close() {
                open = false
            }
        }
    }

    companion object {
        val EXTRA = setOf("pa")

        private val executor: Executor = ThreadPoolExecutor(1, 1, 20, TimeUnit.SECONDS, LinkedBlockingQueue()) { work ->
            Thread(work, "translate-online")
        }.apply { allowCoreThreadTimeOut(true) }

        private val defaultAsync: (() -> Unit) -> Unit = { executor.execute(it) }
        private val defaultMain: (() -> Unit) -> Unit = { Handler(Looper.getMainLooper()).post(it) }

        /** Parses the JSON array returned by Google Translate's `translate_a/single` endpoint. */
        internal fun parseGoogleTranslate(body: String): String? = try {
            val sentences = JSONArray(body).optJSONArray(0) ?: return null
            val out = StringBuilder()
            for (i in 0 until sentences.length()) {
                val seg = sentences.optJSONArray(i)?.optString(0, "") ?: continue
                out.append(seg)
            }
            out.toString().trim().ifEmpty { null }
        } catch (_: Exception) {
            null
        }

        private fun googleTranslate(from: String, to: String, line: String): String? {
            var conn: HttpURLConnection? = null
            return try {
                val q = URLEncoder.encode(line, "UTF-8")
                val url = URL("https://translate.googleapis.com/translate_a/single?client=gtx&sl=$from&tl=$to&dt=t&q=$q")
                conn = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    requestMethod = "GET"
                    setRequestProperty("Accept", "application/json")
                }
                if (conn.responseCode !in 200..299) return null
                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                parseGoogleTranslate(body)
            } catch (e: Exception) {
                Log.w(TAG, "Translator: online $from>$to", e)
                null
            } finally {
                conn?.disconnect()
            }
        }
    }
}
