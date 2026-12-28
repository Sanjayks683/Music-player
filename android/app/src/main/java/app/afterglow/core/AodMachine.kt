package app.afterglow.core

/**
 * Decides when the lyrics appear over the lock screen and when they must stay away.
 * Pure: feed it events, carry out the actions it returns.
 *
 * | state \ event | ScreenOff            | ScreenOn         | Playing on              | Playing off | Shown              | Left   | Covered          | Unplugged (only-charging) | LaunchTimeout            | PauseTimeout |
 * |---------------|----------------------|------------------|-------------------------|-------------|--------------------|--------|------------------|---------------------------|--------------------------|--------------|
 * | IDLE          | LAUNCHING +launch ¹  | -                | LAUNCHING +launch ²     | -           | SHOWING ³          | -      | -                | -                         | -                        | -            |
 * | LAUNCHING     | DISMISSED +finish    | SHOWING ³        | -                       | -           | SHOWING ³          | IDLE ⁴ | DISMISSED +finish| IDLE ⁴ +finish            | IDLE ⁴ +finish           | -            |
 * | SHOWING       | DISMISSED +finish    | -                | -                       | -           | -                  | IDLE   | DISMISSED +finish| IDLE +finish ⁵            | -                        | IDLE +finish |
 * | DREAMING      | DISMISSED            | -                | -                       | -           | SHOWING ³          | -      | -                | -                         | -                        | -            |
 * | DISMISSED     | -                    | IDLE             | -                       | IDLE        | +finish            | -      | -                | -                         | -                        | -            |
 *
 * ¹ if music plays, autoAod is on, the charger rule allows it, nothing covers the screen, and the lyrics or the
 *   screensaver were not left within the last [LEFT_GRACE_MS] (then: DISMISSED).
 * ² if the screen is off and wakeOnPlay is on, with the same other conditions.
 * ³ once both have happened: the activity is up and the screen is on.
 * ⁴ or DISMISSED if the screen is still off.
 * ⁵ only when it came up by itself, not when opened by hand.
 *
 * DISMISSED is what keeps the power button honest: pressing it while lyrics show turns the screen off for real, and
 * nothing comes back until the user wakes the device or the music stops.
 */
class AodMachine(
    var config: NativeConfig,
    screenOn: Boolean,
    playing: Boolean = false,
    plugged: Boolean = false,
) {
    enum class State { IDLE, LAUNCHING, SHOWING, DREAMING, DISMISSED }
    enum class Action { LAUNCH, FINISH }

    sealed interface Event {
        data object ScreenOff : Event
        data object ScreenOn : Event
        data class Playing(val on: Boolean) : Event
        data class Plugged(val on: Boolean) : Event
        /** A cover over the screen closed or opened, where the device tells. */
        data class Covered(val on: Boolean) : Event
        /** The lock activity started. */
        data object Shown : Event
        /** The user or the system took the lock activity away. */
        data object Left : Event
        data object DreamOn : Event
        data object DreamOff : Event
        data object LaunchTimeout : Event
        data object PauseTimeout : Event
    }

    var state = State.IDLE
        private set
    var screenOn = screenOn
        private set
    var playing = playing
        private set
    var plugged = plugged
        private set
    private var covered = false
    private var shown = false
    private var auto = false
    private var leftAt = -LEFT_GRACE_MS

    /** Run the launch timer exactly while this is true. */
    val wantsLaunchTimer: Boolean get() = state == State.LAUNCHING
    /** Run the pause timer exactly while this is true. */
    val wantsPauseTimer: Boolean get() = state == State.SHOWING && !playing

    private val powerOk get() = plugged || !config.aodOnlyCharging
    private val mayAppear get() = config.autoAod && playing && powerOk && !covered

    fun on(event: Event, now: Long): List<Action> = when (event) {
        Event.ScreenOff -> {
            val wasOn = screenOn
            screenOn = false
            when (state) {
                State.IDLE -> when {
                    !wasOn -> none
                    now - leftAt < LEFT_GRACE_MS || covered -> to(State.DISMISSED)
                    mayAppear -> launch()
                    else -> none
                }
                State.LAUNCHING, State.SHOWING -> to(State.DISMISSED, Action.FINISH)
                State.DREAMING -> to(State.DISMISSED)
                State.DISMISSED -> none
            }
        }
        Event.ScreenOn -> {
            screenOn = true
            covered = false
            when (state) {
                State.LAUNCHING -> if (shown) to(State.SHOWING) else none
                State.DISMISSED -> to(State.IDLE)
                else -> none
            }
        }
        is Event.Playing -> {
            val changed = playing != event.on
            playing = event.on
            when {
                !changed -> none
                !event.on && state == State.DISMISSED -> to(State.IDLE)
                event.on && state == State.IDLE && !screenOn && config.wakeOnPlay && mayAppear -> launch()
                else -> none
            }
        }
        is Event.Plugged -> {
            plugged = event.on
            if (!powerOk && auto && (state == State.LAUNCHING || state == State.SHOWING)) leave(now) else none
        }
        is Event.Covered -> {
            covered = event.on
            if (covered && (state == State.LAUNCHING || state == State.SHOWING)) to(State.DISMISSED, Action.FINISH) else none
        }
        Event.Shown -> when (state) {
            // Came up after we gave up on it.
            State.DISMISSED -> listOf(Action.FINISH)
            State.LAUNCHING -> {
                shown = true
                if (screenOn) to(State.SHOWING) else none
            }
            State.SHOWING -> none
            State.IDLE, State.DREAMING -> {
                shown = true
                auto = false
                to(if (screenOn) State.SHOWING else State.LAUNCHING)
            }
        }
        Event.Left -> if (state == State.LAUNCHING || state == State.SHOWING) left(now) else none
        Event.DreamOn -> if (state == State.IDLE) to(State.DREAMING) else none
        Event.DreamOff -> {
            if (state == State.DREAMING) {
                leftAt = now
                to(State.IDLE)
            } else {
                none
            }
        }
        Event.LaunchTimeout -> {
            if (state == State.LAUNCHING) to(if (screenOn) State.IDLE else State.DISMISSED, Action.FINISH) else none
        }
        Event.PauseTimeout -> if (wantsPauseTimer) leave(now) else none
    }

    private fun launch(): List<Action> {
        shown = false
        auto = true
        return to(State.LAUNCHING, Action.LAUNCH)
    }

    private fun leave(now: Long): List<Action> = left(now, Action.FINISH)

    /** Gone while the screen is dark counts as dismissed. */
    private fun left(now: Long, vararg actions: Action): List<Action> {
        leftAt = now
        return to(if (screenOn) State.IDLE else State.DISMISSED, *actions)
    }

    private fun to(next: State, vararg actions: Action): List<Action> {
        state = next
        if (next != State.LAUNCHING && next != State.SHOWING) shown = false
        return actions.toList()
    }

    companion object {
        /** A screen that goes dark this soon after the lyrics or the screensaver went away was meant to go dark. */
        const val LEFT_GRACE_MS = 1_500L
        private val none = emptyList<Action>()
    }
}
