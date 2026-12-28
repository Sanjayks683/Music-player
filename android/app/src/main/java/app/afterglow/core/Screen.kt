package app.afterglow.core

/** Plain rectangle, so this file needs no Android classes. */
data class Box(val left: Int, val top: Int, val right: Int, val bottom: Int) {
    val width get() = right - left
    val height get() = bottom - top
}

object Notch {
    /**
     * The camera notch in CSS pixels relative to the web view, as in docs/BRIDGE.md. [cutouts] and [view] are in
     * window pixels. `null` when there is none or it lies outside the view, as in split screen.
     */
    fun toCss(cutouts: List<Box>, view: Box, density: Float): Map<String, Any?>? {
        if (density <= 0) return null
        val r = cutouts
            .map { Box(maxOf(it.left, view.left), maxOf(it.top, view.top), minOf(it.right, view.right), minOf(it.bottom, view.bottom)) }
            .filter { it.width > 0 && it.height > 0 }
            .maxByOrNull { it.width.toLong() * it.height } ?: return null
        return linkedMapOf(
            "x" to (r.left - view.left) / density.toDouble(),
            "y" to (r.top - view.top) / density.toDouble(),
            "w" to r.width / density.toDouble(),
            "h" to r.height / density.toDouble(),
        )
    }
}

/** Fades the panel down when the music has been paused for a while on the lock screen. */
object Dimmer {
    const val DELAY_MS = 30_000L
    const val FADE_MS = 8_000L
    const val TARGET = 0.4f

    /** Factor for the brightness, [sinceMs] after the music paused or the screen was last touched. */
    fun factor(sinceMs: Long): Float {
        val x = ((sinceMs - DELAY_MS) / FADE_MS.toFloat()).coerceIn(0f, 1f)
        val eased = x * x * (3 - 2 * x)
        return 1 - (1 - TARGET) * eased
    }

    fun done(sinceMs: Long) = sinceMs >= DELAY_MS + FADE_MS
}
