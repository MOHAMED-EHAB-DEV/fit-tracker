package com.fittracker.ride

import kotlin.math.abs

/**
 * Judges each GPS fix before it counts: an accuracy of 30 m or better, a real
 * position, time moving forward, and no impossible jump from the last fix
 * kept (faster than 50 m/s, the web app's spike speed). When the GPS settles
 * somewhere new and stays there (three refused fixes in a row that agree with
 * each other), the last fix kept was the bad one: the filter starts again
 * from the new place ([Decision.REANCHOR]), and nothing is counted across the
 * jump.
 */
class FixFilter {

    enum class Decision { ACCEPT, REANCHOR, REJECT }

    companion object {
        const val MAX_ACCURACY_M = 30f
        const val MAX_SPEED_MS = 50.0
        const val REANCHOR_AFTER = 3
    }

    private var last: Fix? = null
    private val refused = ArrayList<Fix>()

    /** Forgets the last fix: at the start, and after a resume, when the rider may be somewhere else. */
    fun reset() {
        last = null
        refused.clear()
    }

    fun check(fix: Fix): Decision {
        if (!isUsable(fix)) return Decision.REJECT
        val previous = last
        if (previous == null) {
            accept(fix)
            return Decision.ACCEPT
        }
        if (fix.timeMs <= previous.timeMs) return Decision.REJECT
        if (speedBetween(previous, fix) <= MAX_SPEED_MS) {
            accept(fix)
            return Decision.ACCEPT
        }
        // A jump. Refused, unless it is the third in a row of refused fixes that agree with each other.
        val lastRefused = refused.lastOrNull()
        if (lastRefused != null && (fix.timeMs <= lastRefused.timeMs || speedBetween(lastRefused, fix) > MAX_SPEED_MS)) {
            refused.clear()
        }
        refused.add(fix)
        if (refused.size >= REANCHOR_AFTER) {
            accept(fix)
            return Decision.REANCHOR
        }
        return Decision.REJECT
    }

    private fun accept(fix: Fix) {
        last = fix
        refused.clear()
    }

    private fun isUsable(fix: Fix): Boolean {
        val accuracy = fix.accuracyM ?: return false
        if (accuracy.isNaN() || accuracy <= 0f || accuracy > MAX_ACCURACY_M) return false
        if (fix.lat.isNaN() || fix.lon.isNaN() || fix.lat.isInfinite() || fix.lon.isInfinite()) return false
        if (abs(fix.lat) > 90.0 || abs(fix.lon) > 180.0) return false
        // (0, 0) is a receiver with no fix, not a ride in the Gulf of Guinea.
        if (fix.lat == 0.0 && fix.lon == 0.0) return false
        return fix.timeMs > 0L
    }

    private fun speedBetween(a: Fix, b: Fix): Double {
        val seconds = maxOf(1.0, (b.timeMs - a.timeMs) / 1000.0)
        return GeoMath.metresBetween(a.lat, a.lon, b.lat, b.lon) / seconds
    }
}
