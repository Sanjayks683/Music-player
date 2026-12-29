package app.afterglow.ui

import android.annotation.SuppressLint
import android.app.ActivityOptions
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import android.view.Display
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.afterglow.Permissions
import app.afterglow.R
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.core.AodMachine
import app.afterglow.core.AodMachine.Action
import app.afterglow.core.AodMachine.Event
import app.afterglow.mainHandler

/** Feeds [AodMachine] with what happens on the tablet and carries out what it decides. Main thread only. */
class AodController(private val context: Context) {
    private val power = context.getSystemService(PowerManager::class.java)
    private val notifications = context.getSystemService(NotificationManager::class.java)
    private val machine = AodMachine(
        context.app.config.value, screenOn = power.isInteractive, playing = context.app.hub.playing, plugged = context.app.power.battery.plugged,
    )
    /** Keeps the processor up between the screen going dark and the activity taking over. */
    private val bridge = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "afterglow:launch").apply { setReferenceCounted(false) }
    private var lock: LockActivity? = null

    private val pauseTimer = Runnable { event(Event.PauseTimeout) }
    private val launchTimer = Runnable {
        // The broadcast may be late; ask directly.
        if (power.isInteractive && !machine.screenOn) event(Event.ScreenOn)
        event(Event.LaunchTimeout)
    }
    private var wentDarkAt = 0L
    private val wentDark = Runnable {
        // A video app pauses because the screen went off. By now that has been noticed; a music player plays on.
        if (!context.app.hub.playing) event(Event.Playing(false))
        event(Event.ScreenOff, wentDarkAt)
    }
    /** Between songs some players stop for a second or two. That is not the end of the music. */
    private val stopped = Runnable { event(Event.Playing(false)) }

    init {
        val screen = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                when (intent.action) {
                    Intent.ACTION_SCREEN_OFF -> screenOff()
                    Intent.ACTION_SCREEN_ON -> {
                        mainHandler.removeCallbacks(wentDark)
                        event(Event.ScreenOn)
                    }
                    // Samsung's book and view covers announce themselves. Undocumented, so only a bonus: without it a
                    // closing cover looks like the power button.
                    COVER -> event(Event.Covered(!intent.getBooleanExtra("coverOpen", true)))
                }
            }
        }
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(COVER)
        }
        ContextCompat.registerReceiver(context, screen, filter, ContextCompat.RECEIVER_NOT_EXPORTED)

        context.app.config.onChange { machine.config = it }
        context.app.power.onChange { event(Event.Plugged(it.plugged)) }
        context.app.hub.onChange { m ->
            if (m?.playing == true) {
                mainHandler.removeCallbacks(stopped)
                if (!machine.playing) event(Event.Playing(true))
            } else if (machine.playing && !mainHandler.hasCallbacks(stopped)) {
                mainHandler.postDelayed(stopped, STOPPED_MS)
            }
        }
    }

    /** The activity exists. It may still be waiting for the screen. */
    fun attached(activity: LockActivity) {
        lock = activity
    }

    fun shown(activity: LockActivity) {
        lock = activity
        notifications.cancel(NOTIFICATION)
        event(Event.Shown)
    }

    fun gone(activity: LockActivity) {
        if (lock !== activity) return
        lock = null
        event(Event.Left)
    }

    /** Somebody is using the lock screen: the pause begins to count again. */
    fun touched() {
        if (!mainHandler.hasCallbacks(pauseTimer)) return
        mainHandler.removeCallbacks(pauseTimer)
        mainHandler.postDelayed(pauseTimer, context.app.config.value.pauseLimitMs)
    }

    fun dream(on: Boolean) = event(if (on) Event.DreamOn else Event.DreamOff)

    private fun screenOff() {
        val now = SystemClock.elapsedRealtime()
        if (machine.state == AodMachine.State.IDLE && machine.playing) {
            // It may lead to a launch. Give players a moment to react to the dark first, and the keyguard to lock.
            wentDarkAt = now
            bridge.acquire(SETTLE_MS + 1_000)
            mainHandler.removeCallbacks(wentDark)
            mainHandler.postDelayed(wentDark, SETTLE_MS)
        } else {
            event(Event.ScreenOff, now)
        }
    }

    private fun event(e: Event, now: Long = SystemClock.elapsedRealtime()) {
        val before = machine.state
        val actions = machine.on(e, now)
        if (machine.state != before) Log.i(TAG, "aod: $before -> ${machine.state} on $e $actions")
        for (a in actions) when (a) {
            Action.LAUNCH -> launch()
            Action.FINISH -> {
                val activity = lock
                // Forget it first, so that its goodbye is not taken for the user leaving.
                lock = null
                notifications.cancel(NOTIFICATION)
                activity?.close()
            }
        }
        timer(launchTimer, machine.wantsLaunchTimer, LAUNCH_MS)
        timer(pauseTimer, machine.wantsPauseTimer, context.app.config.value.pauseLimitMs)
        if (!machine.wantsLaunchTimer && bridge.isHeld) bridge.release()
    }

    private fun timer(r: Runnable, wanted: Boolean, ms: Long) {
        if (!wanted) {
            mainHandler.removeCallbacks(r)
        } else if (!mainHandler.hasCallbacks(r)) {
            mainHandler.postDelayed(r, ms)
        }
    }

    private fun launch() {
        bridge.acquire(LAUNCH_MS + 1_000)
        if (Permissions.overlay(context)) {
            try {
                // "Display over other apps" is what allows this from the background.
                val options = ActivityOptions.makeCustomAnimation(context, 0, 0).setLaunchDisplayId(Display.DEFAULT_DISPLAY)
                context.startActivity(LockActivity.intent(context), options.toBundle())
                return
            } catch (e: RuntimeException) {
                Log.w(TAG, "Could not start the lock screen directly", e)
            }
        }
        notifyFullScreen()
    }

    /** Second best: a notification that the system may open by itself while the screen is off, like an alarm. */
    @SuppressLint("MissingPermission")
    private fun notifyFullScreen() {
        val allowed = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
            (Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent())
        if (!allowed) {
            Log.i(TAG, "aod: neither overlay permission nor full-screen notifications")
            return
        }
        notifications.createNotificationChannel(
            NotificationChannel(CHANNEL, context.getString(R.string.channel_lock), NotificationManager.IMPORTANCE_HIGH).apply {
                description = context.getString(R.string.channel_lock_why)
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
            },
        )
        val open = PendingIntent.getActivity(
            context, 0, LockActivity.intent(context), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val media = context.app.hub.media
        notifications.notify(
            NOTIFICATION,
            NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_afterglow)
                .setContentTitle(media?.title ?: context.getString(R.string.app_name))
                .setContentText(media?.artist)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(open)
                .setFullScreenIntent(open, true)
                .setAutoCancel(true)
                .setTimeoutAfter(LAUNCH_MS * 2)
                .build(),
        )
    }

    private companion object {
        const val COVER = "com.samsung.cover.OPEN"
        const val CHANNEL = "lock"
        const val NOTIFICATION = 7
        const val SETTLE_MS = 600L
        const val LAUNCH_MS = 5_000L
        const val STOPPED_MS = 3_000L
    }
}
