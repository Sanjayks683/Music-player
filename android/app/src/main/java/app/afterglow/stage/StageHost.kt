package app.afterglow.stage

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.graphics.Insets
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import app.afterglow.Battery
import app.afterglow.BuildConfig
import app.afterglow.Permissions
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.core.Box
import app.afterglow.core.Json
import app.afterglow.core.Notch
import app.afterglow.local.LocalPlayerService
import app.afterglow.mainHandler
import app.afterglow.media.ArtStore
import app.afterglow.media.Media
import app.afterglow.media.UpNext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Owns the web view that draws everything, and speaks the bridge protocol of docs/BRIDGE.md with it. The app, the lock
 * screen and the screensaver each have one. Main thread only, except where noted.
 *
 * Call [show] and [hide] with the screen's visibility and [destroy] at the end.
 */
class StageHost(private val context: Context, private val mode: Mode, private val shell: Shell) {
    private val app = context.app
    private val clipSaver = ClipSaver(context)
    val view = StageFrame(context, swipeLeaves = mode != Mode.APP)
    val screen = StageWindow(shell, view, mode) { app.config.value.pauseLimitMs }

    private var web: WebView? = null
    private var visible = false
    private var destroyed = false
    /** The page has asked for its state and listens from now on. */
    private var ready = false
    private var crashes = 0
    private var crashedAt = 0L

    /** False while anything but our own page is on screen. That should be never; this is the second lock on the door. */
    @Volatile
    var trusted = false
        private set

    @Volatile
    private var notch: Map<String, Any?>? = null

    private val onMedia = { m: Media? ->
        screen.onPlaying(m?.playing == true)
        push("media", m?.toMap())
    }
    private val onBattery = { b: Battery -> push("battery", b.toMap()) }
    private val onLibrary = { json: String -> pushRaw("library", json) }
    private val onTongues = { state: Map<String, Any?> -> push("translator", state) }
    private val onQueue = { q: UpNext -> push("queue", q.toMap()) }
    private val onSpotify = { state: Map<String, Any?> -> push("spotify", state) }

    private val specBusy = AtomicBoolean()
    private val onSpectrum: (String) -> Unit = { hex ->
        // On the beat thread. If the main thread is behind, drop frames instead of queueing them.
        if (specBusy.compareAndSet(false, true)) {
            mainHandler.post {
                specBusy.set(false)
                if (visible && ready) web?.evaluateJavascript("window.__spec&&__spec(\"$hex\")", null)
            }
        }
    }

