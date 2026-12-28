package app.afterglow.ui

import android.content.Context
import android.service.dreams.DreamService
import android.view.KeyEvent
import android.view.Window
import app.afterglow.app
import app.afterglow.stage.Mode
import app.afterglow.stage.Shell
import app.afterglow.stage.StageHost

/** The lyrics as a screensaver, for a tablet on the charger or in a dock. */
class LyricsDreamService : DreamService(), Shell {
    private var host: StageHost? = null

    override val stageWindow: Window? get() = window

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        // Touches go to the page instead of ending the screensaver.
        isInteractive = true
        isFullscreen = true
        val h = StageHost(this, Mode.DREAM, this)
        host = h
        h.screen.setUp()
        setContentView(h.view)
    }

    override fun onDreamingStarted() {
        super.onDreamingStarted()
        app.aod.dream(true)
        host?.show()
    }

    override fun onDreamingStopped() {
        host?.hide()
        app.aod.dream(false)
        super.onDreamingStopped()
    }

    override fun onDetachedFromWindow() {
        host?.destroy()
        host = null
        super.onDetachedFromWindow()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) host?.onFocus()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val h = host ?: return super.dispatchKeyEvent(event)
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) back()
            return true
        }
        return h.onKey(event, ::back) || super.dispatchKeyEvent(event)
    }

    private fun back() {
        host?.askBack { handled -> if (!handled) leave() }
    }

    override fun leave() {
        val h = host
        if (h == null) wakeUp() else h.view.fadeOut(::wakeUp)
    }

    /** Bright also means "stay on"; without it the tablet may dim and go to sleep. */
    override fun holdScreen(on: Boolean) {
        isScreenBright = on
    }

    override fun orientation(mode: String) {
        val w = window ?: return
        w.attributes = w.attributes.apply { screenOrientation = StageActivity.orientationOf(mode) }
    }

    override fun openScreen(open: (Context) -> Unit) {
        open(this)
        wakeUp()
    }

    override fun openSetting(id: String) = openScreen { MainActivity.openSetting(it, id) }
}
