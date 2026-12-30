package app.afterglow.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import androidx.activity.result.contract.ActivityResultContracts
import app.afterglow.Permissions
import app.afterglow.SharedText
import app.afterglow.TAG
import app.afterglow.app
import app.afterglow.media.MediaListenerService
import app.afterglow.media.SpotifyAccount
import app.afterglow.stage.Mode

/** The app itself. */
class MainActivity : StageActivity(Mode.APP) {
    private var asked: String? = null
    private var askedAt = 0L

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val id = asked
        asked = null
        permissionsChanged()
        // After two refusals Android answers "no" by itself without asking. Then only the settings help.
        if (!granted && id != null && SystemClock.uptimeMillis() - askedAt < 500) Permissions.open(this, id)
    }

    private val file = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) app.shared.read(this, uri) { host.pushShared() }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) follow(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        follow(intent)
    }

    private fun follow(intent: Intent?) {
        intent?.data?.let { uri ->
            if (uri.scheme == SpotifyAccount.REDIRECT_SCHEME) {
                app.spotify.handleCallback(uri)
                intent.data = null
                return
            }
        }
        intent?.getStringExtra(EXTRA_SETTING)?.let { id ->
            intent.removeExtra(EXTRA_SETTING)
            openSetting(id)
        }
        if (intent != null) app.shared.offer(this, intent) { host.pushShared() }
    }

    override fun onResume() {
        super.onResume()
        permissionsChanged()
        MediaListenerService.rebind(this)
    }

    private fun permissionsChanged() {
        host.pushPermissions()
        app.beat.update()
        app.library.scan(onlyIfNeeded = true)
    }

    override fun goBack() {
        // Keep the page alive for a quick return.
        moveTaskToBack(true)
    }

    /** Nothing to leave here. */
    override fun leave() = Unit

    override fun openScreen(open: (Context) -> Unit) = open(this)

    override fun pickFile() = try {
        file.launch(SharedText.TYPES)
    } catch (e: ActivityNotFoundException) {
        Log.w(TAG, "No file picker on this device", e)
        Unit
    }

    override fun openSetting(id: String) {
        val p = Permissions.runtimePermission(id)
        if (p != null && !Permissions.has(this, p)) {
            asked = id
            askedAt = SystemClock.uptimeMillis()
            permission.launch(p)
        } else {
            Permissions.open(this, id)
        }
    }

    companion object {
        private const val EXTRA_SETTING = "app.afterglow.SETTING"

        /** Opens the app and from there the setting [id]. The way out of the lock screen and the screensaver. */
        fun openSetting(from: Context, id: String) = from.startActivity(
            Intent(from, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(EXTRA_SETTING, id),
        )
    }
}
