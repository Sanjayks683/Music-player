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
        prefs.edit()
            .remove(K_ACCESS).remove(K_REFRESH).remove(K_EXPIRES)
            .remove(K_DISPLAY_NAME).remove(K_VERIFIER).remove(K_STATE)
            .apply()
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
                val recentJson = runCatching { apiGet("/v1/me/player/recently-played?limit=50") }.getOrNull()
                val topTracksJson = runCatching { apiGet("/v1/me/top/tracks?limit=30&time_range=short_term") }.getOrNull()
                val topArtistsJson = runCatching { apiGet("/v1/me/top/artists?limit=16&time_range=short_term") }.getOrNull()
                val savedJson = runCatching { apiGet("/v1/me/tracks?limit=50") }.getOrNull()
                val playlistsJson = runCatching { apiGet("/v1/me/playlists?limit=50") }.getOrNull()
                val albumsJson = runCatching { apiGet("/v1/me/albums?limit=40") }.getOrNull()
                val followingJson = runCatching { apiGet("/v1/me/following?type=artist&limit=40") }.getOrNull()

                if (recentJson == null && topTracksJson == null && savedJson == null && playlistsJson == null && albumsJson == null) {
                    val msg = if (!connected) "Spotify session expired. Sign in again." else "Couldn't load your Spotify library right now."
                    mainHandler.post { onResult(mapOf("ok" to false, "error" to msg)) }
                    return@execute
                }

                val savedAlbumsArr = JSONArray()
                albumsJson?.optJSONArray("items")?.let { arr ->
                    for (i in 0 until arr.length()) arr.optJSONObject(i)?.optJSONObject("album")?.let(savedAlbumsArr::put)
                }

                val payload = linkedMapOf<String, Any?>(
                    "ok" to true,
                    "recent" to parseRecent(recentJson),
                    "topTracks" to parseTracks(topTracksJson?.optJSONArray("items"), wrapped = false),
                    "topArtists" to parseArtists(topArtistsJson?.optJSONArray("items")),
                    "savedTracks" to parseTracks(savedJson?.optJSONArray("items"), wrapped = true),
                    "savedAlbums" to parseAlbums(savedAlbumsArr),
                    "followedArtists" to parseArtists(followingJson?.optJSONObject("artists")?.optJSONArray("items")),
                    "playlists" to parsePlaylists(playlistsJson?.optJSONArray("items")),
                    "fetchedAt" to System.currentTimeMillis(),
                )
                mainHandler.post { onResult(payload) }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify home fetch failed", e)
                mainHandler.post { onResult(mapOf("ok" to false, "error" to (e.message ?: "Spotify request failed"))) }
            }
        }
    }

    /** Searches Spotify Web API across tracks, artists, albums, and playlists (limit=10 for Feb 2026 dev-mode compatibility). */
    fun search(query: String, onResult: (Map<String, Any?>) -> Unit) {
        val q = query.trim()
        if (!connected || q.isEmpty()) {
            onResult(mapOf("ok" to false, "query" to q, "error" to "not_connected"))
            return
        }
        exec.execute {
            try {
                val enc = URLEncoder.encode(q, "UTF-8")
                val json = apiGet("/v1/search?q=$enc&type=track,artist,album,playlist&limit=10")
                val payload = linkedMapOf<String, Any?>(
                    "ok" to true,
                    "query" to q,
                    "tracks" to parseTracks(json?.optJSONObject("tracks")?.optJSONArray("items"), wrapped = false),
                    "artists" to parseArtists(json?.optJSONObject("artists")?.optJSONArray("items")),
                    "albums" to parseAlbums(json?.optJSONObject("albums")?.optJSONArray("items")),
                    "playlists" to parsePlaylists(json?.optJSONObject("playlists")?.optJSONArray("items")),
                )
                mainHandler.post { onResult(payload) }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify search failed", e)
                mainHandler.post { onResult(mapOf("ok" to false, "query" to q, "error" to (e.message ?: "Search failed"))) }
            }
        }
    }

    /** Loads shuffle, repeat, active device, volume, and Liked status for the currently playing Spotify track. */
    fun fetchPlaybackState(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) return
        exec.execute {
            try {
                val pb = apiGet("/v1/me/player") ?: return@execute
                val item = pb.optJSONObject("item")
                val trackId = item?.optString("id").orEmpty()
                val device = pb.optJSONObject("device")
                var liked = false
                if (trackId.isNotBlank()) {
                    val savedArr = runCatching { apiGetArray("/v1/me/tracks/contains?ids=$trackId") }.getOrNull()
                    liked = savedArr?.optBoolean(0, false) ?: false
                }
                val out = linkedMapOf<String, Any?>(
                    "shuffle" to pb.optBoolean("shuffle_state", false),
                    "repeat" to pb.optString("repeat_state", "off").ifBlank { "off" },
                    "liked" to liked,
                    "trackId" to trackId,
                    "deviceId" to device?.optString("id").orEmpty(),
                    "deviceName" to device?.optString("name").orEmpty(),
                    "volume" to (device?.optInt("volume_percent", -1) ?: -1),
                )
                mainHandler.post { onResult(out) }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify playback state failed", e)
            }
        }
    }

    fun setShuffle(state: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected) return
        exec.execute {
            val code = apiRequest("PUT", "/v1/me/player/shuffle?state=$state", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun setRepeat(mode: String, onDone: (Boolean) -> Unit) {
        val safe = if (mode == "track" || mode == "context") mode else "off"
        if (!connected) return
        exec.execute {
            val code = apiRequest("PUT", "/v1/me/player/repeat?state=$safe", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun setVolume(percent: Int, onDone: (Boolean) -> Unit) {
        if (!connected) return
        val p = percent.coerceIn(0, 100)
        exec.execute {
            val code = apiRequest("PUT", "/v1/me/player/volume?volume_percent=$p", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun fetchDevices(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "devices" to emptyList<Any>()))
            return
        }
        exec.execute {
            val json = runCatching { apiGet("/v1/me/player/devices") }.getOrNull()
            val items = json?.optJSONArray("devices")
            val out = ArrayList<Map<String, Any?>>()
            if (items != null) {
                for (i in 0 until items.length()) {
                    val d = items.optJSONObject(i) ?: continue
                    val id = d.optString("id")
                    if (id.isBlank()) continue
                    out += linkedMapOf(
                        "id" to id,
                        "name" to d.optString("name"),
                        "type" to d.optString("type"),
                        "active" to d.optBoolean("is_active", false),
                        "volume" to d.optInt("volume_percent", -1),
                    )
                }
            }
            mainHandler.post { onResult(mapOf("ok" to (json != null), "devices" to out)) }
        }
    }

    fun transferPlayback(deviceId: String, play: Boolean = true, onDone: (Boolean) -> Unit) {
        if (!connected || deviceId.isBlank()) return
        exec.execute {
            val body = JSONObject().put("device_ids", JSONArray().put(deviceId)).put("play", play).toString()
            val code = apiRequest("PUT", "/v1/me/player", body)
            if (code in 200..299) mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 600L)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun fetchQueue(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "error" to "not_connected", "queue" to emptyList<Any>()))
            return
        }
        exec.execute {
            val json = runCatching { apiGet("/v1/me/player/queue") }.getOrNull()
            if (json == null) {
                mainHandler.post { onResult(mapOf("ok" to false, "error" to "No active Spotify queue right now.", "queue" to emptyList<Any>())) }
                return@execute
            }
            val cur = json.optJSONObject("currently_playing")?.takeIf { it.optString("uri").isNotBlank() }?.let { trackMap(it, "") }
            val q = parseTracks(json.optJSONArray("queue"), wrapped = false)
            mainHandler.post { onResult(linkedMapOf("ok" to true, "current" to cur, "queue" to q)) }
        }
    }

    fun addToQueue(uri: String, onDone: (Boolean) -> Unit) {
        if (!connected || !uri.startsWith("spotify:track:")) {
            onDone(false)
            return
        }
        exec.execute {
            val enc = URLEncoder.encode(uri, "UTF-8")
            val code = apiRequest("POST", "/v1/me/player/queue?uri=$enc", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun setTrackLiked(trackId: String, like: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || trackId.isBlank()) {
            onDone(false)
            return
        }
        exec.execute {
            val enc = URLEncoder.encode(trackId, "UTF-8")
            val code = apiRequest(if (like) "PUT" else "DELETE", "/v1/me/tracks?ids=$enc", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Creates a new playlist under the signed-in Spotify account. */
    fun createPlaylist(name: String, description: String = "", isPublic: Boolean = false, onResult: (Boolean, Map<String, Any?>?) -> Unit) {
        val clean = name.trim()
        if (!connected || clean.isEmpty()) { onResult(false, null); return }
        exec.execute {
            val me = runCatching { apiGet("/v1/me") }.getOrNull()
            val uid = me?.optString("id").orEmpty()
            val body = JSONObject().put("name", clean).put("description", description.trim()).put("public", isPublic).toString()
            val path = if (uid.isNotBlank()) "/v1/users/$uid/playlists" else "/v1/me/playlists"
            val created = runCatching {
                val code = apiRequest("POST", path, body)
                code in 200..299
            }.getOrDefault(false)
            mainHandler.post { onResult(created, null) }
        }
    }

    /** Appends a track URI to a playlist (supports Feb 2026 `/items` and legacy `/tracks`). */
    fun addToPlaylist(playlistId: String, trackUri: String, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank() || !trackUri.startsWith("spotify:track:")) { onDone(false); return }
        exec.execute {
            val body = JSONObject().put("uris", JSONArray().put(trackUri)).toString()
            val code1 = runCatching { apiRequest("POST", "/v1/playlists/$playlistId/items", body) }.getOrDefault(0)
            val code = if (code1 in 200..299) code1 else runCatching { apiRequest("POST", "/v1/playlists/$playlistId/tracks", body) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Removes a track URI from a playlist (supports Feb 2026 `/items` and legacy `/tracks`). */
    fun removeFromPlaylist(playlistId: String, trackUri: String, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank() || !trackUri.startsWith("spotify:track:")) { onDone(false); return }
        exec.execute {
            val body = JSONObject().put("tracks", JSONArray().put(JSONObject().put("uri", trackUri))).toString()
            val code1 = runCatching { apiRequest("DELETE", "/v1/playlists/$playlistId/items", body) }.getOrDefault(0)
            val code = if (code1 in 200..299) code1 else runCatching { apiRequest("DELETE", "/v1/playlists/$playlistId/tracks", body) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Saves or removes an album in Your Library. */
    fun setAlbumSaved(albumId: String, save: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || albumId.isBlank()) { onDone(false); return }
        exec.execute {
            val enc = URLEncoder.encode(albumId, "UTF-8")
            val code = runCatching { apiRequest(if (save) "PUT" else "DELETE", "/v1/me/albums?ids=$enc", null) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Follows or unfollows an artist. */
    fun setArtistFollowed(artistId: String, follow: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || artistId.isBlank()) { onDone(false); return }
        exec.execute {
            val enc = URLEncoder.encode(artistId, "UTF-8")
            val code = runCatching { apiRequest(if (follow) "PUT" else "DELETE", "/v1/me/following?type=artist&ids=$enc", null) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Opens a playlist, album, or artist track list inside Afterglow (handles Feb 2026 `/items` and legacy `/tracks`, paginated up to 500 tracks). */
    fun fetchCollection(
        kind: String,
        uri: String,
        name: String,
        subtitle: String,
        art: String,
        onResult: (Map<String, Any?>) -> Unit,
    ) {
        if (!connected || !uri.startsWith("spotify:")) {
            onResult(mapOf("ok" to false, "kind" to kind, "uri" to uri, "name" to name, "subtitle" to subtitle, "art" to art, "total" to 0, "tracks" to emptyList<Any>(), "error" to "not_connected"))
            return
        }
        val id = uri.substringAfterLast(':')
        exec.execute {
            try {
                val tracks: List<Map<String, Any?>> = when (kind) {
                    "playlist" -> {
                        val all = mutableListOf<Map<String, Any?>>()
                        var offset = 0
                        for (page in 0 until 10) {
                            val pj = runCatching { apiGet("/v1/playlists/$id/items?limit=50&offset=$offset") }.getOrNull()
                                ?: runCatching { apiGet("/v1/playlists/$id/tracks?limit=50&offset=$offset") }.getOrNull()
                                ?: break
                            val batch = parsePlaylistTracks(pj.optJSONArray("items"))
                            if (batch.isEmpty()) break
                            all += batch
                            if (pj.isNull("next") || batch.size < 50) break
                            offset += 50
                        }
                        all
                    }
                    "album" -> {
                        val j = runCatching { apiGet("/v1/albums/$id/tracks?limit=50") }.getOrNull()
                        parseAlbumTracks(j?.optJSONArray("items"), name, art)
                    }
                    else -> {
                        val j = runCatching { apiGet("/v1/artists/$id/top-tracks") }.getOrNull()
                        val fromTop = parseTracks(j?.optJSONArray("tracks"), wrapped = false)
                        if (fromTop.isNotEmpty()) {
                            fromTop
                        } else {
                            // Dev-mode fallback: search tracks by artist name.
                            val enc = URLEncoder.encode(name, "UTF-8")
                            val sj = runCatching { apiGet("/v1/search?q=$enc&type=track&limit=10") }.getOrNull()
                            parseTracks(sj?.optJSONObject("tracks")?.optJSONArray("items"), wrapped = false)
                        }
                    }
                }
                mainHandler.post {
                    onResult(
                        linkedMapOf(
                            "ok" to true,
                            "kind" to kind,
                            "uri" to uri,
                            "name" to name,
                            "subtitle" to subtitle,
                            "art" to art,
                            "total" to tracks.size,
                            "tracks" to tracks,
                        ),
                    )
                }
            } catch (e: Exception) {
                Log.w(TAG, "Spotify collection fetch failed", e)
                mainHandler.post {
                    onResult(
                        linkedMapOf(
                            "ok" to false,
                            "kind" to kind,
                            "uri" to uri,
                            "name" to name,
                            "subtitle" to subtitle,
                            "art" to art,
                            "total" to 0,
                            "tracks" to emptyList<Any>(),
                            "error" to (e.message ?: "Couldn't load tracks."),
                        ),
                    )
                }
            }
        }
    }

    /** Plays a Spotify URI (context_uri + offset, or uris[] queue list + offset) via Web API `/v1/me/player/play`. */
    fun playUri(
        uri: String,
        fallbackQuery: String,
        title: String,
        artist: String,
        album: String,
        contextUri: String = "",
        urisList: List<String> = emptyList(),
        shuffle: Boolean? = null,
        onResult: (Boolean, String) -> Unit,
    ) {
        if (!connected || !uri.startsWith("spotify:")) {
            mainHandler.post {
                val ok = context.app.hub.playSearchInBackground(fallbackQuery, title, artist, album)
                onResult(ok, if (ok) "session" else "fallback")
            }
            return
        }
        exec.execute {
            try {
                if (shuffle != null) apiRequest("PUT", "/v1/me/player/shuffle?state=$shuffle", null)
                val body = JSONObject().apply {
                    when {
                        contextUri.startsWith("spotify:") && uri.startsWith("spotify:track:") -> {
                            put("context_uri", contextUri)
                            put("offset", JSONObject().put("uri", uri))
                        }
                        urisList.size > 1 && uri.startsWith("spotify:track:") && uri in urisList -> {
                            val idx = urisList.indexOf(uri).coerceAtLeast(0)
                            val slice = urisList.subList(idx, minOf(urisList.size, idx + 50))
                            put("uris", JSONArray().apply { slice.forEach { put(it) } })
                        }
                        uri.startsWith("spotify:track:") -> put("uris", JSONArray().put(uri))
                        else -> put("context_uri", uri)
                    }
                }
                val code = apiRequest("PUT", "/v1/me/player/play", body.toString())
                if (code in 200..299) {
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 450L)
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 1_400L)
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

    private fun apiGetRaw(path: String, allowRetry: Boolean = true): String? {
        val token = accessToken(forceRefresh = !allowRetry) ?: return null
        val conn = (URL("https://api.spotify.com$path").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 9_000
            readTimeout = 10_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
        }
        val retry: Boolean
        try {
            val code = conn.responseCode
            if (code == 401) {
                retry = allowRetry && prefs.getString(K_REFRESH, "").orEmpty().isNotBlank()
                if (!retry) {
                    prefs.edit().remove(K_ACCESS).putLong(K_EXPIRES, 0L).apply()
                    emit()
                    return null
                }
            } else {
                if (code == 204) return null
                if (code !in 200..299) {
                    Log.w(TAG, "Spotify GET $path -> HTTP $code")
                    return null
                }
                val text = conn.inputStream.bufferedReader().use { it.readText() }
                return text.takeIf { it.isNotBlank() }
            }
        } finally {
            conn.disconnect()
        }
        return if (retry) apiGetRaw(path, allowRetry = false) else null
    }

    private fun apiGet(path: String): JSONObject? = apiGetRaw(path)?.let { JSONObject(it) }
    private fun apiGetArray(path: String): JSONArray? = apiGetRaw(path)?.let { JSONArray(it) }

    private fun apiRequest(method: String, path: String, jsonBody: String?, allowRetry: Boolean = true): Int {
        val token = accessToken(forceRefresh = !allowRetry) ?: return 401
        val conn = (URL("https://api.spotify.com$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 9_000
            readTimeout = 10_000
            setRequestProperty("Authorization", "Bearer $token")
            if (jsonBody != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            } else {
                setRequestProperty("Content-Length", "0")
            }
        }
        val code: Int
        try {
            if (jsonBody != null) conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            code = conn.responseCode
        } finally {
            conn.disconnect()
        }
        if (code == 401 && allowRetry && prefs.getString(K_REFRESH, "").orEmpty().isNotBlank()) {
            return apiRequest(method, path, jsonBody, allowRetry = false)
        }
        if (code == 401) {
            prefs.edit().remove(K_ACCESS).putLong(K_EXPIRES, 0L).apply()
            emit()
        }
        return code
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

    private fun parsePlaylistTracks(items: JSONArray?): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val row = items.optJSONObject(i) ?: continue
            val t = row.optJSONObject("item") ?: row.optJSONObject("track") ?: continue
            if (t.optString("uri").isBlank()) continue
            out += trackMap(t, row.optString("added_at"))
        }
        return out
    }

    private fun parseAlbumTracks(items: JSONArray?, albumName: String, albumArt: String): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val t = items.optJSONObject(i) ?: continue
            if (t.optString("uri").isBlank()) continue
            out += linkedMapOf(
                "id" to t.optString("id"),
                "title" to t.optString("name"),
                "artist" to artistString(t.optJSONArray("artists")),
                "album" to albumName,
                "duration" to t.optLong("duration_ms", 0L) / 1000.0,
                "art" to albumArt,
                "uri" to t.optString("uri"),
            )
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

    private fun artistString(artists: JSONArray?): String = buildString {
        if (artists != null) {
            for (i in 0 until artists.length()) {
                val name = artists.optJSONObject(i)?.optString("name").orEmpty()
                if (name.isBlank()) continue
                if (isNotEmpty()) append(", ")
                append(name)
            }
        }
    }

    private fun trackMap(t: JSONObject, playedAt: String): Map<String, Any?> {
        val albumObj = t.optJSONObject("album")
        return linkedMapOf(
            "id" to t.optString("id"),
            "title" to t.optString("name"),
            "artist" to artistString(t.optJSONArray("artists")),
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
                "id" to a.optString("id"),
                "name" to a.optString("name"),
                "art" to pickImage(a.optJSONArray("images")),
                "uri" to uri,
            )
        }
        return out
    }

    private fun parseAlbums(items: JSONArray?): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val a = items.optJSONObject(i) ?: continue
            val uri = a.optString("uri")
            if (uri.isBlank()) continue
            out += linkedMapOf(
                "id" to a.optString("id"),
                "name" to a.optString("name"),
                "artist" to artistString(a.optJSONArray("artists")),
                "art" to pickImage(a.optJSONArray("images")),
                "uri" to uri,
                "year" to a.optString("release_date").take(4),
                "total" to a.optInt("total_tracks", 0),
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
                "id" to p.optString("id"),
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
        private const val SCOPES =
            "user-read-recently-played user-top-read user-library-read user-library-modify " +
                "playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private " +
                "user-follow-read user-follow-modify user-modify-playback-state user-read-playback-state"
    }
}
