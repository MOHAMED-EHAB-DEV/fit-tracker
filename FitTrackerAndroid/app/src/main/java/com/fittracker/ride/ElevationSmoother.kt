package com.fittracker.ride

import kotlin.math.abs

/**
 * GPS altitude wanders by several metres, which would add up to climb that
 * never happened. Each usable altitude is smoothed (an exponential average),
 * and the logged value moves only once the average has moved 3 m away from
 * it, so small wobbles add nothing. A recording whose altitudes are mostly
 * missing or inaccurate is not trusted ([isTrusted]): the page then saves no
 * climb and no elevation chart for it.
 */
class ElevationSmoother {

    companion object {
        const val ALPHA = 0.2
        const val STEP_M = 3.0
        const val MIN_ALTITUDE_M = -500.0
        const val MAX_ALTITUDE_M = 9000.0
        const val MAX_VERTICAL_ACCURACY_M = 20f
        const val MIN_TRUSTED_POINTS = 30
        const val MIN_TRUSTED_SHARE = 0.6

        /** A fix's altitude counts when it is there, plausible, and not known to be worse than 20 m. */
        fun isUsable(fix: Fix): Boolean {
            val altitude = fix.altitudeM ?: return false
            if (altitude.isNaN() || altitude < MIN_ALTITUDE_M || altitude > MAX_ALTITUDE_M) return false
            val vertical = fix.verticalAccuracyM ?: return true
            return !vertical.isNaN() && vertical > 0f && vertical <= MAX_VERTICAL_ACCURACY_M
        }

        /** The elevation of a recording is shown when at least 30 points, and 60% of them, have an altitude. */
        fun isTrusted(points: List<RidePoint>): Boolean {
            val withAltitude = points.count { it.altitudeM != null }
            return withAltitude >= MIN_TRUSTED_POINTS && withAltitude >= points.size * MIN_TRUSTED_SHARE
        }
    }

    private var average: Double? = null
    private var shown: Double? = null

    fun reset() {
        average = null
        shown = null
    }

    /** Carries on from the last logged altitude after Android closed the app. */
    fun restore(lastLogged: Double?) {
        average = lastLogged
        shown = lastLogged
    }

    /** The altitude to log with this fix, or null when its altitude is not usable. */
    fun next(fix: Fix): Double? {
        if (!isUsable(fix)) return null
        val altitude = fix.altitudeM ?: return null
        val previous = average
        val smoothed = if (previous == null) altitude else previous + ALPHA * (altitude - previous)
        average = smoothed
        val current = shown
        val value = if (current == null || abs(smoothed - current) >= STEP_M) smoothed else current
        shown = value
        return GeoMath.round1(value)
    }
}
