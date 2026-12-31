package app.afterglow

import android.app.Application
import android.content.Context
import android.os.Handler
import android.os.Looper
import app.afterglow.local.Library
import app.afterglow.media.ArtStore
import app.afterglow.media.BeatTap
import app.afterglow.media.MediaHub
import app.afterglow.media.SpotifyAccount
import app.afterglow.remote.RemoteServer
import app.afterglow.translate.Translator
import app.afterglow.ui.AodController

/**
 * Holds the few long-lived objects. The system keeps this process bound through [app.afterglow.media.MediaListenerService],
 * so what is registered here lives as long as notification access is granted.
 */
class App : Application() {
    lateinit var config: ConfigStore private set
    lateinit var power: PowerWatch private set
    lateinit var art: ArtStore private set
    lateinit var library: Library private set
    lateinit var hub: MediaHub private set
    lateinit var spotify: SpotifyAccount private set
    lateinit var remote: RemoteServer private set
    lateinit var beat: BeatTap private set
    lateinit var aod: AodController private set
    lateinit var translator: Translator private set
    val shared = SharedText()

    override fun onCreate() {
        super.onCreate()
        config = ConfigStore(this)
        power = PowerWatch(this)
        art = ArtStore(this)
        library = Library(this)
        hub = MediaHub(this)
        spotify = SpotifyAccount(this)
        remote = RemoteServer(hub)
        beat = BeatTap(this)
        aod = AodController(this)
        translator = Translator(this)
    }
}

val Context.app: App get() = applicationContext as App

val mainHandler = Handler(Looper.getMainLooper())

const val TAG = "Afterglow"
