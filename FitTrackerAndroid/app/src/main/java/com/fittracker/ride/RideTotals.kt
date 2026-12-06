package com.fittracker.ride

/**
 * Distance and moving time over the logged points. Distance is summed as the
 * web app's reducer sums it (lib/tracks/reduce.ts): a step counts once it
 * reaches 3 m from the last point that counted, and nothing is counted from
 * the point before a new segment. Moving time is the time between logged
 * points at most 30 s apart; the recording logs only while moving.
 */
class RideTotals {

    companion object {
        const val RADIAL_FILTER_M = 3.0
        const val MAX_GAP_MS = 30_000L
    }

    var distanceM: Double = 0.0
        private set
    var movingMs: Long = 0L
        private set
    var points: Int = 0
        private set
    var lastPoint: RidePoint? = null
        private set
    private var anchor: RidePoint? = null

    fun reset() {
        distanceM = 0.0
        movingMs = 0L
        points = 0
        lastPoint = null
        anchor = null
    }

    fun add(point: RidePoint) {
        val from = anchor
        if (point.newSegment || from == null) {
            anchor = point
        } else {
            val step = GeoMath.metresBetween(from.lat, from.lon, point.lat, point.lon)
            if (step >= RADIAL_FILTER_M) {
                distanceM += step
                anchor = point
            }
        }
        val previous = lastPoint
        if (previous != null && !point.newSegment) {
            val gap = point.timeMs - previous.timeMs
            if (gap in 1L..MAX_GAP_MS) movingMs += gap
        }
        lastPoint = point
        points += 1
    }
}
