package app.afterglow.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScreenTest {
    // Tab S9 Ultra, landscape, 2960x1848 at density 2: the camera sits in the middle of the upper long edge.
    private val full = Box(0, 0, 2960, 1848)
    private val cutout = Box(1390, 0, 1570, 60)

    @Test
    fun `notch in css pixels`() {
        assertEquals(mapOf("x" to 695.0, "y" to 0.0, "w" to 90.0, "h" to 30.0), Notch.toCss(listOf(cutout), full, 2f))
    }

    @Test
    fun `notch follows the view and is cut to it`() {
        assertEquals(mapOf("x" to 0.0, "y" to 0.0, "w" to 85.0, "h" to 20.0), Notch.toCss(listOf(cutout), Box(1400, 20, 2960, 1848), 2f))
        assertNull(Notch.toCss(listOf(cutout), Box(1600, 0, 2960, 1848), 2f))
        assertNull(Notch.toCss(emptyList(), full, 2f))
        assertNull(Notch.toCss(listOf(Box(0, 0, 0, 0)), full, 2f))
    }

    @Test
    fun `dimming waits, eases and stops at 40 percent`() {
        assertEquals(1f, Dimmer.factor(0), 0f)
        assertEquals(1f, Dimmer.factor(30_000), 0f)
        assertEquals(0.4f, Dimmer.factor(38_000), 1e-4f)
        assertEquals(0.4f, Dimmer.factor(3_600_000), 1e-4f)
        val steps = (30_000L..38_000L step 100).map(Dimmer::factor)
        assertTrue(steps.zipWithNext().all { (a, b) -> b <= a && a - b < 0.02f })
        assertTrue(!Dimmer.done(37_999) && Dimmer.done(38_000))
    }
}
