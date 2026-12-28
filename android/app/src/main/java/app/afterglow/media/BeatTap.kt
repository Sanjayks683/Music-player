package app.afterglow.media

import android.Manifest
import android.content.Context
import android.media.audiofx.Visualizer
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.os.SystemClock
import android.util.Log
import app.afterglow.Permissions
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.core.CaptureScaling
import app.afterglow.core.Spectrum
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Listens to the music for the beat. Runs only while a visible stage wants it, music plays, the setting is on and the
 * microphone permission is granted (Android files this under "record audio"; the microphone itself is never used).
 *
 * It polls about 60 times a second instead of using the capture listener, which most devices cap at 20.
 */
class BeatTap(private val context: Context) {
    private val sinks = CopyOnWriteArrayList<(String) -> Unit>()

    /** Main thread. Session being analysed, or null while off. */
    private var session: Int? = null
    private var thread: HandlerThread? = null
    private var capture: Capture? = null

    init {
        context.app.hub.onChange { update() }
        context.app.config.onChange { update() }
    }

    /** [sink] gets 64 hex digits per frame, on a background thread. */
    fun attach(sink: (String) -> Unit) {
        sinks.addIfAbsent(sink)
        update()
    }

    fun detach(sink: (String) -> Unit) {
        sinks.remove(sink)
        update()
    }

    /** Call on the main thread whenever something it depends on may have changed. */
    fun update() {
        val hub = context.app.hub
        val want = sinks.isNotEmpty() && hub.playing && context.app.config.value.beat &&
            Permissions.has(context, Manifest.permission.RECORD_AUDIO)
        val next = if (want) hub.audioSession else null
        if (next == session) return
        session = next
        stop()
        if (next != null) start(next)
    }

    private fun start(session: Int) {
        val t = HandlerThread("beat", Process.THREAD_PRIORITY_DISPLAY).also { it.start() }
        val c = Capture(Handler(t.looper), session)
        thread = t
        capture = c
        c.handler.post(c)
    }

    private fun stop() {
        val c = capture ?: return
        val t = thread ?: return
        capture = null
        thread = null
        c.stopped = true
        c.handler.removeCallbacks(c)
        c.handler.post { c.release() }
        t.quitSafely()
    }

    /** One Visualizer and its polling loop. Everything here runs on the beat thread. */
    private inner class Capture(val handler: Handler, private val session: Int) : Runnable {
        @Volatile
        var stopped = false
        private var visualizer: Visualizer? = null
        private var spectrum: Spectrum? = null
        private var wave = ByteArray(0)
        private var previous = ByteArray(0)
        private val peak = Visualizer.MeasurementPeakRms()
        private var normalized = false
        private var measuredAt = 0L
        private var processedAt = 0L
        private var heardAt = 0L
        private var failures = 0

        override fun run() {
            if (stopped) return
            val delay = try {
                poll()
            } catch (e: RuntimeException) {
                // Not allowed, engine busy or gone. The web layer moves to the lyrics meanwhile.
                Log.w(TAG, "Beat capture failed on session $session", e)
                release()
                failures++
                (2_000L * failures).coerceAtMost(30_000)
            }
            if (!stopped) handler.postDelayed(this, delay)
        }

        /** Returns how long to wait until the next call. */
        private fun poll(): Long {
            val v = visualizer ?: open()
            val now = SystemClock.uptimeMillis()
            if (v.getWaveForm(wave) != Visualizer.SUCCESS) throw IllegalStateException("capture engine lost")
            adjust(v, now)
            // Nothing new since the last look.
            if (wave.contentEquals(previous)) return if (now - heardAt > SILENCE_MS) IDLE_MS else FRAME_MS
            wave.copyInto(previous)

            val s = spectrum ?: return IDLE_MS
            s.process(wave, ((now - processedAt) / 1000.0).coerceIn(0.0, 0.5))
            processedAt = now
            if (s.silent) {
                // Some outputs bypass the mixer and look silent from here. Stay quiet, look again now and then.
                return if (now - heardAt > SILENCE_MS) IDLE_MS else FRAME_MS
            }
            heardAt = now
            failures = 0
            if (!stopped) {
                val hex = s.toHex()
                sinks.forEach { it(hex) }
            }
            return (FRAME_MS - (SystemClock.uptimeMillis() - now)).coerceAtLeast(2)
        }

        private fun open(): Visualizer {
            val v = Visualizer(session)
            visualizer = v
            v.enabled = false
            val range = Visualizer.getCaptureSizeRange()
            v.captureSize = WANTED_SIZE.coerceIn(range[0], range[1])
            v.scalingMode = Visualizer.SCALING_MODE_AS_PLAYED
            v.measurementMode = Visualizer.MEASUREMENT_MODE_PEAK_RMS
            if (v.setEnabled(true) != Visualizer.SUCCESS) throw IllegalStateException("could not start capturing")
            normalized = false
            wave = ByteArray(v.captureSize)
            previous = ByteArray(v.captureSize)
            spectrum = Spectrum(v.captureSize, v.samplingRate / 1000)
            val now = SystemClock.uptimeMillis()
            measuredAt = now
            processedAt = now
            heardAt = now
            return v
        }

        private fun adjust(v: Visualizer, now: Long) {
            if (now - measuredAt < MEASURE_MS) return
            measuredAt = now
            if (v.getMeasurementPeakRms(peak) != Visualizer.SUCCESS) return
            // About -96 dB and less is plain silence, which says nothing about the volume.
            if (peak.mPeak < -9_000) return
            val next = CaptureScaling.useNormalized(normalized, peak.mPeak)
            if (next == normalized) return
            normalized = next
            v.scalingMode = if (next) Visualizer.SCALING_MODE_NORMALIZED else Visualizer.SCALING_MODE_AS_PLAYED
        }

        fun release() {
            val v = visualizer ?: return
            visualizer = null
            try {
                v.enabled = false
            } catch (_: IllegalStateException) {
                // Already gone.
            }
            v.release()
        }
    }

    private companion object {
        const val WANTED_SIZE = 1024
        const val FRAME_MS = 16L
        const val IDLE_MS = 400L
        const val SILENCE_MS = 1_500L
        const val MEASURE_MS = 500L
    }
}
