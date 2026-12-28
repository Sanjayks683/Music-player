package app.afterglow.ui

import android.annotation.SuppressLint
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.media.AudioManager
import android.os.Bundle
import android.view.KeyEvent
import android.view.Window
import android.view.WindowManager.LayoutParams
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import app.afterglow.stage.Mode
import app.afterglow.stage.Shell
import app.afterglow.stage.StageHost

/** Common part of the app and the lock screen: a full-screen window with one [StageHost] in it. */
abstract class StageActivity(private val mode: Mode) : ComponentActivity(), Shell {
    protected lateinit var host: StageHost
        private set

    override val stageWindow: Window? get() = window

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        volumeControlStream = AudioManager.STREAM_MUSIC
        host = StageHost(this, mode, this)
        host.screen.setUp()
        setContentView(host.view)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = back()
        })
    }

    override fun onStart() {
        super.onStart()
        host.show()
    }

    override fun onStop() {
        host.hide()
        super.onStop()
    }

    override fun onDestroy() {
        host.destroy()
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) host.onFocus()
    }

    /** Rotation, resizing, split screen, DeX, a keyboard cover: the page just gets a new size. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        host.screen.onMoved()
    }

    // Activity.dispatchKeyEvent is public API; only the androidx class in between is marked as internal.
    @SuppressLint("RestrictedApi")
    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
        host.onKey(event, ::back) || super.dispatchKeyEvent(event)

    private fun back() = host.askBack { handled -> if (!handled && !isFinishing) goBack() }

    /** Back with nothing left to close on the page. */
    protected abstract fun goBack()

    override fun holdScreen(on: Boolean) {
        if (on) window.addFlags(LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun orientation(mode: String) {
        requestedOrientation = orientationOf(mode)
    }

    companion object {
        fun orientationOf(mode: String) = when (mode) {
            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }
}
