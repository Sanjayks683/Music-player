package app.afterglow.remote

import android.util.Log
import app.afterglow.TAG
import app.afterglow.core.Json
import app.afterglow.mainHandler
import app.afterglow.media.MediaHub
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.Executors

/**
 * Opt-in local Wi-Fi Party Remote server (off by default). Protected by a rotating 6-digit pairing PIN.
 * Serves a sleek mobile web remote so a phone on the same Wi-Fi can control playback, view live lyrics, and switch themes.
 */
class RemoteServer(private val hub: MediaHub) {
    private val exec = Executors.newCachedThreadPool { r -> Thread(r, "afterglow-remote").apply { isDaemon = true } }
    private var server: ServerSocket? = null

    @Volatile
    var running = false
        private set

    @Volatile
    var pin = ""
        private set

    @Volatile
    var url = ""
        private set

    @Volatile
    var currentLine = ""

    @Volatile
    var currentTheme = ""

    @Volatile
    var smartMode = true

    /** Invoked on main thread for web-layer commands (theme, rotate, smart). */
    var onRemoteCommand: ((String, JSONObject) -> Unit)? = null

    fun stateMap(): Map<String, Any?> = linkedMapOf(
        "running" to running,
        "url" to url,
        "pin" to pin,
    )

    fun start(): Map<String, Any?> {
        if (running) return stateMap()
        val rng = SecureRandom()
        pin = "%06d".format(rng.nextInt(1_000_000))
        val ip = localLanIp() ?: "127.0.0.1"
        try {
            val ss = ServerSocket(PORT)
            server = ss
            running = true
            url = "http://$ip:$PORT"
            exec.execute { acceptLoop(ss) }
            Log.i(TAG, "Party Remote started at $url")
        } catch (e: Exception) {
            Log.w(TAG, "Party Remote failed to start", e)
            stop()
        }
        return stateMap()
    }

    fun stop(): Map<String, Any?> {
        running = false
        url = ""
        pin = ""
        runCatching { server?.close() }
        server = null
        return stateMap()
    }

    private fun acceptLoop(ss: ServerSocket) {
        while (running && !ss.isClosed) {
            val client = try {
                ss.accept()
            } catch (_: Exception) {
                break
            }
            exec.execute { handle(client) }
        }
    }

