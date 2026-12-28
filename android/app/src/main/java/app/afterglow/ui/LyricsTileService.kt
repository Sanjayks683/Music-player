package app.afterglow.ui

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import app.afterglow.Permissions
import app.afterglow.app

/** Quick Settings tile that brings up the lyrics now. */
class LyricsTileService : TileService() {
    override fun onStartListening() {
        val media = app.hub.media
        qsTile?.apply {
            state = if (media?.playing == true) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
            subtitle = media?.title
            updateTile()
        }
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    override fun onClick() {
        val intent = LockActivity.intent(this)
        when {
            // startActivityAndCollapse would ask for the PIN first, although this screen may show without it.
            isLocked && Permissions.overlay(this) -> startActivity(intent)
            Build.VERSION.SDK_INT >= 34 -> startActivityAndCollapse(
                PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
            )
            else -> @Suppress("DEPRECATION") startActivityAndCollapse(intent)
        }
    }
}
