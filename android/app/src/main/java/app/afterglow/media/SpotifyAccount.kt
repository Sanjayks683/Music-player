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
    // Separate pools so heavy Home/Library/Collection fetches never stall instant play/like/shuffle/search calls.
    private val apiPool = Executors.newFixedThreadPool(4) { r -> Thread(r, "afterglow-sp-api").apply { isDaemon = true } }
    private val controlPool = Executors.newFixedThreadPool(2) { r -> Thread(r, "afterglow-sp-ctl").apply { isDaemon = true } }
    private val tokenLock = Any()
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
        "userId" to prefs.getString(K_USER_ID, "").orEmpty(),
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
        execCall@run {
            val cid = prefs.getString(K_CLIENT_ID, "").orEmpty()
            controlPool.execute {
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
                    val uid = me?.optString("id").orEmpty()
                    val name = me?.optString("display_name")?.takeIf { it.isNotBlank() } ?: uid
                    prefs.edit().putString(K_DISPLAY_NAME, name).putString(K_USER_ID, uid).apply()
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
    }

    fun disconnect() {
        pendingVerifier = ""
        pendingState = ""
        prefs.edit()
            .remove(K_ACCESS).remove(K_REFRESH).remove(K_EXPIRES)
            .remove(K_DISPLAY_NAME).remove(K_USER_ID).remove(K_VERIFIER).remove(K_STATE)
            .apply()
        lastError = ""
        busy = false
        emit()
    }

    private fun safeRange(raw: String): String =
        if (raw == "medium_term" || raw == "long_term") raw else "short_term"

    /** Fetches Spotify Home & Library in parallel across 4 threads so loading is ~4–5× faster. */
    fun fetchHome(timeRange: String = "short_term", onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "error" to "not_connected"))
            return
        }
        val range = safeRange(timeRange)
        controlPool.execute {
            try {
                // Ensure token is warm before fanning out across apiPool.
                accessToken()
                val fRecent = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/player/recently-played?limit=50") }.getOrNull() }
                val fTopTracks = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/top/tracks?limit=30&time_range=$range") }.getOrNull() }
                val fTopArtists = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/top/artists?limit=20&time_range=$range") }.getOrNull() }
                val fSaved = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/tracks?limit=50") }.getOrNull() }
                val fPlaylists = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/playlists?limit=50") }.getOrNull() }
                val fAlbums = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/albums?limit=50") }.getOrNull() }
                val fFollowing = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/following?type=artist&limit=50") }.getOrNull() }
                val fMe = if (prefs.getString(K_USER_ID, "").isNullOrBlank()) {
                    apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me") }.getOrNull() }
                } else null

                val recentJson = fRecent.get()
                val topTracksJson = fTopTracks.get()
                val topArtistsJson = fTopArtists.get()
                val savedJson = fSaved.get()
                val playlistsJson = fPlaylists.get()
                val albumsJson = fAlbums.get()
                val followingJson = fFollowing.get()
                fMe?.get()?.let { me ->
                    val uid = me.optString("id")
                    val dname = me.optString("display_name").ifBlank { uid }
                    if (uid.isNotBlank()) prefs.edit().putString(K_USER_ID, uid).putString(K_DISPLAY_NAME, dname).apply()
                }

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
                    "timeRange" to range,
                    "recent" to parseRecent(recentJson),
                    "topTracks" to parseTracks(topTracksJson?.optJSONArray("items"), wrapped = false),
                    "topArtists" to parseArtists(topArtistsJson?.optJSONArray("items")),
                    "savedTracks" to parseTracks(savedJson?.optJSONArray("items"), wrapped = true),
                    "savedTracksTotal" to (savedJson?.optInt("total", 0) ?: 0),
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

    /** Fast switch for Top Tracks & Top Artists time range (short_term / medium_term / long_term). */
    fun fetchTop(timeRange: String, onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) return
        val range = safeRange(timeRange)
        controlPool.execute {
            val fTracks = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/top/tracks?limit=30&time_range=$range") }.getOrNull() }
            val fArtists = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/me/top/artists?limit=20&time_range=$range") }.getOrNull() }
            val payload = linkedMapOf<String, Any?>(
                "ok" to true,
                "timeRange" to range,
                "topTracks" to parseTracks(fTracks.get()?.optJSONArray("items"), wrapped = false),
                "topArtists" to parseArtists(fArtists.get()?.optJSONArray("items")),
            )
            mainHandler.post { onResult(payload) }
        }
    }

    /** Batch-checks up to 50 track IDs against Liked Songs so every row shows its real heart state. */
    fun checkSavedTracks(ids: List<String>, onResult: (Map<String, Boolean>) -> Unit) {
        val clean = ids.filter { it.isNotBlank() }.distinct().take(50)
        if (!connected || clean.isEmpty()) return
        controlPool.execute {
            val arr = runCatching { apiGetArray("/v1/me/tracks/contains?ids=${URLEncoder.encode(clean.joinToString(","), "UTF-8")}") }.getOrNull()
                ?: return@execute
            val map = linkedMapOf<String, Boolean>()
            for (i in clean.indices) map[clean[i]] = arr.optBoolean(i, false)
            mainHandler.post { onResult(map) }
        }
    }

    /** Searches Spotify Web API across tracks, artists, albums, and playlists on the fast control lane. */
    fun search(query: String, onResult: (Map<String, Any?>) -> Unit) {
        val q = query.trim()
        if (!connected || q.isEmpty()) {
            onResult(mapOf("ok" to false, "query" to q, "error" to "not_connected"))
            return
        }
        controlPool.execute {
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
        controlPool.execute {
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
        controlPool.execute {
            val code = apiRequest("PUT", "/v1/me/player/shuffle?state=$state", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun setRepeat(mode: String, onDone: (Boolean) -> Unit) {
        val safe = if (mode == "track" || mode == "context") mode else "off"
        if (!connected) return
        controlPool.execute {
            val code = apiRequest("PUT", "/v1/me/player/repeat?state=$safe", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun setVolume(percent: Int, onDone: (Boolean) -> Unit) {
        if (!connected) return
        val p = percent.coerceIn(0, 100)
        controlPool.execute {
            val code = apiRequest("PUT", "/v1/me/player/volume?volume_percent=$p", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun fetchDevices(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "devices" to emptyList<Any>()))
            return
        }
        controlPool.execute {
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
        controlPool.execute {
            val body = JSONObject().put("device_ids", JSONArray().put(deviceId)).put("play", play).toString()
            val code = apiRequest("PUT", "/v1/me/player", body)
            if (code in 200..299) mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 550L)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    fun fetchQueue(onResult: (Map<String, Any?>) -> Unit) {
        if (!connected) {
            onResult(mapOf("ok" to false, "error" to "not_connected", "queue" to emptyList<Any>()))
            return
        }
        controlPool.execute {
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
        controlPool.execute {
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
        controlPool.execute {
            val enc = URLEncoder.encode(trackId, "UTF-8")
            val code = apiRequest(if (like) "PUT" else "DELETE", "/v1/me/tracks?ids=$enc", null)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Creates a new playlist under the signed-in Spotify account and returns its metadata. */
    fun createPlaylist(name: String, description: String = "", isPublic: Boolean = false, onResult: (Boolean, Map<String, Any?>?) -> Unit) {
        val clean = name.trim()
        if (!connected || clean.isEmpty()) { onResult(false, null); return }
        controlPool.execute {
            val uid = prefs.getString(K_USER_ID, "").orEmpty().ifBlank {
                runCatching { apiGet("/v1/me")?.optString("id").orEmpty() }.getOrDefault("")
            }
            val body = JSONObject().put("name", clean).put("description", description.trim()).put("public", isPublic).toString()
            val path = if (uid.isNotBlank()) "/v1/users/$uid/playlists" else "/v1/me/playlists"
            val created = runCatching { apiRequestJson("POST", path, body) }.getOrNull()
            val plMap = created?.takeIf { it.optString("uri").isNotBlank() }?.let {
                parsePlaylists(JSONArray().put(it)).firstOrNull()
            }
            mainHandler.post { onResult(created != null, plMap) }
        }
    }

    /** Updates playlist name, description, or visibility. */
    fun updatePlaylist(playlistId: String, name: String, description: String, isPublic: Boolean?, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank() || name.trim().isEmpty()) { onDone(false); return }
        controlPool.execute {
            val body = JSONObject().put("name", name.trim()).put("description", description.trim()).apply {
                if (isPublic != null) put("public", isPublic)
            }.toString()
            val code = runCatching { apiRequest("PUT", "/v1/playlists/$playlistId", body) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Follows or unfollows any playlist in Your Library. */
    fun setPlaylistFollowed(playlistId: String, follow: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank()) { onDone(false); return }
        controlPool.execute {
            val code = runCatching { apiRequest(if (follow) "PUT" else "DELETE", "/v1/playlists/$playlistId/followers", null) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Appends a track URI to a playlist (supports Feb 2026 `/items` and legacy `/tracks`). */
    fun addToPlaylist(playlistId: String, trackUri: String, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank() || !trackUri.startsWith("spotify:track:")) { onDone(false); return }
        controlPool.execute {
            val body = JSONObject().put("uris", JSONArray().put(trackUri)).toString()
            val code1 = runCatching { apiRequest("POST", "/v1/playlists/$playlistId/items", body) }.getOrDefault(0)
            val code = if (code1 in 200..299) code1 else runCatching { apiRequest("POST", "/v1/playlists/$playlistId/tracks", body) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Removes a track URI from a playlist (supports Feb 2026 `/items` and legacy `/tracks`). */
    fun removeFromPlaylist(playlistId: String, trackUri: String, onDone: (Boolean) -> Unit) {
        if (!connected || playlistId.isBlank() || !trackUri.startsWith("spotify:track:")) { onDone(false); return }
        controlPool.execute {
            val body = JSONObject().put("tracks", JSONArray().put(JSONObject().put("uri", trackUri))).toString()
            val code1 = runCatching { apiRequest("DELETE", "/v1/playlists/$playlistId/items", body) }.getOrDefault(0)
            val code = if (code1 in 200..299) code1 else runCatching { apiRequest("DELETE", "/v1/playlists/$playlistId/tracks", body) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Saves or removes an album in Your Library. */
    fun setAlbumSaved(albumId: String, save: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || albumId.isBlank()) { onDone(false); return }
        controlPool.execute {
            val enc = URLEncoder.encode(albumId, "UTF-8")
            val code = runCatching { apiRequest(if (save) "PUT" else "DELETE", "/v1/me/albums?ids=$enc", null) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /** Follows or unfollows an artist. */
    fun setArtistFollowed(artistId: String, follow: Boolean, onDone: (Boolean) -> Unit) {
        if (!connected || artistId.isBlank()) { onDone(false); return }
        controlPool.execute {
            val enc = URLEncoder.encode(artistId, "UTF-8")
            val code = runCatching { apiRequest(if (follow) "PUT" else "DELETE", "/v1/me/following?type=artist&ids=$enc", null) }.getOrDefault(0)
            mainHandler.post { onDone(code in 200..299) }
        }
    }

    /**
     * Opens a playlist, album, artist (with albums & genres), or Liked Songs collection inside Afterglow.
     * Paginates playlists & Liked Songs up to 500 tracks.
     */
    fun fetchCollection(
        kind: String,
        uri: String,
        name: String,
        subtitle: String,
        art: String,
        onResult: (Map<String, Any?>) -> Unit,
    ) {
        if (!connected || (kind != "liked" && !uri.startsWith("spotify:"))) {
            onResult(mapOf("ok" to false, "kind" to kind, "uri" to uri, "name" to name, "subtitle" to subtitle, "art" to art, "total" to 0, "tracks" to emptyList<Any>(), "error" to "not_connected"))
            return
        }
        val id = uri.substringAfterLast(':')
        apiPool.execute {
            try {
                var albums: List<Map<String, Any?>> = emptyList()
                var followers = -1
                var genres: List<String> = emptyList()
                var description = ""
                var ownerId = ""
                var isPublic: Boolean? = null

                val tracks: List<Map<String, Any?>> = when (kind) {
                    "liked" -> {
                        val all = mutableListOf<Map<String, Any?>>()
                        var offset = 0
                        for (page in 0 until 10) {
                            val sj = runCatching { apiGet("/v1/me/tracks?limit=50&offset=$offset") }.getOrNull() ?: break
                            val batch = parseTracks(sj.optJSONArray("items"), wrapped = true)
                            if (batch.isEmpty()) break
                            all += batch
                            if (sj.isNull("next") || batch.size < 50) break
                            offset += 50
                        }
                        all
                    }
                    "playlist" -> {
                        val fMeta = apiPool.submit<JSONObject?> {
                            runCatching { apiGet("/v1/playlists/$id?fields=description,public,owner(id,display_name)") }.getOrNull()
                        }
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
                        fMeta.get()?.let { meta ->
                            description = meta.optString("description")
                            if (!meta.isNull("public")) isPublic = meta.optBoolean("public")
                            ownerId = meta.optJSONObject("owner")?.optString("id").orEmpty()
                        }
                        all
                    }
                    "album" -> {
                        val all = mutableListOf<Map<String, Any?>>()
                        var offset = 0
                        for (page in 0 until 4) {
                            val j = runCatching { apiGet("/v1/albums/$id/tracks?limit=50&offset=$offset") }.getOrNull() ?: break
                            val batch = parseAlbumTracks(j.optJSONArray("items"), name, art)
                            if (batch.isEmpty()) break
                            all += batch
                            if (j.isNull("next") || batch.size < 50) break
                            offset += 50
                        }
                        all
                    }
                    else -> {
                        val fInfo = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/artists/$id") }.getOrNull() }
                        val fTop = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/artists/$id/top-tracks") }.getOrNull() }
                        val fAlbums = apiPool.submit<JSONObject?> { runCatching { apiGet("/v1/artists/$id/albums?include_groups=album,single&limit=20") }.getOrNull() }
                        fInfo.get()?.let { info ->
                            followers = info.optJSONObject("followers")?.optInt("total", -1) ?: -1
                            val gArr = info.optJSONArray("genres")
                            if (gArr != null) genres = List(minOf(4, gArr.length())) { gArr.optString(it) }.filter { it.isNotBlank() }
                        }
                        albums = parseAlbums(fAlbums.get()?.optJSONArray("items"))
                        val fromTop = parseTracks(fTop.get()?.optJSONArray("tracks"), wrapped = false)
                        if (fromTop.isNotEmpty()) {
                            fromTop
                        } else {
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
                            "albums" to albums,
                            "followers" to followers,
                            "genres" to genres,
                            "description" to description,
                            "ownerId" to ownerId,
                            "isPublic" to isPublic,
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
        controlPool.execute {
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
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 400L)
                    mainHandler.postDelayed({ context.app.hub.requestRefresh() }, 1_300L)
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
        synchronized(tokenLock) {
            // Re-check inside lock so parallel apiPool threads share a single refresh.
            val fresh = prefs.getString(K_ACCESS, "").orEmpty()
            val freshExp = prefs.getLong(K_EXPIRES, 0L)
            if (!forceRefresh && fresh.isNotBlank() && System.currentTimeMillis() < freshExp - 45_000L) return fresh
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
    }

    private fun drain(conn: HttpURLConnection) {
        runCatching { conn.inputStream?.use { it.readBytes() } }
        runCatching { conn.errorStream?.use { it.readBytes() } }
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
                drain(conn)
                retry = allowRetry && prefs.getString(K_REFRESH, "").orEmpty().isNotBlank()
                if (!retry) {
                    prefs.edit().remove(K_ACCESS).putLong(K_EXPIRES, 0L).apply()
                    emit()
                    return null
                }
            } else {
                if (code == 204) {
                    drain(conn)
                    return null
                }
                if (code !in 200..299) {
                    drain(conn)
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

    private fun apiRequestJson(method: String, path: String, jsonBody: String?, allowRetry: Boolean = true): JSONObject? {
        val token = accessToken(forceRefresh = !allowRetry) ?: return null
        val conn = (URL("https://api.spotify.com$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 9_000
            readTimeout = 10_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
            if (jsonBody != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            } else {
                setRequestProperty("Content-Length", "0")
            }
        }
        val code: Int
        val bodyText: String
        try {
            if (jsonBody != null) conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
            code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            bodyText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        } finally {
            conn.disconnect()
        }
        if (code == 401 && allowRetry && prefs.getString(K_REFRESH, "").orEmpty().isNotBlank()) {
            return apiRequestJson(method, path, jsonBody, allowRetry = false)
        }
        if (code == 401) {
            prefs.edit().remove(K_ACCESS).putLong(K_EXPIRES, 0L).apply()
            emit()
            return null
        }
        return if (code in 200..299) {
            if (bodyText.isNotBlank()) JSONObject(bodyText) else JSONObject()
        } else {
            Log.w(TAG, "Spotify $method $path -> HTTP $code")
            null
        }
    }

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
            // Drain stream so OkHttp/HttpURLConnection keeps TLS/HTTP2 sockets pooled for fast reuse.
            drain(conn)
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
            val artistsArr = t.optJSONArray("artists")
            out += linkedMapOf(
                "id" to t.optString("id"),
                "title" to t.optString("name"),
                "artist" to artistString(artistsArr),
                "artistId" to (artistsArr?.optJSONObject(0)?.optString("id").orEmpty()),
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
        val artistsArr = t.optJSONArray("artists")
        return linkedMapOf(
            "id" to t.optString("id"),
            "title" to t.optString("name"),
            "artist" to artistString(artistsArr),
            "artistId" to (artistsArr?.optJSONObject(0)?.optString("id").orEmpty()),
            "album" to albumObj?.optString("name").orEmpty(),
            "albumId" to albumObj?.optString("id").orEmpty(),
            "duration" to t.optLong("duration_ms", 0L) / 1000.0,
            "art" to pickImage(albumObj?.optJSONArray("images"), 300),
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
                "art" to pickImage(a.optJSONArray("images"), 320),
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
            val artistsArr = a.optJSONArray("artists")
            out += linkedMapOf(
                "id" to a.optString("id"),
                "name" to a.optString("name"),
                "artist" to artistString(artistsArr),
                "artistId" to (artistsArr?.optJSONObject(0)?.optString("id").orEmpty()),
                "art" to pickImage(a.optJSONArray("images"), 300),
                "uri" to uri,
                "year" to a.optString("release_date").take(4),
                "total" to a.optInt("total_tracks", 0),
            )
        }
        return out
    }

    private fun parsePlaylists(items: JSONArray?): List<Map<String, Any?>> {
        if (items == null) return emptyList()
        val myId = prefs.getString(K_USER_ID, "").orEmpty()
        val out = ArrayList<Map<String, Any?>>()
        for (i in 0 until items.length()) {
            val p = items.optJSONObject(i) ?: continue
            val uri = p.optString("uri")
            if (uri.isBlank()) continue
            val ownerObj = p.optJSONObject("owner")
            val ownerId = ownerObj?.optString("id").orEmpty()
            val tracksObj = p.optJSONObject("tracks") ?: p.optJSONObject("items")
            out += linkedMapOf(
                "id" to p.optString("id"),
                "name" to p.optString("name"),
                "owner" to ownerObj?.optString("display_name").orEmpty(),
                "ownerId" to ownerId,
                "owned" to (myId.isNotBlank() && ownerId == myId),
                "collaborative" to p.optBoolean("collaborative", false),
                "description" to p.optString("description"),
                "isPublic" to if (p.isNull("public")) null else p.optBoolean("public"),
                "art" to pickImage(p.optJSONArray("images"), 300),
                "uri" to uri,
                "total" to (tracksObj?.optInt("total", 0) ?: 0),
            )
        }
        return out
    }

    /** Picks the smallest cover art >= targetPx (e.g. 300px) so WebView decodes ~4× fewer pixels while scrolling cards/rows. */
    private fun pickImage(images: JSONArray?, targetPx: Int = 300): String {
        if (images == null || images.length() == 0) return ""
        var bestUrl = ""
        var bestW = Int.MAX_VALUE
        var fallbackUrl = ""
        var fallbackW = 0
        for (i in 0 until images.length()) {
            val obj = images.optJSONObject(i) ?: continue
            val url = obj.optString("url")
            if (url.isBlank()) continue
            val w = obj.optInt("width", 0)
            if (w >= targetPx && w < bestW) {
                bestW = w
                bestUrl = url
            }
            if (w >= fallbackW) {
                fallbackW = w
                fallbackUrl = url
            }
        }
        return bestUrl.ifBlank { fallbackUrl }.ifBlank { images.optJSONObject(0)?.optString("url").orEmpty() }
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
        private const val K_USER_ID = "user_id"
        private const val K_VERIFIER = "pkce_verifier"
        private const val K_STATE = "pkce_state"
        private const val SCOPES =
            "user-read-recently-played user-top-read user-library-read user-library-modify " +
                "playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private " +
                "user-follow-read user-follow-modify user-modify-playback-state user-read-playback-state"
    }
}
