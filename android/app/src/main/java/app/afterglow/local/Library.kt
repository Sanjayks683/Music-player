package app.afterglow.local

import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Log
import app.afterglow.Permissions
import app.afterglow.TAG
import app.afterglow.core.Json
import app.afterglow.mainHandler
import app.afterglow.media.ArtStore
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors

data class LocalTrack(val id: Long, val title: String, val artist: String, val album: String, val durationMs: Long, val albumId: Long) {
    val uri: Uri get() = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id)

    fun toMap() = linkedMapOf(
        "id" to id,
        "title" to title,
        "artist" to artist,
        "album" to album,
        "duration" to durationMs / 1000.0,
        "art" to ArtStore.albumUrl(albumId),
    )
}

/** The music files on the tablet, from MediaStore. */
class Library(private val context: Context) {
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "library") }
    private val listeners = CopyOnWriteArrayList<(String) -> Unit>()

    @Volatile
    private var tracks: List<LocalTrack>? = null

    /** The list as JSON, ready for the web layer. Any thread. */
    @Volatile
    var json: String = "[]"
        private set

    /** MediaStore's change counter at the last scan. */
    @Volatile
    private var generation = -1L

    val loaded get() = tracks != null

    /** Called on the main thread with the new JSON after a scan. */
    fun onChange(f: (String) -> Unit) {
        listeners += f
    }

    fun offChange(f: (String) -> Unit) {
        listeners -= f
    }

    /** Scans in the background. With [onlyIfNeeded], a list that is still up to date will do. */
    fun scan(onlyIfNeeded: Boolean = false) = worker.execute {
        if (!onlyIfNeeded || !loaded || currentGeneration() != generation) load(tellAlways = !onlyIfNeeded)
    }

    private fun currentGeneration(): Long = try {
        if (Build.VERSION.SDK_INT >= 30) MediaStore.getGeneration(context, MediaStore.VOLUME_EXTERNAL) else 0
    } catch (_: RuntimeException) {
        0
    }

    /** Hands the tracks with these ids to [f] on the main thread, in the order given; unknown ids are left out. */
    fun resolve(ids: LongArray, f: (List<LocalTrack>) -> Unit) = worker.execute {
        val byId = (tracks ?: load(tellAlways = false)).associateBy { it.id }
        val found = ids.asList().mapNotNull(byId::get)
        mainHandler.post { f(found) }
    }

    private fun load(tellAlways: Boolean): List<LocalTrack> {
        if (!Permissions.has(context, Permissions.libraryPermission())) return emptyList()
        val list = try {
            generation = currentGeneration()
            query()
        } catch (e: RuntimeException) {
            Log.w(TAG, "Could not read the music library", e)
            return tracks ?: emptyList()
        }
        val changed = list != tracks
        if (changed) {
            json = Json.encode(list.map { it.toMap() })
            tracks = list
        }
        if (changed || tellAlways) {
            val now = json
            mainHandler.post { listeners.forEach { it(now) } }
        }
        return list
    }

    private fun query(): List<LocalTrack> {
        val m = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val columns = arrayOf(
            MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.ALBUM_ID,
        )
        val out = ArrayList<LocalTrack>()
        context.contentResolver.query(
            m, columns, "${MediaStore.Audio.Media.IS_MUSIC} != 0", null, "${MediaStore.Audio.Media.TITLE} COLLATE LOCALIZED",
        )?.use { c ->
            while (c.moveToNext()) {
                out += LocalTrack(
                    id = c.getLong(0),
                    title = c.getString(1).known(),
                    artist = c.getString(2).known(),
                    album = c.getString(3).known(),
                    durationMs = c.getLong(4),
                    albumId = c.getLong(5),
                )
            }
        }
        return out
    }

    private fun String?.known() = if (this == null || this == MediaStore.UNKNOWN_STRING) "" else trim()
}
