package app.afterglow.stage

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import app.afterglow.TAG
import app.afterglow.mainHandler
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.util.concurrent.Executors

/**
 * Receives recorded WebM lyric clip chunks from WebView, saves the finished clip into `Movies/Afterglow` via
 * MediaStore (no storage permission needed on Android 10+), and optionally triggers Android's native Share sheet.
 */
class ClipSaver(private val context: Context) {
    private class Session(
        val id: Int,
        val name: String,
        val mime: String,
        val share: Boolean,
        val file: File,
        val out: OutputStream,
        var bytes: Long = 0,
        var failed: String? = null,
    )

    private val exec = Executors.newSingleThreadExecutor { r -> Thread(r, "afterglow-clip").apply { isDaemon = true } }
    private var current: Session? = null

    fun start(id: Int, name: String, mime: String, share: Boolean) {
        val safeName = sanitizeName(name)
        val safeMime = mime.substringBefore(';').trim().ifEmpty { "video/webm" }
        exec.execute {
            abortCurrent()
            try {
                val dir = File(context.cacheDir, "clips").apply { mkdirs() }
                val tmp = File(dir, "clip-$id.tmp")
                current = Session(id, safeName, safeMime, share, tmp, BufferedOutputStream(FileOutputStream(tmp)))
            } catch (e: Exception) {
                Log.w(TAG, "ClipSaver: start failed", e)
            }
        }
    }

    fun chunk(id: Int, base64: String) {
        if (base64.isEmpty()) return
        exec.execute {
            val s = current ?: return@execute
            if (s.id != id || s.failed != null) return@execute
            try {
                val data = Base64.decode(base64, Base64.DEFAULT)
                if (s.bytes + data.size > MAX_BYTES) {
                    s.failed = "Clip exceeded maximum size."
                    return@execute
                }
                s.out.write(data)
                s.bytes += data.size
            } catch (e: Exception) {
                Log.w(TAG, "ClipSaver: chunk failed", e)
                s.failed = "Could not write clip data."
            }
        }
    }

    fun finish(
        id: Int,
        onShare: (uri: Uri, mime: String, name: String) -> Unit,
        onDone: (Map<String, Any?>) -> Unit,
    ) {
        exec.execute {
            val s = current
            if (s == null || s.id != id) {
                post(onDone, mapOf("id" to id, "ok" to false, "msg" to "Clip session was lost."))
                return@execute
            }
            current = null
            runCatching { s.out.flush(); s.out.close() }
            try {
                val err = s.failed
                if (err != null || s.bytes <= 0L) {
                    post(onDone, mapOf("id" to id, "ok" to false, "msg" to (err ?: "Recorded clip was empty.")))
                    return@execute
                }
                val uri = writeToMediaStore(s)
                if (uri == null) {
                    post(onDone, mapOf("id" to id, "ok" to false, "msg" to "Could not save clip to Movies."))
                    return@execute
                }
                val mb = "%.1f".format(s.bytes / (1024.0 * 1024.0))
                val msg = "Saved to Movies/Afterglow/${s.name} ($mb MB)"
                mainHandler.post {
                    onDone(mapOf("id" to id, "ok" to true, "msg" to msg, "uri" to uri.toString()))
                    if (s.share) onShare(uri, s.mime, s.name)
                }
            } catch (e: Exception) {
                Log.w(TAG, "ClipSaver: finish failed", e)
                post(onDone, mapOf("id" to id, "ok" to false, "msg" to "Could not save clip to Movies."))
            } finally {
                runCatching { s.file.delete() }
            }
        }
    }

    fun close() {
        exec.execute { abortCurrent() }
        exec.shutdown()
    }

    private fun abortCurrent() {
        val old = current ?: return
        current = null
        runCatching { old.out.close() }
        runCatching { old.file.delete() }
    }

    private fun writeToMediaStore(s: Session): Uri? {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, s.name)
            put(MediaStore.MediaColumns.MIME_TYPE, s.mime)
            put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/Afterglow")
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: return null
        return try {
            resolver.openOutputStream(uri)?.use { dst ->
                s.file.inputStream().use { src -> src.copyTo(dst) }
            } ?: throw IllegalStateException("No output stream for $uri")
            val ready = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
            resolver.update(uri, ready, null, null)
            uri
        } catch (e: Exception) {
            runCatching { resolver.delete(uri, null, null) }
            throw e
        }
    }

    private fun post(onDone: (Map<String, Any?>) -> Unit, map: Map<String, Any?>) {
        mainHandler.post { onDone(map) }
    }

    companion object {
        const val MAX_BYTES = 48L * 1024L * 1024L

        internal fun sanitizeName(raw: String): String {
            val base = raw.substringAfterLast('/').substringAfterLast('\\')
                .removeSuffix(".webm")
                .lowercase()
                .replace(Regex("[^a-z0-9_-]+"), "-")
                .trim('-')
                .take(48)
                .ifEmpty { "afterglow-clip" }
            return "$base.webm"
        }
    }
}