    private fun handle(sock: Socket) {
        sock.use { s ->
            s.soTimeout = 5000
            val reader = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8))
            val reqLine = reader.readLine() ?: return
            val parts = reqLine.split(' ')
            if (parts.size < 2) return
            val method = parts[0]
            val target = parts[1]
            val headers = mutableMapOf<String, String>()
            var contentLen = 0
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
                val idx = line.indexOf(':')
                if (idx > 0) {
                    val k = line.substring(0, idx).trim().lowercase()
                    val v = line.substring(idx + 1).trim()
                    headers[k] = v
                    if (k == "content-length") contentLen = v.toIntOrNull()?.coerceIn(0, 8192) ?: 0
                }
            }
            val body = if (contentLen > 0) {
                val buf = CharArray(contentLen)
                var got = 0
                while (got < contentLen) {
                    val n = reader.read(buf, got, contentLen - got)
                    if (n <= 0) break
                    got += n
                }
                String(buf, 0, got)
            } else ""

            val path = target.substringBefore('?')
            val out = s.getOutputStream()

            if (path == "/" || path == "/index.html") {
                respond(out, 200, "text/html; charset=utf-8", PAGE_HTML)
                return
            }

            // Require matching PIN header for all API calls.
            val gotPin = headers["x-afterglow-pin"].orEmpty()
            if (pin.isEmpty() || gotPin != pin) {
                respond(out, 401, "application/json", """{"ok":false,"error":"Invalid PIN"}""")
                return
            }

            when {
                method == "GET" && path == "/api/state" -> {
                    val m = hub.media
                    val json = Json.encode(
                        linkedMapOf(
                            "ok" to true,
                            "title" to (m?.title ?: "Nothing playing"),
                            "artist" to (m?.artist ?: ""),
                            "playing" to (m?.playing == true),
                            "line" to currentLine,
                            "theme" to currentTheme,
                            "smart" to smartMode,
                            "volume" to (m?.volume ?: 0.5),
                        ),
                    )
                    respond(out, 200, "application/json", json)
                }
                method == "POST" && path == "/api/cmd" -> {
                    val obj = runCatching { JSONObject(body) }.getOrNull() ?: JSONObject()
                    val cmd = obj.optString("cmd")
                    mainHandler.post {
                        when (cmd) {
                            "toggle" -> hub.toggle()
                            "next" -> hub.next()
                            "prev" -> hub.previous()
                            "skip" -> hub.skip(obj.optDouble("by", 0.0))
                            "volume" -> hub.setVolume(obj.optDouble("v", 0.5))
                            "theme", "rotate" -> onRemoteCommand?.invoke(cmd, obj)
                        }
                    }
                    respond(out, 200, "application/json", """{"ok":true}""")
                }
                else -> respond(out, 404, "application/json", """{"ok":false}""")
            }
        }
    }

    private fun respond(out: OutputStream, status: Int, mime: String, body: String) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val label = when (status) {
            200 -> "OK"
            401 -> "Unauthorized"
            else -> "Not Found"
        }
        val head = "HTTP/1.1 $status $label\r\nContent-Type: $mime\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
        out.write(head.toByteArray(Charsets.US_ASCII))
        out.write(bytes)
        out.flush()
    }

    private fun localLanIp(): String? = runCatching {
        NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .firstOrNull { it is Inet4Address && !it.isLoopbackAddress && it.isSiteLocalAddress }
            ?.hostAddress
    }.getOrNull()

    companion object {
        const val PORT = 8787
        private val PAGE_HTML = """<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Afterglow Remote</title><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}body{margin:0;min-height:100vh;background:#07080b;color:#fff;font:500 16px/1.4 system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;padding:24px 20px}
.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:26px;padding:20px;margin-bottom:14px;backdrop-filter:blur(24px)}
h1{font-size:20px;margin:0 0 4px;letter-spacing:-.02em}.sub{color:rgba(255,255,255,.6);font-size:14px}.lyric{font-size:22px;font-weight:700;line-height:1.35;min-height:60px;margin-top:12px;color:#f5f7ff}
.row{display:flex;gap:10px;align-items:center;justify-content:center;margin-top:16px}
button{border:0;border-radius:999px;background:rgba(255,255,255,.1);color:#fff;font:650 15px system-ui;padding:13px 18px;cursor:pointer;transition:transform .12s,background .15s}
button:active{transform:scale(.93)}.big{width:64px;height:64px;padding:0;background:#1ed760;color:#061a0c;font-size:20px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.chip{padding:9px 14px;font-size:13px}.chip.on{background:#fff;color:#0a0b0e}
input[type=text],input[type=range]{width:100%;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.08);color:#fff;padding:12px 14px;font-size:17px}
</style></head><body>
<div id=pair class=card><h1>Afterglow Party Remote</h1><p class=sub>Enter the 6-digit PIN shown in Settings → Device on your tablet.</p><input id=pin type=text inputmode=numeric maxlength=6 placeholder="000000"><div class=row><button class=big style="width:100%;height:48px;border-radius:14px;font-size:16px" onclick=connect()>Connect</button></div><p id=err class=sub style="color:#ff7b7b"></p></div>
<div id=ui style=display:none><div class=card><h1 id=tt>—</h1><div class=sub id=ta></div><div class=lyric id=ly></div><div class=row><button onclick="cmd({cmd:'skip',by:-15})">-15s</button><button onclick="cmd({cmd:'prev'})">Prev</button><button class=big id=pp onclick="cmd({cmd:'toggle'})">▶</button><button onclick="cmd({cmd:'next'})">Next</button><button onclick="cmd({cmd:'skip',by:15})">+15s</button></div></div>
<div class=card><div class=sub>Volume</div><input id=vol type=range min=0 max=1 step=0.02 oninput="cmd({cmd:'volume',v:+this.value})"></div>
<div class=card><div class=sub>Stage Style</div><div class=chips id=th></div></div></div>
<script>
let PIN=localStorage.getItem('ag_pin')||'';
const THEMES=[['smart','Smart'],['story','Story'],['neon','Neon'],['ink','Ink'],['constellation','Stars'],['silk','Silk'],['butter','Butter'],['wall','Wall'],['rose','Rose'],['record','Record'],['messages','Messages'],['map','Map']];
async function api(p,o){const r=await fetch(p,{...o,headers:{'X-Afterglow-Pin':PIN,'Content-Type':'application/json'}});return{s:r.status,d:await r.json()};}
async function cmd(body){await api('/api/cmd',{method:'POST',body:JSON.stringify(body)});setTimeout(poll,160);}
async function connect(){PIN=document.getElementById('pin').value.trim();const r=await api('/api/state');if(r.s!==200){document.getElementById('err').textContent='Wrong PIN';return;}localStorage.setItem('ag_pin',PIN);pair.style.display='none';ui.style.display='block';render(r.d);}
function render(d){tt.textContent=d.title;ta.textContent=d.artist;ly.textContent=d.line||'';pp.textContent=d.playing?'❚❚':'▶';vol.value=d.volume??.5;th.innerHTML=THEMES.map(([id,n])=>{const on=id==='smart'?d.smart:(!d.smart&&d.theme===id);return '<button class="chip '+(on?'on':'')+'" onclick="pick(\''+id+'\')">'+n+'</button>';}).join('');}
function pick(id){if(id==='smart')cmd({cmd:'rotate',mode:'song'});else cmd({cmd:'theme',theme:id});}
async function poll(){if(!PIN)return;const r=await api('/api/state');if(r.s===200)render(r.d);}
if(PIN){document.getElementById('pin').value=PIN;connect();}setInterval(poll,1200);
</script></body></html>"""
    }
}
