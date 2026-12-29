package app.afterglow.stage

import android.content.Context
import android.view.Window

/** The three places where the web engine is shown. [id] is the `mode` in the page address. */
enum class Mode(val id: String) { APP("app"), LOCK("lock"), DREAM("dream") }

/** What a stage needs from the screen that holds it. */
interface Shell {
    val stageWindow: Window?

    /** Leaves the lock screen or the screensaver. */
    fun leave()

    /** Holds the screen on, or lets it time out. */
    fun holdScreen(on: Boolean)

    /** "auto", "landscape" or "portrait". */
    fun orientation(mode: String)

    /** Runs [open] to show some other screen, after unlocking if that is needed. */
    fun openScreen(open: (Context) -> Unit)

    /** Lets the user pick a list of songs from the tablet's files. Only the app itself can. */
    fun pickFile() = Unit

    /** Leads the user to a permission or system setting. */
    fun openSetting(id: String)
}
