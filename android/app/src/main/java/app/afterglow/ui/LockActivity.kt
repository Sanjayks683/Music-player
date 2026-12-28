package app.afterglow.ui

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import app.afterglow.app
import app.afterglow.mainHandler
import app.afterglow.stage.Mode

/**
 * The lyrics over the lock screen. It never unlocks anything by itself: leaving it leads back to the lock screen.
 * [AodController] decides when it comes and goes.
 */
class LockActivity : StageActivity(Mode.LOCK) {
    private var stopped = true
    /** The user is entering the PIN to open something from here. */
    private var unlocking = false

    /**
     * Something else is in front, such as a call, or the user went home. Then this must not wait underneath and light
     * up later. The delay is there because Android may stop and start an activity once while the screen turns on.
     */
    private val coveredCheck = Runnable {
        if (stopped && !unlocking && getSystemService(PowerManager::class.java).isInteractive) close()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        super.onCreate(savedInstanceState)
        app.aod.attached(this)
    }

    override fun onStart() {
        super.onStart()
        stopped = false
        mainHandler.removeCallbacks(coveredCheck)
        app.aod.shown(this)
    }

    override fun onStop() {
        super.onStop()
        stopped = true
        mainHandler.postDelayed(coveredCheck, COVERED_MS)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(coveredCheck)
        app.aod.gone(this)
        super.onDestroy()
    }

    override fun goBack() = leave()

    override fun leave() {
        if (!isFinishing) host.view.fadeOut(::close)
    }

    /** Goes away at once. */
    fun close() {
        app.aod.gone(this)
        if (isFinishing || isDestroyed) return
        host.hide()
        finishAndRemoveTask()
    }

    override fun openScreen(open: (Context) -> Unit) {
        val keyguard = getSystemService(KeyguardManager::class.java)
        if (!keyguard.isKeyguardLocked) {
            open(this)
            close()
            return
        }
        unlocking = true
        keyguard.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() {
                unlocking = false
                open(this@LockActivity)
                close()
            }

            override fun onDismissCancelled() = stay()
            override fun onDismissError() = stay()

            private fun stay() {
                unlocking = false
                if (stopped) mainHandler.postDelayed(coveredCheck, COVERED_MS)
            }
        })
    }

    override fun openSetting(id: String) = openScreen { MainActivity.openSetting(it, id) }

    companion object {
        private const val COVERED_MS = 2_000L

        fun intent(context: Context): Intent = Intent(context, LockActivity::class.java).addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION or Intent.FLAG_ACTIVITY_NO_USER_ACTION or
                Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS,
        )
    }
}
