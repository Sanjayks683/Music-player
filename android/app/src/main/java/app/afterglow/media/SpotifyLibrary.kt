package app.afterglow.media

import java.net.URLEncoder
import org.json.JSONArray
import org.json.JSONObject

/** Spotify's library endpoints take full URIs, including the item type. */
internal object SpotifyLibrary {
    const val MAX_CHECK = 40

    private fun uri(kind: String, id: String) = URLEncoder.encode("spotify:$kind:$id", "UTF-8")

    fun change(kind: String, id: String) = "/v1/me/library?uris=" + uri(kind, id)

    fun containsTracks(ids: List<String>): String {
        require(ids.size in 1..MAX_CHECK)
        return "/v1/me/library/contains?uris=" + ids.joinToString(",") { uri("track", it) }
    }

    fun removeItem(trackUri: String): String =
        JSONObject().put("items", JSONArray().put(JSONObject().put("uri", trackUri))).toString()
}
