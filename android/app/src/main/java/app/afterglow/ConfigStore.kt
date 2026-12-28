package app.afterglow

import android.content.Context
import androidx.core.content.edit
import app.afterglow.core.Json
import app.afterglow.core.NativeConfig
import org.json.JSONException
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

/** Keeps [NativeConfig] on disk. Read from any thread, change on the main thread. */
class ConfigStore(context: Context) {
    private val prefs = context.getSharedPreferences("native", Context.MODE_PRIVATE)
    private val listeners = CopyOnWriteArrayList<(NativeConfig) -> Unit>()

    @Volatile
    var value: NativeConfig = load()
        private set

    fun onChange(f: (NativeConfig) -> Unit) {
        listeners += f
    }

    fun merge(o: JSONObject) {
        val next = value.merge(o)
        if (next == value) return
        value = next
        prefs.edit { putString(KEY, Json.encode(next.toMap())) }
        listeners.forEach { it(next) }
    }

    private fun load(): NativeConfig = try {
        prefs.getString(KEY, null)?.let { NativeConfig().merge(JSONObject(it)) } ?: NativeConfig()
    } catch (_: JSONException) {
        NativeConfig()
    }

    private companion object {
        const val KEY = "config"
    }
}
