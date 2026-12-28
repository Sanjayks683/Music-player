package app.afterglow

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import app.afterglow.media.MediaListenerService

/** What the user has allowed, and the way to the screens where they can allow more. */
object Permissions {
    fun libraryPermission(): String =
        if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE

    /** The runtime permission behind an `openSetting` id, if it is one that a system dialog can grant. */
    fun runtimePermission(id: String): String? = when (id) {
        "audio" -> Manifest.permission.RECORD_AUDIO
        "library" -> libraryPermission()
        "notifications" -> if (Build.VERSION.SDK_INT >= 33) Manifest.permission.POST_NOTIFICATIONS else null
        else -> null
    }

    fun has(context: Context, permission: String) =
        context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    fun listener(context: Context) =
        context.getSystemService(NotificationManager::class.java)
            .isNotificationListenerAccessGranted(MediaListenerService.component(context))

    fun overlay(context: Context) = Settings.canDrawOverlays(context)

    /** For the `perms` message. Safe on any thread. */
    fun snapshot(context: Context): Map<String, Boolean> = linkedMapOf(
        "listener" to listener(context),
        "overlay" to overlay(context),
        "audio" to has(context, Manifest.permission.RECORD_AUDIO),
        "library" to has(context, libraryPermission()),
        "notifications" to NotificationManagerCompat.from(context).areNotificationsEnabled(),
        "battery" to context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName),
    )

    /** System screens for an `openSetting` id, best one first. */
    @SuppressLint("BatteryLife", "InlinedApi")
    private fun screens(context: Context, id: String): List<Intent> {
        val self = Uri.fromParts("package", context.packageName, null)
        val appInfo = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)
        val forNotifications = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        return when (id) {
            "listener" -> listOf(
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
                    Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                    MediaListenerService.component(context).flattenToString(),
                ),
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS),
            )
            "overlay" -> listOf(
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, self),
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
            )
            "dream" -> listOf(Intent(Settings.ACTION_DREAM_SETTINGS), Intent(Settings.ACTION_DISPLAY_SETTINGS))
            "battery" -> {
                val list = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                val granted = context.getSystemService(PowerManager::class.java)
                    .isIgnoringBatteryOptimizations(context.packageName)
                if (granted) listOf(list) else listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, self), list)
            }
            "notifications" -> listOf(forNotifications, appInfo)
            "fullscreen" -> listOf(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, self), forNotifications)
            "appinfo", "audio", "library" -> listOf(appInfo)
            else -> emptyList()
        }
    }

    /** Opens the system screen for [id]. Returns false if there is none. */
    fun open(context: Context, id: String): Boolean {
        for (intent in screens(context, id)) {
            try {
                context.startActivity(intent)
                return true
            } catch (e: ActivityNotFoundException) {
                Log.i(TAG, "No screen for ${intent.action}", e)
            } catch (e: SecurityException) {
                Log.i(TAG, "Not allowed to open ${intent.action}", e)
            }
        }
        return false
    }

}
