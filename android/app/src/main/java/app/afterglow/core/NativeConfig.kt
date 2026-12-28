package app.afterglow.core

import org.json.JSONArray
import org.json.JSONObject

/** Settings the native side must know without asking the web layer. Mirrors NativeConfig in docs/BRIDGE.md. */
data class NativeConfig(
    val autoAod: Boolean = true,
    val aodOnlyCharging: Boolean = false,
    val wakeOnPlay: Boolean = false,
    val stopAfterPauseMin: Double = 5.0,
    val beat: Boolean = true,
    /** Package names to listen to. `null` means every app. */
    val allowApps: List<String>? = null,
) {
    /** 0 minutes means never, which is a day here. */
    val pauseLimitMs: Long
        get() = if (stopAfterPauseMin == 0.0) DAY_MS else (stopAfterPauseMin * 60_000).toLong().coerceIn(5_000, DAY_MS)

    fun toMap(): Map<String, Any?> = linkedMapOf(
        "autoAod" to autoAod,
        "aodOnlyCharging" to aodOnlyCharging,
        "wakeOnPlay" to wakeOnPlay,
        "stopAfterPauseMin" to stopAfterPauseMin,
        "beat" to beat,
        "allowApps" to allowApps,
    )

    /** Missing or malformed fields keep their current value. */
    fun merge(o: JSONObject): NativeConfig = NativeConfig(
        autoAod = o.optBoolean("autoAod", autoAod),
        aodOnlyCharging = o.optBoolean("aodOnlyCharging", aodOnlyCharging),
        wakeOnPlay = o.optBoolean("wakeOnPlay", wakeOnPlay),
        stopAfterPauseMin = o.optDouble("stopAfterPauseMin", stopAfterPauseMin).takeIf { it.isFinite() && it >= 0 } ?: stopAfterPauseMin,
        beat = o.optBoolean("beat", beat),
        allowApps = when {
            !o.has("allowApps") -> allowApps
            o.isNull("allowApps") -> null
            else -> o.optJSONArray("allowApps")?.strings() ?: allowApps
        },
    )

    private fun JSONArray.strings() = (0 until length()).mapNotNull { i -> optString(i).takeIf { it.isNotBlank() } }

    private companion object {
        const val DAY_MS = 24 * 3_600_000L
    }
}
