package app.afterglow.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Turns 8-bit waveform captures into 32 log-spaced bands, 40 Hz to 12 kHz, 0..255 on a decibel scale.
 *
 * It runs its own FFT because the platform's one (Visualizer.getFft) is fixed-point, has no window, and folds loud
 * bins back down to fit a byte, which eats exactly the kick drums we are after.
 */
class Spectrum(private val captureSize: Int, private val sampleRate: Int) {
    val bands = IntArray(BANDS)
    /** True when the last capture had no sound in it. */
    var silent = true
        private set

    // Padding with zeros to twice the length gives smoother steps between the narrow bass bands.
    private val n = captureSize * 2
    private val re = DoubleArray(n)
    private val im = DoubleArray(n)
    private val window = DoubleArray(captureSize) { 0.5 - 0.5 * cos(2 * PI * it / (captureSize - 1)) }
    private val cosT = DoubleArray(n / 2) { cos(2 * PI * it / n) }
    private val sinT = DoubleArray(n / 2) { -sin(2 * PI * it / n) }
    private val power = DoubleArray(n / 2)
    private val edges = DoubleArray(BANDS + 1) { edgeHz(it) * n / sampleRate }
    private val tilt = DoubleArray(BANDS) { tiltDb(sqrt(edgeHz(it) * edgeHz(it + 1))) }
    /** Loudest band of the recent past, in dB below full scale. */
    private var refDb = START_REF_DB
    private val hex = CharArray(BANDS * 2)

    init {
        require(captureSize >= 128 && captureSize and (captureSize - 1) == 0) { "capture size must be a power of two" }
    }

    /** [wave] is unsigned 8-bit PCM, 128 = zero. [dt] is the time since the last call in seconds. */
    fun process(wave: ByteArray, dt: Double) {
        var mean = 0.0
        for (i in 0 until captureSize) mean += (wave[i].toInt() and 0xff)
        mean /= captureSize
        var peak = 0.0
        for (i in 0 until captureSize) {
            val x = (wave[i].toInt() and 0xff) - mean
            peak = max(peak, abs(x))
            re[i] = x / 128.0 * window[i]
        }
        silent = peak < 1.5
        if (silent) {
            bands.fill(0)
            return
        }
        for (i in captureSize until n) re[i] = 0.0
        im.fill(0.0)
        fft()
        // A full-scale sine comes out as 1: the window halves it and it splits over two mirrored bins.
        val scale = 4.0 / captureSize
        for (i in power.indices) {
            val a = re[i] * scale
            val b = im[i] * scale
            power[i] = a * a + b * b
        }

        var top = FLOOR_DB
        for (b in 0 until BANDS) {
            val db = 10 * log10(bandPower(edges[b], edges[b + 1]) + 1e-12) + tilt[b]
            levels[b] = db
            top = max(top, db)
        }
        // Slow gain, so a low volume setting looks like a high one while quiet passages stay quiet.
        refDb = max(top, refDb - REF_FALL_DB_PER_S * dt).coerceIn(MIN_REF_DB, 0.0)
        for (b in 0 until BANDS) {
            bands[b] = ((levels[b] - refDb + RANGE_DB) / RANGE_DB * 255).toInt().coerceIn(0, 255)
        }
    }

    private val levels = DoubleArray(BANDS)

    /** Strongest bin between two fractional bin positions, reading between bins for bands narrower than one. */
    private fun bandPower(from: Double, to: Double): Double {
        var best = max(powerAt(from), max(powerAt((from + to) / 2), powerAt(to)))
        var i = from.toInt() + 1
        while (i < to && i < power.size) {
            best = max(best, power[i])
            i++
        }
        return best
    }

    private fun powerAt(x: Double): Double {
        val i = x.toInt()
        if (i + 1 >= power.size) return 0.0
        val f = x - i
        return power[i] * (1 - f) + power[i + 1] * f
    }

    /** In-place radix-2 FFT. */
    private fun fft() {
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val r = re[i]; re[i] = re[j]; re[j] = r
                val m = im[i]; im[i] = im[j]; im[j] = m
            }
        }
        var len = 2
        while (len <= n) {
            val half = len / 2
            val step = n / len
            var i = 0
            while (i < n) {
                var k = 0
                for (a in i until i + half) {
                    val b = a + half
                    val xr = re[b] * cosT[k] - im[b] * sinT[k]
                    val xi = re[b] * sinT[k] + im[b] * cosT[k]
                    re[b] = re[a] - xr
                    im[b] = im[a] - xi
                    re[a] += xr
                    im[a] += xi
                    k += step
                }
                i += len
            }
            len = len shl 1
        }
    }

    /** 64 lowercase hex digits, two per band. */
    fun toHex(): String {
        for (b in 0 until BANDS) {
            hex[b * 2] = DIGITS[bands[b] shr 4]
            hex[b * 2 + 1] = DIGITS[bands[b] and 15]
        }
        return String(hex)
    }

    companion object {
        const val BANDS = 32
        const val LOW_HZ = 40.0
        const val HIGH_HZ = 12_000.0
        /** What spans 0..255. */
        const val RANGE_DB = 48.0
        private const val FLOOR_DB = -120.0
        private const val START_REF_DB = -18.0
        /** Never lift anything quieter than this to full height: that is only hiss. */
        private const val MIN_REF_DB = -42.0
        private const val REF_FALL_DB_PER_S = 2.0
        private const val DIGITS = "0123456789abcdef"

        /** Lower edge of band [i]; edge 32 is the upper end. */
        fun edgeHz(i: Int): Double = LOW_HZ * (HIGH_HZ / LOW_HZ).pow(i.toDouble() / BANDS)

        /** Music gets quieter towards the treble by roughly 3 dB per octave. Undo that so every band moves. */
        private fun tiltDb(hz: Double): Double = 3 * ln(hz / 120) / ln(2.0)
    }
}

/**
 * How the Visualizer should scale its 8-bit captures. AS_PLAYED keeps the difference between a kick and the rest, so
 * it is the better one, but at low volume only a few steps of the 8 bits are left; then NORMALIZED is.
 */
object CaptureScaling {
    /** [peakMb] is the measured true peak in millibels, 0 = full scale. */
    fun useNormalized(current: Boolean, peakMb: Int): Boolean = when {
        peakMb > -1_800 -> false
        peakMb < -2_400 -> true
        else -> current
    }
}
