package app.afterglow.media

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.util.Log
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.mainHandler
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

/**
 * Official Spotify Web API integration using OAuth 2.0 Authorization Code with PKCE (no client secret, no cookie scraping).
 * Tokens stay inside private SharedPreferences and are never exposed to WebView JavaScript.
 */
class SpotifyAccount(private val context: Context) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val exec = Executors.newSingleThreadExecutor { r -> Thread(r, "afterglow-spotify").apply { isDaemon = true } }
    private val listeners = CopyOnWriteArrayList<(Map<String, Any?>) -> Unit>()
    private val random = SecureRandom()

    @Volatile
    private var busy = false

    @Volatile
    private var lastError = ""

    @Volatile
    private var pendingVerifier = ""

    @Volatile
    private var pendingState = ""

    val connected: Boolean
        get() = prefs.getString(K_REFRESH, "").orEmpty().isNotBlank() ||
            (prefs.getString(K_ACCESS, "").orEmpty().isNotBlank() && System.currentTimeMillis() < prefs.getLong(K_EXPIRES, 0L) - 30_000L)

    fun onChange(f: (Map<String, Any?>) -> Unit) {
        listeners += f
    }

    fun offChange(f: (Map<String, Any?>) -> Unit) {
        listeners -= f
    }

    fun stateMap(): Map<String, Any?> = linkedMapOf(
        "connected" to connected,
        "clientId" to prefs.getString(K_CLIENT_ID, "").orEmpty(),
        "redirectUri" to REDIRECT_URI,
        "displayName" to prefs.getString(K_DISPLAY_NAME, "").orEmpty(),
        "busy" to busy,
        "error" to lastError,
    )

    private fun emit() {
        val snap = stateMap()
        mainHandler.post { listeners.forEach { it(snap) } }
    }

    /** Starts Spotify PKCE sign-in in the system browser. [from] must be a visible Activity context. */
    fun connect(from: Context, clientId: String) {
        val cid = clientId.trim()
        if (cid.isEmpty()) {
            lastError = "Enter your Spotify Developer Client ID first."
            emit()
            return
        }
        val verifierBytes = ByteArray(64).also(random::nextBytes)
        val verifier = b64Url(verifierBytes)
        val challenge = b64Url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))
        val state = b64Url(ByteArray(24).also(random::nextBytes))
        pendingVerifier = verifier
        pendingState = state
        prefs.edit()
            .putString(K_CLIENT_ID, cid)
            .putString(K_VERIFIER, verifier)
            .putString(K_STATE, state)
            .apply()
        lastError = ""
        busy = true
        emit()

        val authUri = Uri.Builder()
            .scheme("https")
            .authority("accounts.spotify.com")
            .path("/authorize")
            .appendQueryParameter("client_id", cid)
            .appendQueryParameter("response_type", "code")
            .appendQueryParameter("redirect_uri", REDIRECT_URI)
            .appendQueryParameter("code_challenge_method", "S256")
            .appendQueryParameter("code_challenge", challenge)
            .appendQueryParameter("state", state)
            .appendQueryParameter("scope", SCOPES)
            .build()

        try {
            from.startActivity(Intent(Intent.ACTION_VIEW, authUri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: RuntimeException) {
            Log.w(TAG, "No browser available for Spotify login", e)
            busy = false
            lastError = "Couldn't open browser for Spotify login."
            emit()
        }
    }

    /** Handles the OAuth redirect (`afterglow-spotify://callback?code=...&state=...`). */
    fun handleCallback(uri: Uri) {
        if (uri.scheme != REDIRECT_SCHEME || uri.host != REDIRECT_HOST) return
        val err = uri.getQueryParameter("error")
        if (!err.isNullOrBlank()) {
            pendingVerifier = ""
            pendingState = ""
            prefs.edit().remove(K_VERIFIER).remove(K_STATE).apply()
            busy = false
            lastError = if (err == "access_denied") "Spotify sign-in was cancelled." else "Spotify login error: $err"
            emit()
            return
        }
        val state = uri.getQueryParameter("state").orEmpty()
        val code = uri.getQueryParameter("code").orEmpty()
        val verifier = pendingVerifier.ifBlank { prefs.getString(K_VERIFIER, "").orEmpty() }
        val expectedState = pendingState.ifBlank { prefs.getString(K_STATE, "").orEmpty() }
        pendingVerifier = ""
        pendingState = ""
        prefs.edit().remove(K_VERIFIER).remove(K_STATE).apply()
        if (code.isBlank() || verifier.isBlank() || (expectedState.isNotBlank() && state != expectedState)) {
            busy = false
            lastError = "Sign-in response expired or didn't match. Please try again."
            emit()
            return
        }
        val cid = prefs.getString(K_CLIENT_ID, "").orEmpty()
        exec.execute {
            try {
                val form = mapOf(
                    "client_id" to cid,
                    "grant_type" to "authorization_code",
                    "code" to code,
                    "redirect_uri" to REDIRECT_URI,
                    "code_verifier" to verifier,
                )
                val token = postForm("https://accounts.spotify.com/api/token", form)
                saveToken(token)
                val me = apiGet("/v1/me")
                val name = me?.optString("display_name")?.takeIf { it.isNotBlank() }
                    ?: me?.optString("id").orEmpty()
                prefs.edit().putString(K_DISPLAY_NAME, name).apply()
                lastError = ""
            } catch (e: Exception) {
                Log.w(TAG, "Spotify token exchange failed", e)
                lastError = e.message?.takeIf { it.isNotBlank() } ?: "Couldn't complete Spotify sign-in."
            } finally {
                busy = false
                emit()
            }
        }
    }

    fun disconnect() {
        pendingVerifier = ""
        pendingState = ""
        prefs.edit().remove(K_ACCESS).remove(K_REFRESH).remove(K_EXPIRES).remove(K_DISPLAY_NAME).remove(K_VERIFIER).remove(K_STATE).apply()
        lastError = ""
        busy = false
        emit()
    }

    /** Fetches exact Spotify Recently Played, Top Tracks, Top Artists, Liked Songs, and user Playlists. */
    fun fetchHome(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "error" to "not_connected"))
            return
        }
        exec.execute {
            try {
                val recentJson = runCatching { apiGet("/v1/me/player/recently-played?limit=30") }.getOrNull()
                val topTracksJson = runCatching { apiGet("/v1/me/top/tracks?limit=20&time_range=short_term") }.getOrNull()
                val topArtistsJson = runCatching { apiGet("/v1/me/top/artists?limit=12&time_range=short_term") }.getOrNull()
                val savedJson = runCatching { apiGet("/v1/me/tracks?limit=20") }.getOrNull()
                val playlistsJson = runCatching { apiGet("/v1/me/playlists?limit=20") }.getOrNull()

                if (recentJson == null && topTracksJson == null && savedJson == null && playlistsJson == null) {
                    val msg = if (!connected) "Spotify session expired. Sign in again." else "Couldn't load your Spotify library right now."
                    mainHandler.post { onResult(mapOf("ok" to false, "error" to msg)) }
                    return@execute
                }

                val recent = parseRecent(recentJson)
                val topTracks = parseTracks(topTracksJson?.optJSONArray("items"), wrapped = false)
                val topArtists = parseArtists(topArtistsJson?.optJSONArray("items"))
                val savedTracks = parseTracks(savedJson?.optJSONArray("items"), wrapped = true)
                val playlists = parsePlaylists(playlistsJson?.optJSONArray("items"))
                val payload = linkedMapOf<String, Any?>(
                    "ok" to true,
                    "recent" to recent,
                    "topTracks" to topTracks,
                    "topArtists" to topArtists,
                    "savedTracks" to savedTracks,
                    "playlists" to playlists,
                    "fetchedAt" to System.currentTimeMillis(),
                )
                mainHandler.post { onResult(payload) }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify home fetch failed", e)
                mainHandler.post { onResult(mapOf("ok" to false, "error" to (e.message ?: "Spotify request failed"))) }
            }
        }
    }

    /** Searches Spotify Web API (capped at limit=10 for compatibility with Feb 2026 dev-mode apps). */
    fun search(query: String, onResult: (Map<String, Any?>) -> Unit) {
        val q = query.trim()
        if (!connected || q.isEmpty()) {
            onResult(mapOf("ok" to false, "query" to q, "error" to "not_connected"))
            return
        }
        exec.execute {
            try {
                val enc = URLEncoder.encode(q, "UTF-8")
                val json = apiGet("/v1/search?q=$enc&type=track,playlist&limit=10")
                val tracks = parseTracks(json?.optJSONObject("tracks")?.optJSONArray("items"), wrapped = false)
                val playlists = parsePlaylists(json?.optJSONObject("playlists")?.optJSONArray("items"))
                val payload = linkedMapOf<String, Any?>(
                    "ok" to true,
                    "query" to q,
                    "tracks" to tracks,
                    "playlists" to playlists,
                )
                mainHandler.post { onResult(payload) }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify search failed", e)
                mainHandler.post { onResult(mapOf("ok" to false, "query" to q, "error" to (e.message ?: "Search failed"))) }
            }
        }
    }

    /** Plays a Spotify URI via Web API `/v1/me/player/play`, falling back to MediaController/Intent if inactive or non-Premium. */
    fun playUri(
        uri: String,
        fallbackQuery: String,
        title: String,
        artist: String,
        album: String,
        fallbackOpen: (Context) -> Unit,
        onResult: (Boolean, String) -> Unit,
    ) {
        if (!connected || !uri.startsWith("spotify:")) {
            mainHandler.post {
                val ok = context.app.hub.playSearchInBackground(fallbackQuery, title, artist, album)
                if (!ok) onResult(false, "fallback") else onResult(true, "session")
            }
            return
        }
        exec.execute {
            try {
                val body = JSONObject().apply {
                    if (uri.startsWith("spotify:track:")) put("uris", JSONArray().put(uri))
                    else put("context_uri", uri)
                }
                val code = apiPut("/v1/me/player/play", body.toString())
                if (code in 200..299) {
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 500L)
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 1_500L)
                    mainHandler.post { onResult(true, "api") }
                } else {
                    Log.i(TAG, "Spotify play returned HTTP $code; falling back")
                    mainHandler.post {
                        val hubOk = uri.startsWith("spotify:track:") &&
                            context.app.hub.playSearchInBackground(fallbackQuery, title, artist, album)
                        onResult(hubOk, if (hubOk) "session" else "fallback_uri")
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify Web API play failed", e)
                mainHandler.post { onResult(false, "fallback_uri") }
            }
        }
    }

    // --- HTTP & Token helpers ---

    private fun saveToken(json: JSONObject) {
        val access = json.optString("access_token")
        if (access.isBlank()) throw IOException(json.optString("error_description").ifBlank { "No access token returned." })
        val refresh = json.optString("refresh_token").ifBlank { prefs.getString(K_REFRESH, "").orEmpty() }
        val expiresIn = json.optLong("expires_in", 3600L)
        prefs.edit()
            .putString(K_ACCESS, access)
            .putString(K_REFRESH, refresh)
            .putLong(K_EXPIRES, System.currentTimeMillis() + expiresIn * 1000L)
            .apply()
    }

    private fun accessToken(forceRefresh: Boolean = false): String? {
        val existing = prefs.getString(K_ACCESS, "").orEmpty()
        val expires = prefs.getLong(K_EXPIRES, 0L)
        if (!forceRefresh && existing.isNotBlank() && System.currentTimeMillis() < expires - 45_000L) return existing
        val refresh = prefs.getString(K_REFRESH, "").orEmpty()
        val cid = prefs.getString(K_CLIENT_ID, "").orEmpty()
        if (refresh.isBlank() || cid.isBlank()) return null
        return try {
            val tok = postForm(
                "https://accounts.spotify.com/api/token",
                mapOf("grant_type" to "refresh_token", "refresh_token" to refresh, "client_id" to cid),
            )
            saveToken(tok)
            tok.optString("access_token").takeIf { it.isNotBlank() }
        } catch (e: Exception) {
            Log.w(TAG, "Spotify token refresh failed", e)
            null
        }
    }

    private fun apiGet(path: String, allowRetry: Boolean = true): JSONObject? {
        val token = accessToken(forceRefresh = !allowRetry) ?: return null
        val conn = (URL("https://api.spotify.com$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 10_000
            readTimeout = 12_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            val code = conn.responseCode
            if (code == 401) {
                conn.disconnect()
                if (allowRetry && prefs.getString(K_REFRESH, "").orEmpty().isNotBlank()) {
                    return apiGet(path, allowRetry = false)
                }
                prefs.edit().remove(K_ACCESS).putLong(K_EXPIRES, 0L).apply()
                emit()
                return null
            }
            if (code !in 200..299) {
                Log.w(TAG, "Spotify GET $path -> HTTP $code")
                return null
            }
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            if (text.isBlank()) null else JSONObject(text)
        } finally {
            conn.disconnect()
        }
    }

    private fun apiPut(path: String, jsonBody: String): Int {
        val token = accessToken() ?: return 401
        val conn = (URL("https://api.spotify.com$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "PUT"
            doOutput = true
            connectTimeout = 10_000
            readTimeout = 10_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json")
        }
        return try {
            conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            conn.responseCode
        } finally {
            conn.disconnect()
        }
    }

    private fun postForm(url: String, params: Map<String, String>): JSONObject {
        val body = params.entries.joinToString("&") { (k, v) ->
            "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
        }
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 10_000
            readTimeout = 12_000
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        }
        return try {
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val obj = if (text.isNotBlank()) JSONObject(text) else JSONObject()
            if (code !in 200..299) {
                val msg = obj.optString("error_description").ifBlank { obj.optString("error").ifBlank { "HTTP $code" } }
                throw IOException(msg)
            }
            obj
        } finally {
            conn.disconnect()
        }
    }

    // --- JSON mappers ---

    private fun parseRecent(json: JSONObject?): List<Map<String, Any?>> {
        val items = json?.optJSONArray("items") ?: return emptyList()
        val seen = HashSet<String>()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val row = items.optJSONObject(i) ?: continue
            val t = row.optJSONObject("track") ?: continue
            val uri = t.optString("uri")
            if (uri.isBlank() || !seen.add(uri)) continue
            out += trackMap(t, row.optString("played_at"))
        }
        return out
    }

    private fun parseTracks(items: JSONArray?, wrapped: Boolean): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val row = items.optJSONObject(i) ?: continue
            val t = if (wrapped) row.optJSONObject("track") else row
            if (t == null || t.optString("uri").isBlank()) continue
            out += trackMap(t, if (wrapped) row.optString("added_at") else "")
        }
        return out
    }

    private fun trackMap(t: JSONObject, playedAt: String): Map<String, Any?> {
        val artists = t.optJSONArray("artists")
        val artist = buildString {
            if (artists != null) {
                for (i in 0 until artists.length()) {
                    val name = artists.optJSONObject(i)?.optString("name").orEmpty()
                    if (name.isBlank()) continue
                    if (isNotEmpty()) append(", ")
                    append(name)
                }
            }
        }
        val albumObj = t.optJSONObject("album")
        return linkedMapOf(
            "title" to t.optString("name"),
            "artist" to artist,
            "album" to albumObj?.optString("name").orEmpty(),
            "duration" to t.optLong("duration_ms", 0L) / 1000.0,
            "art" to pickImage(albumObj?.optJSONArray("images")),
            "uri" to t.optString("uri"),
            "playedAt" to playedAt,
        )
    }

    private fun parseArtists(items: JSONArray?): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val a = items.optJSONObject(i) ?: continue
            val uri = a.optString("uri")
            if (uri.isBlank()) continue
            out += linkedMapOf(
                "name" to a.optString("name"),
                "art" to pickImage(a.optJSONArray("images")),
                "uri" to uri,
            )
        }
        return out
    }

    private fun parsePlaylists(items: JSONArray?): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val p = items.optJSONObject(i) ?: continue
            val uri = p.optString("uri")
            if (uri.isBlank()) continue
            val tracksObj = p.optJSONObject("tracks") ?: p.optJSONObject("items")
            out += linkedMapOf(
                "name" to p.optString("name"),
                "owner" to (p.optJSONObject("owner")?.optString("display_name").orEmpty()),
                "art" to pickImage(p.optJSONArray("images")),
                "uri" to uri,
                "total" to (tracksObj?.optInt("total", 0) ?: 0),
            )
        }
        return out
    }

    private fun pickImage(images: JSONArray?): String {
        if (images == null || images.length() == 0) return ""
        // Prefer medium (~300px) thumbnail if present, else first available.
        if (images.length() >= 2) return images.optJSONObject(1)?.optString("url").orEmpty()
        return images.optJSONObject(0)?.optString("url").orEmpty()
    }

    private fun b64Url(bytes: ByteArray): String =
        Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    companion object {
        const val REDIRECT_SCHEME = "afterglow-spotify"
        const val REDIRECT_HOST = "callback"
        const val REDIRECT_URI = "$REDIRECT_SCHEME://$REDIRECT_HOST"
        private const val PREFS = "spotify_account"
        private const val K_CLIENT_ID = "client_id"
        private const val K_ACCESS = "access_token"
        private const val K_REFRESH = "refresh_token"
        private const val K_EXPIRES = "expires_at"
        private const val K_DISPLAY_NAME = "display_name"
        private const val K_VERIFIER = "pkce_verifier"
        private const val K_STATE = "pkce_state"
        private const val SCOPES = "user-read-recently-played user-top-read user-library-read playlist-read-private playlist-read-collaborative user-modify-playback-state user-read-playback-state"
    }
}