    init {
        view.onTouch = {
            screen.onTouch()
            if (mode == Mode.LOCK) app.aod.touched()
        }
        view.onSwipeUp = shell::leave
        view.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
            // Only now is it known which display this is, and with it which refresh rates there are.
            override fun onViewAttachedToWindow(v: View) = screen.update()
            override fun onViewDetachedFromWindow(v: View) = Unit
        })
        view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> updateNotch() }
        ViewCompat.setOnApplyWindowInsetsListener(view) { v, insets ->
            // Make room for the on-screen keyboard and for the title bar of a DeX window. Nothing else moves the page.
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val caption = insets.getInsets(WindowInsetsCompat.Type.captionBar())
            v.setPadding(0, caption.top, 0, ime.bottom)
            v.post(::updateNotch)
            WindowInsetsCompat.Builder(insets)
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                .setInsets(WindowInsetsCompat.Type.captionBar(), Insets.NONE)
                .build()
        }
        app.power.onChange(onBattery)
        app.library.onChange(onLibrary)
        app.translator.onChange(onTongues)
        app.spotify.onChange(onSpotify)
        createWeb()
    }

    // Lifecycle

    fun show() {
        if (visible || destroyed) return
        visible = true
        if (web == null) createWeb()
        web?.onResume()
        web?.requestFocus()
        app.hub.onChange(onMedia)
        app.hub.onQueue(onQueue)
        app.hub.watch(true)
        app.beat.attach(onSpectrum)
        screen.show(app.hub.playing)
        push("visible", mapOf("on" to true))
        pushAll()
    }

    fun hide() {
        if (!visible) return
        visible = false
        app.beat.detach(onSpectrum)
        app.hub.watch(false)
        app.hub.offChange(onMedia)
        app.hub.offQueue(onQueue)
        screen.hide()
        push("visible", mapOf("on" to false))
        web?.onPause()
    }

    fun destroy() {
        if (destroyed) return
        hide()
        destroyed = true
        app.power.offChange(onBattery)
        app.library.offChange(onLibrary)
        app.translator.offChange(onTongues)
        app.spotify.offChange(onSpotify)
        clipSaver.close()
        dropWeb()
    }

    /** The window is in front: hide the bars again and send the keyboard to the page. */
    fun onFocus() {
        screen.immersive()
        web?.let { if (!it.hasFocus()) it.requestFocus() }
    }

    /** Permissions may have changed while the user was in the settings. */
    fun pushPermissions() = push("perms", Permissions.snapshot(context))

    private fun pushAll() {
        push("notch", notch)
        pushPermissions()
        push("battery", app.power.battery.toMap())
        push("media", app.hub.media?.toMap())
        push("queue", app.hub.queue.toMap())
        push("spotify", app.spotify.stateMap())
    }

    /** A list another app shared. Only the app itself takes it, once its page is up. */
    fun pushShared() {
        if (mode != Mode.APP || !ready) return
        app.shared.take()?.let { push("shared", mapOf("text" to it.text, "name" to it.name)) }
    }

    // Web view

    private val loader = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
        .addPathHandler("/art/", app.art)
        .build()

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun createWeb() {
        if (destroyed || web != null) return
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val w = try {
            WebView(context)
        } catch (e: RuntimeException) {
            // The system web view is missing for a moment while it is being updated.
            Log.w(TAG, "No web view available", e)
            retryLater()
            return
        }
        web = w
        w.setBackgroundColor(Color.BLACK)
        w.overScrollMode = View.OVER_SCROLL_NEVER
        w.isVerticalScrollBarEnabled = false
        w.isHorizontalScrollBarEnabled = false
        // The page is dark already. (Algorithmic darkening is off unless asked for.)
        w.isForceDarkAllowed = false
        // A long press is a gesture for the page, except in a text field, where it brings up "Paste".
        w.setOnLongClickListener { w.hitTestResult.type != WebView.HitTestResult.EDIT_TEXT_TYPE }
        w.isHapticFeedbackEnabled = false
        w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            textZoom = 100
            useWideViewPort = true
            loadWithOverviewMode = false
            setSupportZoom(false)
            builtInZoomControls = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            setGeolocationEnabled(false)
            safeBrowsingEnabled = false
        }
        w.webViewClient = Client()
        w.webChromeClient = Chrome()
        w.addJavascriptInterface(JsBridge(this), "AfterglowNative")
        view.addView(w, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        screen.content = w
        trusted = true
        w.loadUrl("$PAGE?mode=${mode.id}")
    }

    private fun dropWeb() {
        app.translator.cancel(this)
        ready = false
        trusted = false
        val w = web ?: return
        web = null
        screen.content = null
        view.removeView(w)
        w.removeJavascriptInterface("AfterglowNative")
        w.destroy()
    }

    private val recreate = Runnable {
        if (visible && web == null) {
            createWeb()
            web?.requestFocus()
        }
    }

    /** Waits longer each time if the page keeps crashing. When hidden, [show] will build a new one. */
    private fun retryLater() {
        val now = SystemClock.elapsedRealtime()
        crashes = if (now - crashedAt > 60_000) 1 else crashes + 1
        crashedAt = now
        mainHandler.removeCallbacks(recreate)
        mainHandler.postDelayed(recreate, (250L shl (crashes - 1).coerceAtMost(6)))
    }

    private inner class Client : WebViewClient() {
        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            // `ready` stays as it is: on a busy main thread the page's own message can overtake this call.
            trusted = url != null && isOurs(url.toUri())
        }

        /** Nothing leads away from our page. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !isOurs(request.url)

        /** Runs on a thread of the web view. Our files come from the APK, lyrics and Spotify album art from their HTTPS hosts, the rest is refused. */
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            val page = request.isForMainFrame || request.requestHeaders["Accept"]?.contains("text/html") == true
            val host = url.host.orEmpty()
            return when {
                isOurs(url) -> loader.shouldInterceptRequest(url)?.takeIf { it.data != null } ?: ArtStore.missing()
                url.scheme == "https" && host == LYRICS_HOST && !page -> null
                url.scheme == "https" && host in SPOTIFY_IMG_HOSTS && !page -> null
                url.scheme == "data" || url.scheme == "blob" -> null
                else -> {
                    Log.w(TAG, "Refused a request to ${url.scheme}://$host")
                    WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                }
            }
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            Log.w(TAG, "Web renderer gone, crashed=${detail.didCrash()}")
            if (view === web) {
                dropWeb()
                retryLater()
            } else {
                view.destroy()
            }
            // True: handled. Otherwise the system would end the whole app.
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest) = request.deny()

        override fun onConsoleMessage(m: ConsoleMessage): Boolean {
            if (BuildConfig.DEBUG || m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                Log.println(
                    if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.ERROR else Log.DEBUG,
                    TAG,
                    "web: ${m.message()} (${m.sourceId().substringAfterLast('/')}:${m.lineNumber()})",
                )
            }
            return true
        }
    }

    private fun isOurs(u: Uri) = u.scheme == "https" && u.host == WebViewAssetLoader.DEFAULT_DOMAIN

    // Native to web

    private fun push(type: String, payload: Map<String, Any?>?) = pushRaw(type, Json.encode(payload))

    private fun pushRaw(type: String, json: String) {
        if (ready) web?.evaluateJavascript("window.__native&&__native(\"$type\",$json)", null)
    }

    private fun updateNotch() {
        if (destroyed) return
        val target: View = web ?: view
        val rects = view.rootWindowInsets?.displayCutout?.boundingRects.orEmpty()
        val at = IntArray(2).also(target::getLocationInWindow)
        val next = Notch.toCss(
            rects.map { Box(it.left, it.top, it.right, it.bottom) },
            Box(at[0], at[1], at[0] + target.width, at[1] + target.height),
            view.resources.displayMetrics.density,
        )
        if (next == notch) return
        notch = next
        push("notch", next)
    }

    // Web to native

    /** Synchronous questions from the page. Called on the bridge thread, so it only touches thread-safe state. */
    fun answer(name: String): String = when (name) {
        "state" -> Json.encode(
            linkedMapOf(
                "media" to app.hub.media?.toMap(),
                "perms" to Permissions.snapshot(app),
                "battery" to app.power.battery.toMap(),
                "mode" to mode.id,
                "config" to app.config.value.toMap(),
                "notch" to notch,
                "spotify" to app.spotify.stateMap(),
                "remote" to app.remote.stateMap(),
            ),
        )
        "library" -> {
            if (!app.library.loaded) app.library.scan(onlyIfNeeded = true)
            app.library.json
        }
        "apps" -> Json.encode(app.hub.knownApps)
        "version" -> Json.encode(BuildConfig.VERSION_NAME)
        else -> "null"
    }

    fun onMessage(name: String, data: JSONObject) {
        if (destroyed) return
        val hub = app.hub
        when (name) {
            "ready" -> {
                ready = true
                push("visible", mapOf("on" to visible))
                pushAll()
                pushShared()
                if (app.library.loaded) pushRaw("library", app.library.json) else app.library.scan(onlyIfNeeded = true)
            }
            "play" -> hub.play()
            "pause" -> hub.pause()
            "toggle" -> hub.toggle()
            "next" -> hub.next()
            "prev" -> hub.previous()
            // Between the touch and here the next song may have started: that one shall not jump.
            "seek" -> if (!data.has("key") || data.optString("key") == hub.media?.key) hub.seek(data.optDouble("pos"))
            "skip" -> hub.skip(data.optDouble("by", 0.0))
            "volume" -> hub.setVolume(data.optDouble("v"))
            "playSearch" -> {
                val query = data.optString("query").trim()
                if (query.isEmpty()) return
                val title = data.optString("title").trim()
                val artist = data.optString("artist").trim()
                val album = data.optString("album").trim()
                val open = data.optBoolean("open")
                if (open || !hub.playSearchInBackground(query, title, artist, album)) {
                    shell.openScreen { ctx -> hub.openSpotifySearch(ctx, query, title, artist, album, autoPlay = !open) }
                }
            }
            "spotifyConnect" -> {
                val cid = data.optString("clientId").trim()
                shell.openScreen { ctx -> app.spotify.connect(ctx, cid) }
            }
            "spotifyDisconnect" -> app.spotify.disconnect()
            "spotifyHome" -> app.spotify.fetchHome(data.optString("timeRange", "short_term")) { push("spotifyHome", it) }
            "spotifyTop" -> app.spotify.fetchTop(data.optString("timeRange", "short_term")) { push("spotifyTop", it) }
            "spotifyCheckSaved" -> app.spotify.checkSavedTracks(data.optJSONArray("ids").strings()) { map ->
                push("spotifySavedMap", mapOf("map" to map))
            }
            "spotifySearch" -> app.spotify.search(data.optString("query")) { push("spotifyResults", it) }
            "spotifyPlayback" -> app.spotify.fetchPlaybackState { push("spotifyPlayback", it) }
            "spotifyShuffle" -> {
                val st = data.optBoolean("state")
                app.spotify.setShuffle(st) { ok -> if (ok) push("spotifyPlayback", mapOf("shuffle" to st)) }
            }
            "spotifyRepeat" -> {
                val mode = data.optString("state", "off")
                app.spotify.setRepeat(mode) { ok -> if (ok) push("spotifyPlayback", mapOf("repeat" to mode)) }
            }
            "spotifyVolume" -> app.spotify.setVolume(data.optInt("percent", 50)) { ok ->
                if (ok) push("spotifyPlayback", mapOf("volume" to data.optInt("percent", 50)))
            }
            "spotifyDevices" -> app.spotify.fetchDevices { push("spotifyDevices", it) }
            "spotifyTransfer" -> app.spotify.transferPlayback(data.optString("deviceId"), data.optBoolean("play", true)) {
                app.spotify.fetchPlaybackState { push("spotifyPlayback", it) }
                app.spotify.fetchDevices { push("spotifyDevices", it) }
            }
            "spotifyQueue" -> app.spotify.fetchQueue { push("spotifyQueue", it) }
            "spotifyAddQueue" -> app.spotify.addToQueue(data.optString("uri")) { ok ->
                if (ok) app.spotify.fetchQueue { push("spotifyQueue", it) }
            }
            "spotifyLike" -> {
                val id = data.optString("id")
                val like = data.optBoolean("like")
                app.spotify.setTrackLiked(id, like) { ok ->
                    if (ok) push("spotifySavedMap", mapOf("map" to mapOf(id to like)))
                    push("spotifyMutated", mapOf("kind" to "like", "id" to id, "ok" to ok, "save" to like))
                }
            }
            "spotifyCreatePlaylist" -> {
                val name = data.optString("name").trim()
                val desc = data.optString("description").trim()
                val isPub = data.optBoolean("public", false)
                val addUri = data.optString("addUri").trim()
                app.spotify.createPlaylist(name, desc, isPub) { ok, pl ->
                    val newId = pl?.get("id") as? String
                    if (ok && addUri.startsWith("spotify:track:") && !newId.isNullOrBlank()) {
                        app.spotify.addToPlaylist(newId, addUri) { added ->
                            push("spotifyMutated", mapOf("kind" to "createPlaylist", "ok" to true, "name" to name, "playlist" to pl, "added" to added))
                            app.spotify.fetchHome { push("spotifyHome", it) }
                        }
                    } else {
                        push("spotifyMutated", mapOf("kind" to "createPlaylist", "ok" to ok, "name" to name, "playlist" to pl))
                        if (ok) app.spotify.fetchHome { push("spotifyHome", it) }
                    }
                }
            }
            "spotifyUpdatePlaylist" -> {
                val pid = data.optString("playlistId").trim()
                val name = data.optString("name").trim()
                val desc = data.optString("description").trim()
                val isPub = if (data.has("public")) data.optBoolean("public") else null
                app.spotify.updatePlaylist(pid, name, desc, isPub) { ok ->
                    push("spotifyMutated", mapOf("kind" to "updatePlaylist", "ok" to ok, "id" to pid, "name" to name, "description" to desc, "isPublic" to isPub))
                    if (ok) app.spotify.fetchHome { push("spotifyHome", it) }
                }
            }
            "spotifyFollowPlaylist" -> {
                val pid = data.optString("playlistId").trim()
                val follow = data.optBoolean("follow", true)
                app.spotify.setPlaylistFollowed(pid, follow) { ok ->
                    push("spotifyMutated", mapOf("kind" to "followPlaylist", "ok" to ok, "id" to pid, "follow" to follow))
                    if (ok) app.spotify.fetchHome { push("spotifyHome", it) }
                }
            }
            "spotifyAddToPlaylist" -> {
                val pid = data.optString("playlistId").trim()
                val uri = data.optString("uri").trim()
                app.spotify.addToPlaylist(pid, uri) { ok ->
                    push("spotifyMutated", mapOf("kind" to "addToPlaylist", "ok" to ok, "id" to pid))
                }
            }
            "spotifyRemoveFromPlaylist" -> {
                val pid = data.optString("playlistId").trim()
                val uri = data.optString("uri").trim()
                app.spotify.removeFromPlaylist(pid, uri) { ok ->
                    push("spotifyMutated", mapOf("kind" to "removeFromPlaylist", "ok" to ok, "id" to pid, "uri" to uri))
                }
            }
            "spotifySaveAlbum" -> {
                val id = data.optString("id").trim()
                val save = data.optBoolean("save", true)
                app.spotify.setAlbumSaved(id, save) { ok ->
                    push("spotifyMutated", mapOf("kind" to "saveAlbum", "ok" to ok, "id" to id, "save" to save))
                    if (ok) app.spotify.fetchHome { push("spotifyHome", it) }
                }
            }
            "spotifyFollowArtist" -> {
                val id = data.optString("id").trim()
                val follow = data.optBoolean("follow", true)
                app.spotify.setArtistFollowed(id, follow) { ok ->
                    push("spotifyMutated", mapOf("kind" to "followArtist", "ok" to ok, "id" to id, "follow" to follow))
                    if (ok) app.spotify.fetchHome { push("spotifyHome", it) }
                }
            }
            "remoteToggle" -> {
                val on = data.optBoolean("on", false)
                app.remote.onRemoteCommand = { cmd, obj ->
                    push("remoteCmd", mapOf("cmd" to cmd, "theme" to obj.optString("theme"), "mode" to obj.optString("mode")))
                }
                val st = if (on) app.remote.start() else app.remote.stop()
                push("remoteState", st)
            }
            "remoteSync" -> {
                app.remote.currentLine = data.optString("line")
                app.remote.currentTheme = data.optString("theme")
                app.remote.smartMode = data.optBoolean("smart", true)
            }
            "spotifyCollection" -> app.spotify.fetchCollection(
                kind = data.optString("kind", "playlist"),
                uri = data.optString("uri"),
                name = data.optString("name"),
                subtitle = data.optString("subtitle"),
                art = data.optString("art"),
            ) { push("spotifyCollection", it) }
            "spotifyPlay" -> {
                val uri = data.optString("uri").trim()
                val contextUri = data.optString("contextUri").trim()
                val urisArr = data.optJSONArray("uris").strings().filter { it.startsWith("spotify:track:") }
                val shuffle = if (data.has("shuffle")) data.optBoolean("shuffle") else null
                val query = data.optString("query").trim()
                val title = data.optString("title").trim()
                val artist = data.optString("artist").trim()
                val album = data.optString("album").trim()
                val open = data.optBoolean("open")
                if (open && uri.startsWith("spotify:")) {
                    shell.openScreen { ctx ->
                        try {
                            ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri.toUri()).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
                        } catch (_: RuntimeException) {
                            hub.openSpotifySearch(ctx, query.ifBlank { title }, title, artist, album, autoPlay = false)
                        }
                    }
                } else {
                    app.spotify.playUri(uri, query.ifBlank { "$title $artist".trim() }, title, artist, album, contextUri, urisArr, shuffle) { ok, modeUsed ->
                        if (ok) {
                            app.spotify.fetchPlaybackState { push("spotifyPlayback", it) }
                        } else {
                            shell.openScreen { ctx ->
                                if (modeUsed == "fallback_uri" && uri.startsWith("spotify:")) {
                                    try {
                                        ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri.toUri()).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK))
                                    } catch (_: RuntimeException) {
                                        hub.openSpotifySearch(ctx, query.ifBlank { "$title $artist".trim() }, title, artist, album, autoPlay = true)
                                    }
                                } else {
                                    hub.openSpotifySearch(ctx, query.ifBlank { "$title $artist".trim() }, title, artist, album, autoPlay = true)
                                }
                            }
                        }
                    }
                }
            }
            "openPlayer" -> shell.openScreen(hub::openPlayer)
            "keepAwake" -> screen.keepAwake = data.optBoolean("on")
            "brightness" -> screen.brightness = data.optDouble("v", -1.0).toFloat()
            "orientation" -> shell.orientation(data.optString("mode", "auto"))
            "exit" -> shell.leave()
            "config" -> app.config.merge(data)
            "openSetting" -> shell.openSetting(data.optString("id"))
            "playLocal" -> {
                val ids = data.optJSONArray("ids") ?: return
                val index = data.optInt("index", 0)
                app.library.resolve(LongArray(ids.length(), ids::optLong)) { tracks ->
                    // Unknown ids drop out of the list, so find the chosen one again.
                    val at = tracks.indexOfFirst { it.id == ids.optLong(index) }.coerceAtLeast(0)
                    LocalPlayerService.play(context, tracks, at)
                }
            }
            "scanLibrary" -> app.library.scan()
            "openFile" -> shell.pickFile()
            "translate" -> app.translator.translate(
                this,
                data.optString("from"),
                data.optString("guess"),
                data.optString("to", "en"),
                data.optJSONArray("lines").strings(),
                anyNetwork = data.optBoolean("anyNetwork"),
                installedOnly = data.optBoolean("installedOnly"),
            ) { answer -> push("translated", mapOf("id" to data.optInt("id")) + answer) }
            "languages" -> app.translator.list()
            "languageGet" -> app.translator.fetch(data.optString("code"), anyNetwork = data.optBoolean("anyNetwork"))
            "languageDrop" -> app.translator.drop(data.optString("code"))
            "clipStart" -> clipSaver.start(
                id = data.optInt("id"),
                name = data.optString("name", "afterglow-clip.webm"),
                mime = data.optString("mime", "video/webm"),
                share = data.optBoolean("share", false),
            )
            "clipChunk" -> clipSaver.chunk(data.optInt("id"), data.optString("data"))
            "clipEnd" -> clipSaver.finish(
                id = data.optInt("id"),
                onShare = { uri, mime, name ->
                    shell.openScreen { ctx ->
                        val send = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                            type = mime
                            putExtra(android.content.Intent.EXTRA_STREAM, uri)
                            putExtra(android.content.Intent.EXTRA_TITLE, name)
                            clipData = android.content.ClipData.newRawUri(name, uri)
                            addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        val chooser = android.content.Intent.createChooser(send, "Share lyric clip")
                            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                        try {
                            ctx.startActivity(chooser)
                        } catch (e: RuntimeException) {
                            Log.w(TAG, "ClipSaver: share sheet failed", e)
                        }
                    }
                },
                onDone = { res -> push("clipSaved", res) },
            )
            "haptic" -> view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
            else -> Log.w(TAG, "Unknown message $name")
        }
    }

    /** Lets the page close a sheet or its controls first. [then] gets true if it did. */
    fun askBack(then: (Boolean) -> Unit) {
        val w = web
        if (w == null || !ready) {
            then(false)
            return
        }
        var answered = false
        fun answer(handled: Boolean) {
            if (answered) return
            answered = true
            then(handled)
        }
        w.evaluateJavascript("(()=>{try{return !!(window.__back&&__back())}catch(e){return false}})()") { answer(it == "true") }
        // A page that hangs must not trap the user.
        mainHandler.postDelayed({ answer(false) }, 700)
    }

    /**
     * Keys of a keyboard cover, headset or remote. Returns true if used up. Space and the arrows go to the page while
     * it has the focus, because only the page knows whether somebody is typing or moving a slider.
     */
    fun onKey(e: KeyEvent, back: () -> Unit): Boolean {
        val hub = app.hub
        val action: () -> Unit = when (e.keyCode) {
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK -> hub::toggle
            KeyEvent.KEYCODE_MEDIA_PLAY -> hub::play
            KeyEvent.KEYCODE_MEDIA_PAUSE, KeyEvent.KEYCODE_MEDIA_STOP -> hub::pause
            KeyEvent.KEYCODE_MEDIA_NEXT -> hub::next
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> hub::previous
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD, KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD -> { { hub.skip(15.0) } }
            KeyEvent.KEYCODE_MEDIA_REWIND, KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD -> { { hub.skip(-15.0) } }
            KeyEvent.KEYCODE_ESCAPE -> back
            else -> {
                if (ready && web?.hasFocus() == true) return false
                when (e.keyCode) {
                    KeyEvent.KEYCODE_SPACE -> hub::toggle
                    KeyEvent.KEYCODE_DPAD_LEFT -> { { key("left") } }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> { { key("right") } }
                    else -> return false
                }
            }
        }
        if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) {
            screen.onTouch()
            action()
        }
        return true
    }

    private fun key(name: String) {
        web?.evaluateJavascript("window.__key&&__key(\"$name\")", null)
    }

    private fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else List(length()) { optString(it) }

    private companion object {
        const val PAGE = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/web/index.html"
        const val LYRICS_HOST = "lrclib.net"
        val SPOTIFY_IMG_HOSTS = setOf("i.scdn.co", "mosaic.scdn.co", "image-cdn-ak.spotifycdn.com", "image-cdn-fa.spotifycdn.com")
    }
}
