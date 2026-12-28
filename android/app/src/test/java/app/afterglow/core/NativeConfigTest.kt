package app.afterglow.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NativeConfigTest {
    @Test
    fun `survives being saved`() {
        for (c in listOf(NativeConfig(), NativeConfig(false, true, true, 0.5, false, listOf("com.spotify.music", "in.gaana")), NativeConfig(allowApps = emptyList()))) {
            assertEquals(c, NativeConfig().merge(JSONObject(Json.encode(c.toMap()))))
        }
    }

    @Test
    fun `a partial update keeps the rest`() {
        val before = NativeConfig(wakeOnPlay = true, allowApps = listOf("a"))
        val after = before.merge(JSONObject("""{"beat":false}"""))
        assertEquals(before.copy(beat = false), after)
        assertNull(before.merge(JSONObject("""{"allowApps":null}""")).allowApps)
    }

    @Test
    fun `nonsense is ignored`() {
        val c = NativeConfig()
        assertEquals(c, c.merge(JSONObject("""{"stopAfterPauseMin":-3,"beat":"maybe","allowApps":7,"other":1}""")))
    }

    @Test
    fun `the pause limit has sane bounds`() {
        assertEquals("0 means never", 86_400_000, NativeConfig(stopAfterPauseMin = 0.0).pauseLimitMs)
        assertEquals(5_000, NativeConfig(stopAfterPauseMin = 0.001).pauseLimitMs)
        assertEquals(300_000, NativeConfig().pauseLimitMs)
        assertEquals(86_400_000, NativeConfig(stopAfterPauseMin = 1e9).pauseLimitMs)
    }
}
