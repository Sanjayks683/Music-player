package app.afterglow.stage

import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.view.View
import android.view.Window
import android.view.WindowManager.LayoutParams
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import app.afterglow.core.Dimmer
import app.afterglow.mainHandler
import kotlin.math.abs

/**
 * What a stage asks of its window: full screen up to and around the camera, 120 Hz while music plays, brightness, and
 * how long the screen stays on. Everything is given back the moment the stage is hidden.
 */
class StageWindow(
    private val shell: Shell,
    private val view: View,
    private val mode: Mode,
    /** How long a pause may last before the screen may sleep. */
    private val pauseLimitMs: () -> Long,
) {
    /** 0..1, or negative for the system's own brightness. */
    var brightness = -1f
        set(value) {
            field = if (value.isFinite() && value >= 0) value.coerceIn(MIN_BRIGHTNESS, 1f) else -1f
            update()
        }

    /** The web layer's wish: its "keep the screen on" switch, also the cup button over the lock screen. */
    var keepAwake = mode != Mode.APP
        set(value) {
            field = value
            update()
        }

    /** What draws the picture; the frame rate is asked for on this very view. */
    var content: View? = null
        set(value) {
            field = value
            update()
        }

    private var visible = false
    private var playing = false
    private var pausedAt = 0L
    private var touchedAt = 0L
    private var holding = false
    /** System brightness when a fade began, 0..1. */
    private var fadeFrom = -1f
    private val tick = Runnable { update() }

    /** Once per window, before it is shown. */
    fun setUp() {
        val w = shell.stageWindow ?: return
        w.addFlags(LayoutParams.FLAG_HARDWARE_ACCELERATED)
        WindowCompat.setDecorFitsSystemWindows(w, false)
        w.attributes = w.attributes.apply {
            // On the Tab S9 Ultra the camera sits in a long edge. SHORT_EDGES would leave a black bar there in
            // landscape; only ALWAYS (Android 11 and later) draws around it.
            layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 30) {
                LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
                LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        immersive()
    }

    fun immersive() {
        val w = shell.stageWindow ?: return
        WindowCompat.getInsetsController(w, w.decorView).apply {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }

    fun show(playing: Boolean) {
        visible = true
        this.playing = playing
        pausedAt = SystemClock.uptimeMillis()
        touchedAt = pausedAt
        immersive()
        update()
    }

    fun hide() {
        visible = false
        update()
    }

    fun onPlaying(on: Boolean) {
        if (on == playing) return
        playing = on
        pausedAt = SystemClock.uptimeMillis()
        update()
    }

    fun onTouch() {
        touchedAt = SystemClock.uptimeMillis()
        if (!playing) update()
    }

    /** Works out what the window should be like now, and when to look again. */
    fun update() {
        mainHandler.removeCallbacks(tick)
        if (!visible) {
            fadeFrom = -1f
            apply(fast = false, factor = 1f)
            hold(false)
            return
        }
        val now = SystemClock.uptimeMillis()
        val paused = if (playing) 0 else now - pausedAt
        val touched = now - touchedAt
        val quiet = if (playing) 0 else now - maxOf(pausedAt, touchedAt)
        val limit = pauseLimitMs()
        val fades = mode != Mode.APP

        // Stay at max native Hz while playing, just after pause, or just after touch (smooth sheet scrolling).
        val active = playing || paused < REST_MS || touched < REST_MS
        apply(fast = active, factor = if (fades) Dimmer.factor(quiet) else 1f)
        // Over the lock screen the AOD logic ends the show itself.
        hold(keepAwake && (mode == Mode.LOCK || quiet < limit))

        if (playing) return
        val next = listOfNotNull(
            (REST_MS - paused).takeIf { it > 0 },
            (REST_MS - touched).takeIf { it > 0 },
            (Dimmer.DELAY_MS - quiet).takeIf { fades && it > 0 },
            FADE_STEP_MS.takeIf { fades && quiet >= Dimmer.DELAY_MS && !Dimmer.done(quiet) },
            (limit - quiet).takeIf { mode != Mode.LOCK && it > 0 },
        ).minOrNull() ?: return
        mainHandler.postDelayed(tick, next + 5)
    }

    private fun hold(on: Boolean) {
        if (on == holding) return
        holding = on
        shell.holdScreen(on)
    }

    private fun apply(fast: Boolean, factor: Float) {
        val w = shell.stageWindow ?: return
        val modeId = if (fast) fastestMode() else 0
        val level = level(factor)
        val p = w.attributes
        if (p.preferredDisplayModeId != modeId || abs(p.screenBrightness - level) > 0.002f) {
            p.preferredDisplayModeId = modeId
            p.screenBrightness = level
            w.attributes = p
        }
        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15 lowers the frame rate of views it thinks are calm, whatever the display mode says.
            w.isFrameRatePowerSavingsBalanced = !fast
            content?.requestedFrameRate = if (fast) maxRefreshRate() else View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
        }
    }

    private fun level(factor: Float): Float {
        if (factor >= 1f) {
            fadeFrom = -1f
            return brightness
        }
        if (brightness >= 0) return (brightness * factor).coerceAtLeast(MIN_BRIGHTNESS)
        if (fadeFrom < 0) fadeFrom = systemBrightness()
        return (fadeFrom * factor).coerceAtLeast(MIN_BRIGHTNESS)
    }

    /** One UI keeps this value up to date with adaptive brightness on, too. */
    private fun systemBrightness(): Float =
        Settings.System.getInt(view.context.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128).coerceIn(1, 255) / 255f

    /** Highest native resolution paired with the fastest refresh rate supported by this display. */
    private fun fastestMode(): Int {
        val display = view.display ?: return 0
        return display.supportedModes
            .sortedWith(compareByDescending<android.view.Display.Mode> { it.physicalWidth.toLong() * it.physicalHeight.toLong() }.thenByDescending { it.refreshRate })
            .firstOrNull()?.modeId ?: 0
    }

    private fun maxRefreshRate(): Float =
        view.display?.supportedModes?.maxOfOrNull { it.refreshRate }?.coerceAtLeast(FAST_HZ) ?: FAST_HZ

    /** Call when the view has moved to another display or window, as with DeX. */
    fun onMoved() {
        immersive()
        update()
    }

    private companion object {
        const val REST_MS = 6_000L
        const val FADE_STEP_MS = 100L
        const val FAST_HZ = 120f
        /** Zero would switch some panels off. */
        const val MIN_BRIGHTNESS = 0.004f
    }
}
