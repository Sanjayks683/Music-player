package app.afterglow

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import androidx.core.content.ContextCompat
import java.util.concurrent.CopyOnWriteArrayList

data class Battery(val level: Int, val plugged: Boolean) {
    fun toMap() = mapOf("level" to level, "charging" to plugged)
}

/**
 * Battery level and whether a charger is attached. "Charging" here means plugged in: with One UI's battery protection
 * the tablet sits at 80 % on the charger without charging, and a dock is still a dock then.
 */
class PowerWatch(context: Context) {
    private val listeners = CopyOnWriteArrayList<(Battery) -> Unit>()

    @Volatile
    var battery = Battery(-1, false)
        private set

    init {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = read(intent)
        }
        ContextCompat.registerReceiver(
            context, receiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED,
        )?.let(::read)
    }

    fun onChange(f: (Battery) -> Unit) {
        listeners += f
    }

    fun offChange(f: (Battery) -> Unit) {
        listeners -= f
    }

    private fun read(i: Intent) {
        val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
        val next = Battery(if (level < 0) -1 else level * 100 / scale, i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0)
        if (next == battery) return
        battery = next
        listeners.forEach { it(next) }
    }
}
