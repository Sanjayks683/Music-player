package app.afterglow.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PositionTest {
    private val now = 1_000_000L

    private fun report(
        pos: Long = 10_000, updatedAt: Long = now - 2_000, speed: Double = 1.0, state: PlayState = PlayState.PLAYING,
        stateAt: Long = now - 2_000, trackAt: Long = 0, duration: Long = 200_000, previous: Long = 0,
    ) = PositionReport(pos, updatedAt, speed, state, stateAt, trackAt, duration, previous)

    @Test
    fun `ages while playing, not while paused`() {
        val playing = Position.resolve(report(), now)
        assertEquals(2_000, playing.ageMs(now))
        assertEquals(12_000, playing.positionAt(now))
        val paused = Position.resolve(report(state = PlayState.PAUSED), now)
        assertFalse(paused.playing)
        assertEquals(0, paused.ageMs(now + 5_000))
        assertEquals(10_000, paused.positionAt(now + 5_000))
    }

    @Test
    fun `follows the playback speed`() {
        assertEquals(13_000, Position.resolve(report(speed = 1.5), now).positionAt(now))
    }

    @Test
    fun `speed zero or nonsense while playing means normal speed`() {
        for (s in listOf(0.0, -1.0, Double.NaN)) assertEquals(1.0, Position.resolve(report(speed = s), now).speed, 0.0)
    }

    @Test
    fun `a missing or impossible time falls back to when we heard it`() {
        for (t in listOf(0L, -5L, now + 60_000)) {
            assertEquals(500, Position.resolve(report(updatedAt = t, stateAt = now - 500), now).ageMs(now))
        }
        assertEquals(0, Position.resolve(report(updatedAt = 0, stateAt = 0), now).ageMs(now))
    }

    @Test
    fun `an unknown position counts from the start of the track`() {
        val fix = Position.resolve(report(pos = -1, trackAt = now - 7_000, stateAt = now - 100), now)
        assertEquals(7_000, fix.positionAt(now))
    }

    @Test
    fun `buffering counts as playing but stands still`() {
        val fix = Position.resolve(report(state = PlayState.STALLED), now)
        assertTrue(fix.playing)
        assertTrue(fix.speed > 0)
        assertEquals(10_002, fix.positionAt(now))
    }

    @Test
    fun `new title with the old song's position starts at zero`() {
        // The old song ran to its end at 180 s; the new title came 300 ms ago, its state has not arrived yet.
        val fix = Position.resolve(
            report(pos = 0, updatedAt = now - 180_200, stateAt = now - 180_200, trackAt = now - 300, duration = 240_000, previous = 180_000), now,
        )
        assertEquals(300, fix.positionAt(now))
    }

    @Test
    fun `a position past the end of the new song starts at zero`() {
        val fix = Position.resolve(report(pos = 150_000, trackAt = now - 100, stateAt = now - 2_000, duration = 120_000), now)
        assertEquals(100, fix.positionAt(now))
    }

    @Test
    fun `a corrected title in mid-song does not restart it`() {
        val fix = Position.resolve(
            report(pos = 60_000, updatedAt = now - 1_000, stateAt = now - 60_000, trackAt = now - 100, duration = 200_000, previous = 200_000), now,
        )
        assertEquals(61_000, fix.positionAt(now))
    }

    @Test
    fun `skipping stays inside the song`() {
        val fix = Position.resolve(report(), now)
        assertEquals(27_000, Position.skip(fix, 15_000, 200_000, now))
        assertEquals(0, Position.skip(fix, -15_000, 200_000, now))
        assertEquals(199_500, Position.skip(fix, 999_000, 200_000, now))
        assertEquals(1_011_000 + 1_000, Position.skip(fix, 1_000_000, 0, now))
    }

    @Test
    fun `a slightly ahead updatedAt clamps to now without wiping elapsed time via stateAt`() {
        val fix = Position.resolve(report(pos = 164_000, updatedAt = now + 5, stateAt = now - 30_000, duration = 220_000), now)
        assertEquals(0, fix.ageMs(now))
        assertEquals(164_000, fix.positionAt(now))
    }

    @Test
    fun `clock epoch overshoot past song length falls back cleanly`() {
        val fix = Position.resolve(report(pos = 40_000, updatedAt = now - 500_000, stateAt = now - 1_000, duration = 200_000), now)
        assertEquals(1_000, fix.ageMs(now))
        assertEquals(41_000, fix.positionAt(now))
    }
}
