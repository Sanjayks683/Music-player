package app.afterglow

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import androidx.core.content.IntentCompat
import app.afterglow.core.TextFile
import java.io.IOException
import java.util.concurrent.Executors

/** A list of songs another app shared with this one, kept until the page asks for it. Main thread only. */
class SharedText {
    class Item(val text: String, val name: String)

    private val worker by lazy { Executors.newSingleThreadExecutor { r -> Thread(r, "shared-text") } }
    private var item: Item? = null

    /** Takes what [intent] brings, if anything, and calls [then] once it can be had from [take]. */
    fun offer(context: Context, intent: Intent, then: () -> Unit) {
        // Opened from the recent apps: the system hands over the old intent once more.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val file = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
                val name = (intent.getStringExtra(Intent.EXTRA_SUBJECT) ?: intent.getStringExtra(Intent.EXTRA_TITLE)).orEmpty()
                if (file != null) read(context, file, then) else if (!text.isNullOrBlank()) keep(Item(text.take(TextFile.LIMIT).toString(), name.take(NAME)), then)
            }
            Intent.ACTION_VIEW -> intent.data?.let { read(context, it, then) }
        }
    }

    /** Reads a list file in the background. The page is told of a file it can't use as well, so that nothing just stays silent. */
    fun read(context: Context, uri: Uri, then: () -> Unit) {
        // Only what another app hands out. A file path, or an address inside this app, would be somebody using our rights.
        if (uri.scheme != ContentResolver.SCHEME_CONTENT || uri.authority.orEmpty().startsWith(context.packageName)) return
        val resolver = context.contentResolver
        worker.execute {
            val name = name(resolver, uri)
            val text = try {
                resolver.openInputStream(uri)?.use { TextFile.read(it) }
            } catch (e: IOException) {
                Log.w(TAG, "Could not read the shared file", e)
                null
            } catch (e: RuntimeException) {
                // SecurityException, or anything the other app's provider throws at us.
                Log.w(TAG, "Not allowed to read the shared file", e)
                null
            }
            mainHandler.post { keep(Item(text.orEmpty(), name), then) }
        }
    }

    private fun keep(next: Item, then: () -> Unit) {
        item = next
        then()
    }

    private fun name(resolver: ContentResolver, uri: Uri): String = try {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: RuntimeException) {
        null
    }.orEmpty().ifEmpty { uri.lastPathSegment.orEmpty().substringAfterLast('/') }.take(NAME)

    fun take(): Item? = item.also { item = null }

    companion object {
        private const val NAME = 120

        /** For the file picker. Many file apps don't know a playlist when they see one, hence the last two. */
        val TYPES = arrayOf("text/*", "audio/x-mpegurl", "audio/mpegurl", "application/x-mpegurl", "application/vnd.apple.mpegurl", "application/csv", "application/vnd.ms-excel", "application/octet-stream")
    }
}
