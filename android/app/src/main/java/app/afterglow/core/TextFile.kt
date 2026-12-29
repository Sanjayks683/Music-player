package app.afterglow.core

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset
import java.nio.charset.CodingErrorAction

/** Reads small text files whose encoding nobody mentions. */
object TextFile {
    /** Bytes. A table of five thousand songs is about one and a half million. */
    const val LIMIT = 3_000_000

    /** The text, cut at the last whole line if it is longer than [limit], or `null` if this is no text. */
    fun read(input: InputStream, limit: Int = LIMIT): String? {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (out.size() <= limit) {
            val n = input.read(buffer, 0, minOf(buffer.size, limit + 1 - out.size()))
            if (n <= 0) break
            out.write(buffer, 0, n)
        }
        val cut = out.size() > limit
        return decode(out.toByteArray().let { if (cut) it.copyOf(limit) else it }, cut)
    }

    fun decode(bytes: ByteArray, cut: Boolean = false): String? {
        fun starts(vararg b: Int) = bytes.size >= b.size && b.indices.all { bytes[it] == b[it].toByte() }
        val text = when {
            starts(0xEF, 0xBB, 0xBF) -> String(bytes, 3, bytes.size - 3, Charsets.UTF_8)
            starts(0xFF, 0xFE) -> String(bytes, 2, bytes.size - 2, Charsets.UTF_16LE)
            starts(0xFE, 0xFF) -> String(bytes, 2, bytes.size - 2, Charsets.UTF_16BE)
            // Pictures and music have empty bytes near the start, text never does.
            bytes.take(4096).any { it == 0.toByte() } -> return null
            else -> utf8(bytes, cut) ?: String(bytes, WINDOWS)
        }
        return if (cut) text.substringBeforeLast('\n', text) else text
    }

    /** Strict, so that an old playlist in a Windows encoding is noticed. A character may be cut in half at the very end. */
    private fun utf8(bytes: ByteArray, cut: Boolean): String? {
        var end = bytes.size
        if (cut) while (end > 0 && end > bytes.size - 4 && bytes[end - 1].toInt() and 0xC0 == 0x80) end--
        if (cut && end > 0 && bytes[end - 1].toInt() and 0xC0 == 0xC0) end--
        return try {
            Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes, 0, end)).toString()
        } catch (_: CharacterCodingException) {
            null
        }
    }

    private val WINDOWS: Charset = try {
        Charset.forName("windows-1252")
    } catch (_: IllegalArgumentException) {
        Charsets.ISO_8859_1
    }
}
