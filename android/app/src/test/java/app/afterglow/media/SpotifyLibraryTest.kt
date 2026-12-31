package app.afterglow.media

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class SpotifyLibraryTest {
    @Test fun savesTypedUris() {
        for (kind in listOf("track", "artist", "album", "playlist")) {
            assertEquals("/v1/me/library?uris=spotify%3A$kind%3Aabc", SpotifyLibrary.change(kind, "abc"))
        }
    }

    @Test fun containsUsesOrderedUrisAndRespectsBatchLimit() {
        assertEquals(
            "/v1/me/library/contains?uris=spotify%3Atrack%3Ab,spotify%3Atrack%3Aa",
            SpotifyLibrary.containsTracks(listOf("b", "a")),
        )
        val ids = (1..50).map { it.toString() }
        assertEquals(listOf(40, 10), ids.chunked(SpotifyLibrary.MAX_CHECK).map { it.size })
    }

    @Test fun removalUsesPlaylistItemsSchema() {
        val json = JSONObject(SpotifyLibrary.removeItem("spotify:track:abc"))
        assertFalse(json.has("tracks"))
        assertEquals("spotify:track:abc", json.getJSONArray("items").getJSONObject(0).getString("uri"))
    }
}
