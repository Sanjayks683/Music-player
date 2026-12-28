package app.afterglow.core

/** Small JSON writer for what goes to the web layer. The result is also a valid JavaScript expression. */
object Json {
    fun encode(value: Any?): String = StringBuilder().also { write(it, value) }.toString()

    private fun write(out: StringBuilder, value: Any?) {
        when (value) {
            null -> out.append("null")
            is String -> string(out, value)
            is Boolean -> out.append(value)
            is Double -> number(out, value)
            is Float -> number(out, value.toDouble())
            is Number -> out.append(value)
            is Map<*, *> -> {
                out.append('{')
                var first = true
                for ((k, v) in value) {
                    if (first) first = false else out.append(',')
                    string(out, k.toString())
                    out.append(':')
                    write(out, v)
                }
                out.append('}')
            }
            is Iterable<*> -> {
                out.append('[')
                var first = true
                for (v in value) {
                    if (first) first = false else out.append(',')
                    write(out, v)
                }
                out.append(']')
            }
            else -> string(out, value.toString())
        }
    }

    /** JSON has no NaN or Infinity. At most three decimals: every number we send is seconds or a ratio. */
    private fun number(out: StringBuilder, d: Double) {
        if (d.isNaN() || d.isInfinite()) {
            out.append("null")
            return
        }
        val milli = Math.round(d * 1000)
        val whole = milli / 1000
        val rest = Math.abs(milli % 1000)
        if (milli < 0 && whole == 0L) out.append('-')
        out.append(whole)
        if (rest != 0L) {
            out.append('.')
            out.append(rest.toString().padStart(3, '0').trimEnd('0'))
        }
    }

    private fun string(out: StringBuilder, s: String) {
        out.append('"')
        for (i in s.indices) {
            val c = s[i]
            when {
                c == '"' -> out.append("\\\"")
                c == '\\' -> out.append("\\\\")
                c == '\n' -> out.append("\\n")
                c == '\r' -> out.append("\\r")
                c == '\t' -> out.append("\\t")
                // Control characters, the two line separators JavaScript once choked on, and half emoji.
                c < ' ' || c == '\u2028' || c == '\u2029' || isLone(s, i) -> escape(out, c)
                else -> out.append(c)
            }
        }
        out.append('"')
    }

    private fun isLone(s: String, i: Int): Boolean {
        val c = s[i]
        return when {
            c.isHighSurrogate() -> i + 1 >= s.length || !s[i + 1].isLowSurrogate()
            c.isLowSurrogate() -> i == 0 || !s[i - 1].isHighSurrogate()
            else -> false
        }
    }

    private fun escape(out: StringBuilder, c: Char) {
        out.append("\\u").append(c.code.toString(16).padStart(4, '0'))
    }
}
