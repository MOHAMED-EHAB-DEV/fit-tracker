package com.fittracker.ride

/**
 * Auto-pause below walking speed. The speed is the straight-line distance
 * covered over the last 10 seconds of accepted fixes. Below the threshold the
 * recording pauses: nothing is logged, so standing at a light adds neither
 * time nor GPS drift. It moves on again at 1.5 times the threshold, so a
 * speed near the line does not flicker between the two.
 */
class AutoPause(private val pauseBelowMs: Double) {

    companion object {
        const val WINDOW_MS = 10_000L
        const val RESUME_FACTOR = 1.5
        /** A longer silence (a tunnel) starts the window again. */
        const val MAX_GAP_MS = 30_000L
    }

    private val window = ArrayDeque<Fix>()

    var isPaused: Boolean = false
        private set

    /** Starts again from nothing: at the start, after a resume and after a GPS jump. */
    fun reset() {
        window.clear()
        isPaused = false
    }

    /** Adds an accepted fix. True when it should be logged (the recording is moving). */
    fun onFix(fix: Fix): Boolean {
        val newest = window.lastOrNull()
        if (newest != null && fix.timeMs - newest.timeMs > MAX_GAP_MS) window.clear()
        window.addLast(fix)
        // Keep the window just over 10 seconds long: drop the oldest fix while the next one already spans it.
        while (window.size >= 2 && fix.timeMs - window[1].timeMs >= WINDOW_MS) window.removeFirst()
        val oldest = window.first()
        val spanMs = fix.timeMs - oldest.timeMs
        if (spanMs >= WINDOW_MS) {
            val speed = GeoMath.metresBetween(oldest.lat, oldest.lon, fix.lat, fix.lon) / (spanMs / 1000.0)
            if (!isPaused && speed < pauseBelowMs) {
                isPaused = true
            } else if (isPaused && speed >= pauseBelowMs * RESUME_FACTOR) {
                isPaused = false
            }
        }
        return !isPaused
    }
}
