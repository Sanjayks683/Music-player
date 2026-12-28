package app.afterglow.media

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ImageDecoder
import android.graphics.drawable.Icon
import android.net.Uri
import android.provider.MediaStore
import android.util.Log
import android.util.Size
import android.webkit.WebResourceResponse
import androidx.core.graphics.createBitmap
import androidx.core.graphics.get
import androidx.core.graphics.scale
import androidx.webkit.WebViewAssetLoader
import app.afterglow.TAG
import app.afterglow.mainHandler
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.max
import kotlin.math.roundToInt

sealed interface ArtSource {
    data class Picture(val bitmap: Bitmap) : ArtSource
    data class Content(val uri: Uri) : ArtSource
    data class Symbol(val icon: Icon) : ArtSource
    /** An audio file of ours; its embedded cover. */
    data class Thumbnail(val uri: Uri) : ArtSource
}

/** Saves covers as files and serves them to the web view at /art/. */
class ArtStore(private val context: Context) : WebViewAssetLoader.PathHandler {
    private class Job(val key: String, val sources: List<ArtSource>, val done: (String, String) -> Unit)

    private val dir = File(context.cacheDir, "art")
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "art").apply { priority = Thread.MIN_PRIORITY + 1 } }
    private val waiting = AtomicReference<Job?>()

    /** Look of a bitmap → its URL. Worker thread only. */
    private val seen = object : LinkedHashMap<Long, String>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: Map.Entry<Long, String>) = size > 48
    }

    /** Works out the cover for [key]; calls [done] with (key, url) on the main thread if there is one. */
    fun request(key: String, sources: List<ArtSource>, done: (String, String) -> Unit) {
        if (sources.isEmpty()) return
        // Only the newest request matters.
        if (waiting.getAndSet(Job(key, sources, done)) == null) {
            worker.execute {
                val job = waiting.getAndSet(null) ?: return@execute
                val url = try {
                    save(job.sources)
                } catch (e: IOException) {
                    Log.w(TAG, "Could not save a cover", e)
                    null
                } catch (e: RuntimeException) {
                    Log.w(TAG, "Could not read a cover", e)
                    null
                } catch (e: OutOfMemoryError) {
                    Log.w(TAG, "Cover too large", e)
                    null
                }
                if (url != null) mainHandler.post { job.done(job.key, url) }
            }
        }
    }

    private fun save(sources: List<ArtSource>): String? {
        var best: Bitmap? = null
        for (s in sources) {
            val b = load(s) ?: continue
            if (side(b) < 32) continue
            if (best == null || side(b) > side(best)) best = b
            if (side(best) >= GOOD_ENOUGH) break
        }
        val bitmap = best ?: return null
        val print = fingerprint(bitmap)
        seen[print]?.let { url ->
            val file = File(dir, url.substringAfterLast('/'))
            if (file.setLastModified(System.currentTimeMillis())) return url
        }

        val bytes = ByteArrayOutputStream(256 * 1024).also { flatten(bitmap).compress(Bitmap.CompressFormat.JPEG, 92, it) }.toByteArray()
        val name = MessageDigest.getInstance("SHA-1").digest(bytes).joinToString("") { "%02x".format(it) } + ".jpg"
        write(File(dir, name), bytes)
        trim()
        return (URL + name).also { seen[print] = it }
    }

    private fun load(s: ArtSource): Bitmap? = try {
        when (s) {
            is ArtSource.Picture -> soft(s.bitmap)
            is ArtSource.Content -> ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, s.uri)) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val k = MAX_SIDE.toFloat() / max(info.size.width, info.size.height)
                if (k < 1) decoder.setTargetSize((info.size.width * k).roundToInt().coerceAtLeast(1), (info.size.height * k).roundToInt().coerceAtLeast(1))
            }
            is ArtSource.Symbol -> s.icon.loadDrawable(context)?.let { d ->
                val w = d.intrinsicWidth.coerceIn(1, MAX_SIDE)
                val h = d.intrinsicHeight.coerceIn(1, MAX_SIDE)
                createBitmap(w, h).also { d.setBounds(0, 0, w, h); d.draw(Canvas(it)) }
            }
            is ArtSource.Thumbnail -> soft(context.contentResolver.loadThumbnail(s.uri, Size(MAX_SIDE, MAX_SIDE), null))
        }
    } catch (e: IOException) {
        null
    } catch (e: RuntimeException) {
        // Other apps hand out addresses that we may not open, recycled bitmaps and the like.
        Log.d(TAG, "Skipped a cover source: $e")
        null
    }

    /** Hardware bitmaps cannot be read pixel by pixel. */
    private fun soft(b: Bitmap): Bitmap? = if (b.config == Bitmap.Config.HARDWARE) b.copy(Bitmap.Config.ARGB_8888, false) else b

    /** At most 1024 px, on black, because JPEG has no transparency. */
    private fun flatten(b: Bitmap): Bitmap {
        val k = MAX_SIDE.toFloat() / side(b)
        val small = if (k < 1) b.scale((b.width * k).roundToInt().coerceAtLeast(1), (b.height * k).roundToInt().coerceAtLeast(1)) else b
        if (!small.hasAlpha()) return small
        return createBitmap(small.width, small.height).also { out ->
            out.eraseColor(android.graphics.Color.BLACK)
            Canvas(out).drawBitmap(small, 0f, 0f, null)
        }
    }

    private fun side(b: Bitmap) = max(b.width, b.height)

    /** Cheap check for "the same picture again": players resend the cover with every update. */
    private fun fingerprint(b: Bitmap): Long {
        var h = b.width * 31L + b.height
        for (y in 0 until 16) for (x in 0 until 16) {
            h = h * 1_000_003 + b[(x * 2 + 1) * b.width / 32, (y * 2 + 1) * b.height / 32]
        }
        return h
    }

    private fun write(file: File, bytes: ByteArray) {
        if (file.length() == bytes.size.toLong()) {
            file.setLastModified(System.currentTimeMillis())
            return
        }
        dir.mkdirs()
        val part = File.createTempFile("cover", ".tmp", dir)
        part.writeBytes(bytes)
        if (!part.renameTo(file)) part.delete()
    }

    private fun trim() {
        val files = dir.listFiles() ?: return
        if (files.size <= MAX_FILES) return
        files.sortedByDescending { it.lastModified() }.drop(MAX_FILES * 3 / 4).forEach { it.delete() }
    }

    /** Requests for /art/<name> from the web view. Runs on its threads. */
    override fun handle(path: String): WebResourceResponse {
        val file = when {
            COVER.matches(path) -> File(dir, path).takeIf { it.isFile }
            else -> ALBUM.matchEntire(path)?.let { album(it.groupValues[1].toLong(), path) }
        } ?: return missing()
        return try {
            WebResourceResponse("image/jpeg", null, 200, "OK", mapOf("Cache-Control" to "max-age=31536000, immutable"), file.inputStream())
        } catch (_: IOException) {
            missing()
        }
    }

    /** Covers for the library list, made when the list first asks for them. */
    private fun album(id: Long, name: String): File? {
        val file = File(dir, name)
        if (file.isFile) return file
        return try {
            val uri = ContentUris.withAppendedId(MediaStore.Audio.Albums.EXTERNAL_CONTENT_URI, id)
            val b = soft(context.contentResolver.loadThumbnail(uri, Size(ALBUM_SIDE, ALBUM_SIDE), null)) ?: return null
            write(file, ByteArrayOutputStream().also { flatten(b).compress(Bitmap.CompressFormat.JPEG, 88, it) }.toByteArray())
            file.takeIf { it.isFile }
        } catch (_: IOException) {
            null
        } catch (e: RuntimeException) {
            Log.d(TAG, "No cover for album $id: $e")
            null
        }
    }

    companion object {
        const val URL = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/art/"
        private const val MAX_SIDE = 1024
        private const val GOOD_ENOUGH = 480
        private const val ALBUM_SIDE = 256
        private const val MAX_FILES = 800
        private val COVER = Regex("[0-9a-f]{40}\\.jpg")
        private val ALBUM = Regex("a(\\d{1,18})\\.jpg")

        fun albumUrl(albumId: Long) = "${URL}a$albumId.jpg"
        fun missing() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }
}
