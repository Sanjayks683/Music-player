package app.afterglow.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sin

class SpectrumTest {
    private val rate = 48_000
    private val size = 1024

    private fun wave(vararg tones: Pair<Double, Double>) = ByteArray(size) { i ->
        (128 + tones.sumOf { (hz, a) -> a * 127 * sin(2 * PI * hz * i / rate) }).roundToInt().coerceIn(0, 255).toByte()
    }

    private fun bandOf(hz: Double) = (0 until Spectrum.BANDS).first { hz < Spectrum.edgeHz(it + 1) }

    @Test
    fun `bands run from 40 Hz to 12 kHz in equal steps`() {
        assertEquals(40.0, Spectrum.edgeHz(0), 1e-9)
        assertEquals(12_000.0, Spectrum.edgeHz(32), 1e-6)
        val ratio = Spectrum.edgeHz(1) / Spectrum.edgeHz(0)
        for (i in 1 until 32) assertEquals(ratio, Spectrum.edgeHz(i + 1) / Spectrum.edgeHz(i), 1e-9)
    }

    @Test
    fun `a tone lights up its own band most`() {
        for (hz in listOf(120.0, 250.0, 440.0, 1_000.0, 3_000.0, 8_000.0)) {
            val s = Spectrum(size, rate)
            s.process(wave(hz to 0.8), 0.016)
            val loudest = s.bands.indices.maxBy { s.bands[it] }
            assertTrue("$hz Hz landed in band $loudest, not ${bandOf(hz)}", abs(loudest - bandOf(hz)) <= 1)
            assertTrue("$hz Hz too weak: ${s.bands[loudest]}", s.bands[loudest] >= 240)
            assertFalse(s.silent)
        }
    }

    @Test
    fun `bass stays in the bass bands`() {
        val s = Spectrum(size, rate)
        s.process(wave(60.0 to 0.9), 0.016)
        assertTrue(s.bands.take(5).max() > 200)
        assertTrue("treble shows ${s.bands.toList()}", s.bands.drop(16).max() < 60)
    }

    @Test
    fun `silence is silence`() {
        val s = Spectrum(size, rate)
        s.process(ByteArray(size) { 128.toByte() }, 0.016)
        assertTrue(s.silent)
        assertEquals("0".repeat(64), s.toHex())
        // Off by one step all over: some devices do that.
        s.process(ByteArray(size) { 127.toByte() }, 0.016)
        assertTrue(s.silent)
    }

    @Test
    fun `quiet and loud playback end up at a similar height, a drop does not`() {
        val loud = Spectrum(size, rate)
        val quiet = Spectrum(size, rate)
        repeat(600) {
            loud.process(wave(200.0 to 0.8), 0.016)
            quiet.process(wave(200.0 to 0.1), 0.016)
        }
        assertTrue(abs(loud.bands.max() - quiet.bands.max()) < 12)
        val before = loud.bands.max()
        loud.process(wave(200.0 to 0.1), 0.016)
        assertTrue("a drop has to show", loud.bands.max() < before - 60)
    }

    @Test
    fun `hex has two lowercase digits per band`() {
        val s = Spectrum(size, rate)
        s.process(wave(100.0 to 0.5, 2_000.0 to 0.3), 0.016)
        val hex = s.toHex()
        assertTrue(Regex("[0-9a-f]{64}").matches(hex))
        assertEquals(s.bands.toList(), hex.chunked(2).map { it.toInt(16) })
    }

    @Test
    fun `other capture sizes and rates work`() {
        for (n in listOf(128, 256, 512)) for (r in listOf(44_100, 48_000, 96_000)) {
            val s = Spectrum(n, r)
            s.process(ByteArray(n) { i -> (128 + 100 * sin(2 * PI * 1_000 * i / r)).roundToInt().toByte() }, 0.016)
            val loudest = s.bands.indices.maxBy { s.bands[it] }
            // A short capture is coarse: allow one bin to each side.
            val off = maxOf(Spectrum.edgeHz(loudest) - 1_000, 1_000 - Spectrum.edgeHz(loudest + 1), 0.0)
            assertTrue("n=$n r=$r landed in $loudest", off <= r.toDouble() / n)
        }
    }

    @Test
    fun `scaling changes with the volume, without flapping`() {
        assertTrue(CaptureScaling.useNormalized(false, -3_000))
        assertFalse(CaptureScaling.useNormalized(true, -600))
        assertTrue(CaptureScaling.useNormalized(true, -2_000))
        assertFalse(CaptureScaling.useNormalized(false, -2_000))
    }
}
