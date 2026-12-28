package app.afterglow.stage

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.widget.FrameLayout
import kotlin.math.abs

/**
 * Black frame around the web view. Reports touches, and over the lock screen recognises a swipe up from the bottom
 * edge. Hover and other generic motion (S Pen, mouse) pass through untouched.
 */
@SuppressLint("ViewConstructor")
class StageFrame(context: Context, private val swipeLeaves: Boolean) : FrameLayout(context) {
    var onTouch: () -> Unit = {}
    var onSwipeUp: () -> Unit = {}

    private val slop = ViewConfiguration.get(context).scaledTouchSlop * 2
    private val fling = ViewConfiguration.get(context).scaledMinimumFlingVelocity * 8
    private var candidate = false
    private var dragging = false
    private var x0 = 0f
    private var y0 = 0f
    private var velocity: VelocityTracker? = null

    init {
        setBackgroundColor(Color.BLACK)
        isMotionEventSplittingEnabled = false
    }

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (e.actionMasked == MotionEvent.ACTION_DOWN || e.actionMasked == MotionEvent.ACTION_UP) onTouch()
        return if (swipeLeaves && swipe(e)) true else super.dispatchTouchEvent(e)
    }

    /** Returns true once the gesture is ours. Done here rather than by interception, which a web page can forbid. */
    private fun swipe(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                candidate = e.y > height * (1 - EDGE)
                dragging = false
                x0 = e.x
                y0 = e.y
                velocity?.recycle()
                velocity = if (candidate) VelocityTracker.obtain() else null
            }
            MotionEvent.ACTION_POINTER_DOWN -> if (!dragging) candidate = false
        }
        if (!candidate) return false
        velocity?.addMovement(e)
        val up = y0 - e.y
        when (e.actionMasked) {
            MotionEvent.ACTION_MOVE -> {
                if (!dragging && up > slop && up > abs(e.x - x0) * 1.5f) {
                    dragging = true
                    val cancel = MotionEvent.obtain(e).apply { action = MotionEvent.ACTION_CANCEL }
                    super.dispatchTouchEvent(cancel)
                    cancel.recycle()
                } else if (!dragging && abs(e.x - x0) > slop) {
                    candidate = false
                }
                if (dragging) follow(up)
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                candidate = false
                velocity?.computeCurrentVelocity(1000)
                val speed = -(velocity?.yVelocity ?: 0f)
                velocity?.recycle()
                velocity = null
                if (dragging) {
                    dragging = false
                    val far = up > height * 0.2f || up > height * 0.06f && speed > fling
                    if (e.actionMasked == MotionEvent.ACTION_UP && far) onSwipeUp() else settle()
                    return true
                }
            }
        }
        return dragging
    }

    private fun follow(up: Float) {
        val y = up.coerceAtLeast(0f)
        translationY = -y * 0.4f
        alpha = 1 - (y / height * 1.2f).coerceIn(0f, 0.8f)
    }

    private fun settle() {
        animate().translationY(0f).alpha(1f).setDuration(220).start()
    }

    /** Fades to black, then runs [then]. */
    fun fadeOut(then: () -> Unit) {
        animate().alpha(0f).setDuration(160).withEndAction(then).start()
    }

    private companion object {
        /** Share of the height at the bottom where the swipe has to begin. */
        const val EDGE = 0.1f
    }
}
