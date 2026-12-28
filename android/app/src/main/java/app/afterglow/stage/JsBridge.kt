package app.afterglow.stage

import android.util.Log
import android.webkit.JavascriptInterface
import app.afterglow.TAG
import app.afterglow.mainHandler
import org.json.JSONException
import org.json.JSONObject

/** `window.AfterglowNative`. The web view calls this on a thread of its own; see docs/BRIDGE.md. */
class JsBridge(private val host: StageHost) {
    @JavascriptInterface
    fun send(name: String?, json: String?) {
        if (name == null || !host.trusted) return
        val data = try {
            JSONObject(json?.takeIf { it.isNotBlank() } ?: "{}")
        } catch (e: JSONException) {
            Log.w(TAG, "Bad data for $name", e)
            return
        }
        mainHandler.post { host.onMessage(name, data) }
    }

    @JavascriptInterface
    fun get(name: String?): String = if (name == null || !host.trusted) "null" else host.answer(name)
}
