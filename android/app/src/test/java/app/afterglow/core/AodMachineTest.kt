package app.afterglow.core

import app.afterglow.core.AodMachine.Action
import app.afterglow.core.AodMachine.Event
import app.afterglow.core.AodMachine.State
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AodMachineTest {
    private var now = 100_000L
    private val launch = listOf(Action.LAUNCH)
    private val finish = listOf(Action.FINISH)
    private val nothing = emptyList<Action>()

    private fun machine(config: NativeConfig = NativeConfig(), screenOn: Boolean = true, playing: Boolean = true, plugged: Boolean = false) =
        AodMachine(config, screenOn, playing, plugged)

    /** Sends an event a moment later and checks state and actions. */
    private fun AodMachine.expect(e: Event, state: State, actions: List<Action> = nothing, after: Long = 10_000) {
        now += after
        val did = on(e, now)
        assertEquals("actions of $e", actions, did)
        assertEquals("state after $e", state, this.state)
    }

    private fun showing(config: NativeConfig = NativeConfig(), plugged: Boolean = false) = machine(config, plugged = plugged).apply {
        expect(Event.ScreenOff, State.LAUNCHING, launch)
        expect(Event.Shown, State.LAUNCHING, after = 300)
        expect(Event.ScreenOn, State.SHOWING, after = 200)
    }

    @Test
    fun `screen off with music brings up the lyrics`() {
        showing()
        // The broadcast and the activity may come in either order.
        machine().apply {
            expect(Event.ScreenOff, State.LAUNCHING, launch)
            expect(Event.ScreenOn, State.LAUNCHING)
            expect(Event.Shown, State.SHOWING)
        }
    }

    @Test
    fun `screen off without a reason stays dark`() {
        machine(playing = false).expect(Event.ScreenOff, State.IDLE)
        machine(NativeConfig(autoAod = false)).expect(Event.ScreenOff, State.IDLE)
        machine(NativeConfig(aodOnlyCharging = true)).expect(Event.ScreenOff, State.IDLE)
        machine(NativeConfig(aodOnlyCharging = true), plugged = true).expect(Event.ScreenOff, State.LAUNCHING, launch)
    }

    @Test
    fun `the power button really turns the screen off`() = showing().run {
        expect(Event.ScreenOff, State.DISMISSED, finish)
        // Next song, or a duplicate broadcast: still dark.
        expect(Event.Playing(true), State.DISMISSED)
        expect(Event.ScreenOff, State.DISMISSED)
        expect(Event.LaunchTimeout, State.DISMISSED)
        expect(Event.Left, State.DISMISSED)
        // The user wakes the tablet, sees the lock screen, and presses the button again: a new round.
        expect(Event.ScreenOn, State.IDLE)
        expect(Event.ScreenOff, State.LAUNCHING, launch)
    }

    @Test
    fun `stopping the music arms it again after a dismissal`() {
        showing(NativeConfig(wakeOnPlay = true)).apply {
            expect(Event.ScreenOff, State.DISMISSED, finish)
            expect(Event.Playing(false), State.IDLE)
            expect(Event.Playing(true), State.LAUNCHING, launch)
        }
        showing(NativeConfig(wakeOnPlay = false)).apply {
            expect(Event.ScreenOff, State.DISMISSED, finish)
            expect(Event.Playing(false), State.IDLE)
            expect(Event.Playing(true), State.IDLE)
        }
    }

    @Test
    fun `wake on play needs a dark screen and the same conditions`() {
        val wake = NativeConfig(wakeOnPlay = true)
        machine(wake, screenOn = false, playing = false).expect(Event.Playing(true), State.LAUNCHING, launch)
        machine(wake, screenOn = true, playing = false).expect(Event.Playing(true), State.IDLE)
        machine(wake.copy(autoAod = false), screenOn = false, playing = false).expect(Event.Playing(true), State.IDLE)
        machine(wake.copy(aodOnlyCharging = true), screenOn = false, playing = false).expect(Event.Playing(true), State.IDLE)
        // Saying "playing" twice is not a start.
        machine(wake, screenOn = false, playing = true).expect(Event.Playing(true), State.IDLE)
    }

    @Test
    fun `leaving by hand, then dark within a moment, stays dark`() {
        showing().apply {
            expect(Event.Left, State.IDLE)
            expect(Event.ScreenOff, State.DISMISSED, after = 800)
        }
        showing().apply {
            expect(Event.Left, State.IDLE)
            expect(Event.ScreenOff, State.LAUNCHING, launch, after = 12_000)
        }
    }

    @Test
    fun `a launch that never shows gives up once`() {
        machine().apply {
            expect(Event.ScreenOff, State.LAUNCHING, launch)
            assertTrue(wantsLaunchTimer)
            expect(Event.LaunchTimeout, State.DISMISSED, finish)
            assertFalse(wantsLaunchTimer)
            // The activity turns up after all.
            expect(Event.Shown, State.DISMISSED, finish)
            expect(Event.ScreenOn, State.IDLE)
        }
        machine().apply {
            expect(Event.ScreenOff, State.LAUNCHING, launch)
            expect(Event.ScreenOn, State.LAUNCHING)
            expect(Event.LaunchTimeout, State.IDLE, finish)
        }
    }

    @Test
    fun `losing the activity in the dark does not start it again`() = machine().run {
        expect(Event.ScreenOff, State.LAUNCHING, launch)
        expect(Event.Shown, State.LAUNCHING)
        expect(Event.Left, State.DISMISSED)
        expect(Event.ScreenOff, State.DISMISSED)
    }

    @Test
    fun `power button during the launch cancels it`() = machine().run {
        expect(Event.ScreenOff, State.LAUNCHING, launch)
        expect(Event.ScreenOn, State.LAUNCHING, after = 100)
        expect(Event.ScreenOff, State.DISMISSED, finish, after = 100)
    }

    @Test
    fun `a long pause ends it and the screen may sleep`() = showing().run {
        assertFalse(wantsPauseTimer)
        expect(Event.Playing(false), State.SHOWING)
        assertTrue(wantsPauseTimer)
        expect(Event.Playing(true), State.SHOWING)
        assertFalse(wantsPauseTimer)
        expect(Event.PauseTimeout, State.SHOWING)
        expect(Event.Playing(false), State.SHOWING)
        expect(Event.PauseTimeout, State.IDLE, finish)
        expect(Event.ScreenOff, State.IDLE)
    }

    @Test
    fun `opened by hand it works without music and off the charger`() {
        machine(NativeConfig(aodOnlyCharging = true), playing = false, plugged = true).apply {
            expect(Event.Shown, State.SHOWING)
            assertTrue(wantsPauseTimer)
            expect(Event.Plugged(false), State.SHOWING)
            expect(Event.ScreenOff, State.DISMISSED, finish)
        }
        // The tile was used while the screen was still turning on.
        machine(screenOn = false).apply {
            expect(Event.Shown, State.LAUNCHING)
            expect(Event.ScreenOn, State.SHOWING)
        }
    }

    @Test
    fun `unplugging ends it when it is meant for the charger only`() {
        showing(NativeConfig(aodOnlyCharging = true), plugged = true).apply {
            expect(Event.Plugged(false), State.IDLE, finish)
            expect(Event.ScreenOff, State.IDLE)
        }
        showing(plugged = true).expect(Event.Plugged(false), State.SHOWING)
    }

    @Test
    fun `a closing cover does not bounce`() {
        // Device that tells about covers.
        showing().apply {
            expect(Event.Covered(true), State.DISMISSED, finish)
            expect(Event.ScreenOff, State.DISMISSED)
            expect(Event.Covered(false), State.DISMISSED)
            expect(Event.ScreenOn, State.IDLE)
        }
        machine().apply {
            expect(Event.Covered(true), State.IDLE)
            expect(Event.ScreenOff, State.DISMISSED)
        }
        // Device that does not: the cover looks like the power button.
        showing().expect(Event.ScreenOff, State.DISMISSED, finish)
    }

    @Test
    fun `the screensaver ending in the dark stays dark`() {
        machine().apply {
            expect(Event.DreamOn, State.DREAMING)
            expect(Event.ScreenOff, State.DISMISSED)
            expect(Event.DreamOff, State.DISMISSED)
        }
        machine().apply {
            expect(Event.DreamOn, State.DREAMING)
            expect(Event.DreamOff, State.IDLE)
            expect(Event.ScreenOff, State.DISMISSED, after = 300)
        }
        machine().apply {
            expect(Event.DreamOn, State.DREAMING)
            expect(Event.DreamOff, State.IDLE)
            expect(Event.ScreenOff, State.LAUNCHING, launch, after = 30_000)
        }
    }

    /** Whatever happens, one launch needs either a wake by the user or a stop of the music before the next one. */
    @Test
    fun `random events never cause a launch loop`() {
        val random = java.util.Random(7)
        val events = listOf(
            Event.ScreenOff, Event.ScreenOn, Event.Playing(true), Event.Playing(false), Event.Plugged(true), Event.Plugged(false),
            Event.Covered(true), Event.Covered(false), Event.Shown, Event.Left, Event.DreamOn, Event.DreamOff, Event.LaunchTimeout, Event.PauseTimeout,
        )
        repeat(300) {
            val m = machine(NativeConfig(wakeOnPlay = true), screenOn = random.nextBoolean(), playing = random.nextBoolean())
            var armed = true
            repeat(400) {
                val e = events[random.nextInt(events.size)]
                now += random.nextInt(4_000)
                if (e == Event.ScreenOn || e == Event.Playing(false)) armed = true
                val actions = m.on(e, now)
                assertFalse("only one timer at a time", m.wantsLaunchTimer && m.wantsPauseTimer)
                if (Action.LAUNCH in actions) {
                    assertTrue("launched twice in a row on $e", armed)
                    assertFalse("launched onto a lit screen", m.screenOn)
                    assertTrue(m.playing)
                    armed = false
                }
            }
        }
    }
}
