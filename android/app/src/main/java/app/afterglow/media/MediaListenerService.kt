package app.afterglow.media

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import app.afterglow.Permissions
import app.afterglow.TAG
import app.afterglow.app

/**
 * Notification access is what lets an app see other apps' media sessions. The only notifications looked at are media
 * ones, for a cover or title that the session itself leaves out. Being bound here also keeps the process alive for
 * the always-on display.
 */
class MediaListenerService : NotificationListenerService() {
    override fun onListenerConnected() {
        connected = true
        val active = try {
            activeNotifications
        } catch (e: RuntimeException) {
            Log.w(TAG, "Could not read active notifications", e)
            null
        }
        active?.forEach { app.hub.onNotification(it) }
        app.hub.connect(component(this))
    }

    override fun onListenerDisconnected() {
        connected = false
        app.hub.disconnect()
        rebind(this)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null) app.hub.onNotification(sbn)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn != null && sbn.notification.isMedia()) app.hub.onNotificationGone(sbn.packageName)
    }

    override fun onDestroy() {
        if (connected) {
            connected = false
            app.hub.disconnect()
        }
        super.onDestroy()
    }

    companion object {
        /** Main thread only. */
        private var connected = false

        fun component(context: Context) = ComponentName(context, MediaListenerService::class.java)

        /** Asks the system to bind again if access is granted but the service is gone, as after an update. */
        fun rebind(context: Context) {
            if (connected) return
            try {
                if (Permissions.listener(context)) requestRebind(component(context))
            } catch (e: RuntimeException) {
                Log.w(TAG, "Rebind refused", e)
            }
        }
    }
}

fun Notification.isMedia() = extras?.containsKey(Notification.EXTRA_MEDIA_SESSION) == true
