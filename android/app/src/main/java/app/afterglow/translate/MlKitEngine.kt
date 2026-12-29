package app.afterglow.translate

import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.ServiceConnection
import android.os.Process
import android.util.Log
import app.afterglow.TAG
import com.google.android.gms.tasks.Task
import com.google.mlkit.common.MlKit
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.languageid.LanguageIdentification
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import org.json.JSONObject
import java.util.concurrent.Executor
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Google's ML Kit, which translates on the tablet itself. It is started only when somebody asks for a translation.
 * What it would like to report about its use is turned off here, in the manifest and in xml/network_security.
 */
class MlKitEngine(private val context: Context) : Engine {
    /** ML Kit keeps one thread busy for as long as a line takes. Not in the way of drawing, but not on the slowest core. */
    private val executor: Executor = ThreadPoolExecutor(1, 1, 20, TimeUnit.SECONDS, LinkedBlockingQueue()) { work ->
        Thread({
            Process.setThreadPriority(Process.THREAD_PRIORITY_DEFAULT + 5 * Process.THREAD_PRIORITY_LESS_FAVORABLE)
            work.run()
        }, "translate")
    }.apply { allowCoreThreadTimeOut(true) }

    private val started: Boolean by lazy {
        attempt("start") {
            MlKit.initialize(Alone(context.applicationContext))
            true
        } ?: false
    }

    override val all: List<String> by lazy { if (started) attempt("languages") { TranslateLanguage.getAllLanguages().sorted() }.orEmpty() else emptyList() }

    /** ML Kit carries a list of its downloads. */
    override val sizes: Map<String, List<Int>> by lazy {
        if (all.isEmpty()) return@lazy emptyMap()
        attempt("sizes") {
            val text = context.resources.openRawResource(com.google.mlkit.nl.translate.R.raw.translate_models_metadata).bufferedReader().use { it.readText() }
            val packs = JSONObject(text).getJSONObject("PKG_HIGH")
            all.filter { it != Models.ENGLISH }.mapNotNull { code ->
                val pack = packs.optJSONObject(listOf(if (code == "he") "iw" else code, Models.ENGLISH).sorted().joinToString("_")) ?: return@mapNotNull null
                code to listOf(pack.getLong("DL_SZ"), pack.getLong("SZ")).map { (it / 1e6).roundToInt() }
            }.toMap()
        }.orEmpty()
    }

    override fun installed(then: (Set<String>) -> Unit) = answer(
        "list",
        { RemoteModelManager.getInstance().getDownloadedModels(TranslateRemoteModel::class.java) },
    ) { models -> then(models?.map { it.language }?.toSet().orEmpty()) }

    override fun download(code: String, anyNetwork: Boolean, then: (Boolean) -> Unit) = answer(
        "download",
        {
            val conditions = DownloadConditions.Builder().apply { if (!anyNetwork) requireWifi() }.build()
            RemoteModelManager.getInstance().download(model(code), conditions).continueWith {
                it.exception?.let { e -> Log.w(TAG, "Translator: download of $code", e) }
                it.isSuccessful
            }
        },
    ) { then(it == true) }

    override fun delete(code: String, then: () -> Unit) =
        answer("delete", { RemoteModelManager.getInstance().deleteDownloadedModel(model(code)) }) { then() }

    override fun identify(text: String, then: (Map<String, Float>) -> Unit) {
        val listener = if (started) attempt("identify") { LanguageIdentification.getClient() } else null
        if (listener == null) return then(emptyMap())
        answer("identify", { listener.identifyPossibleLanguages(text) }) { found ->
            attempt("identify") { listener.close() }
            then(found?.associate { it.languageTag to it.confidence }.orEmpty())
        }
    }

    override fun open(from: String, to: String): Engine.Interpreter? = attempt("open") {
        val options = TranslatorOptions.Builder().setSourceLanguage(from).setTargetLanguage(to).setExecutor(executor).build()
        val translator = Translation.getClient(options)
        object : Engine.Interpreter {
            private var open = true

            override fun translate(line: String, then: (String?) -> Unit) = answer("translate", { translator.translate(line) }, then)

            /** Closing twice would throw. */
            override fun close() {
                if (!open) return
                open = false
                attempt("close") { translator.close() }
            }
        }
    }

    private fun model(code: String) = TranslateRemoteModel.Builder(code).build()

    /** Starts [work] and always answers, with null if anything went wrong. */
    private fun <T> answer(what: String, work: () -> Task<T>, then: (T?) -> Unit) {
        val task = if (started) attempt(what, work) else null
        if (task == null) return then(null)
        task.addOnCompleteListener {
            if (it.isSuccessful) return@addOnCompleteListener then(it.result)
            if (!it.isCanceled) Log.w(TAG, "Translator: $what", it.exception)
            then(null)
        }
    }

    /** Parts of it may be missing on a tablet, down to the native library, so this catches errors as well. */
    private fun <T> attempt(what: String, work: () -> T): T? = try {
        work()
    } catch (e: Exception) {
        Log.w(TAG, "Translator: $what", e)
        null
    } catch (e: LinkageError) {
        Log.w(TAG, "Translator: $what", e)
        null
    }

    /**
     * All that ML Kit gets to see of this app. It works without Google Play services and only wants them for counting
     * its calls, so it doesn't reach them.
     */
    private class Alone(app: Context) : ContextWrapper(app) {
        override fun getApplicationContext(): Context = this

        override fun bindService(service: Intent, conn: ServiceConnection, flags: Int) =
            !isGoogle(service) && super.bindService(service, conn, flags)

        override fun bindService(service: Intent, flags: Int, executor: Executor, conn: ServiceConnection) =
            !isGoogle(service) && super.bindService(service, flags, executor, conn)

        private fun isGoogle(service: Intent) = (service.component?.packageName ?: service.`package`) == "com.google.android.gms"
    }
}
