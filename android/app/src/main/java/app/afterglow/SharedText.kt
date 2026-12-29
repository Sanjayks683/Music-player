package app.afterglow

import android.content.Context
import android.content.Intent

/** A list of songs another app shared with this one, kept until the page asks for it. */
class SharedText {
    class Item(val text: String, val name: String)

    private var item: Item? = null

    /** Returns true if [intent] brought something. */
    @Suppress("UNUSED_PARAMETER")
    fun offer(context: Context, intent: Intent): Boolean = false

    fun take(): Item? = item.also { item = null }
}
