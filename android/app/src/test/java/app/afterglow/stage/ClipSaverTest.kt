package app.afterglow.stage

import org.junit.Assert.assertEquals
import org.junit.Test

class ClipSaverTest {
    @Test
    fun `sanitizes clip filenames safely`() {
        assertEquals("softly-9x16.webm", ClipSaver.sanitizeName("softly-9x16.webm"))
        assertEquals("secret.webm", ClipSaver.sanitizeName("../../secret.webm"))
        assertEquals("my-song-live.webm", ClipSaver.sanitizeName("My Song (Live)!.webm"))
        assertEquals("afterglow-clip.webm", ClipSaver.sanitizeName("///"))
    }
}
