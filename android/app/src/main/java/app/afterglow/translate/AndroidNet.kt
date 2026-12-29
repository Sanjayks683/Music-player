package app.afterglow.translate

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import app.afterglow.mainHandler

/** The tablet's connection. A phone's hotspot counts as metered, as it does for Android's downloads. */
class AndroidNet(context: Context) : Net {
    private val manager: ConnectivityManager? = context.getSystemService(ConnectivityManager::class.java)
    private var changed: (() -> Unit)? = null
    private var seen: Link? = null

    override val link: Link
        get() = seen ?: read(manager?.getNetworkCapabilities(manager.activeNetwork))

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = set(read(capabilities))
        override fun onLost(network: Network) = set(Link.NONE)
    }

    override fun watch(changed: (() -> Unit)?) {
        val watching = this.changed != null
        this.changed = changed
        if (manager == null || watching == (changed != null)) return
        try {
            if (watching) manager.unregisterNetworkCallback(callback) else manager.registerDefaultNetworkCallback(callback, mainHandler)
        } catch (_: RuntimeException) {
            // Too many callbacks in the system, or none registered. The state shown is then the one from the start.
        }
        if (watching) seen = null
    }

    private fun set(next: Link) {
        val waiting = changed ?: return
        if (next == seen) return
        seen = next
        waiting()
    }

    private fun read(c: NetworkCapabilities?) = when {
        c == null || !c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) -> Link.NONE
        c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) -> Link.FREE
        else -> Link.METERED
    }
}

val mainLater: Later = { ms, run ->
    val r = Runnable(run)
    mainHandler.postDelayed(r, ms)
    val forget: () -> Unit = { mainHandler.removeCallbacks(r) }
    forget
}
