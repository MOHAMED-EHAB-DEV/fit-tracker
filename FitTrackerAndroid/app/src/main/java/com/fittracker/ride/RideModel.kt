package com.fittracker.ride

import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * One GPS reading as the recording service hands it over. Plain values, so
 * everything that judges, sums and stores fixes runs in JVM unit tests
 * without a phone.
 */
data class Fix(
    /** Milliseconds since 1970. */
    val timeMs: Long,
    val lat: Double,
    val lon: Double,
    /** Horizontal accuracy in metres, or null when the phone reports none. */
    val accuracyM: Float?,
    /** Metres; null when the fix has no altitude. */
    val altitudeM: Double? = null,
    /** Metres; null when unknown (always unknown before Android 8). */
    val verticalAccuracyM: Float? = null
)

/** A point of a recording, as it is written to the log and handed to the page. */
data class RidePoint(
    /** Milliseconds since 1970. */
    val timeMs: Long,
    /** Degrees, six decimals (about 10 cm), as the web app keeps positions. */
    val lat: Double,
    val lon: Double,
    /** Smoothed altitude in metres, one decimal; null when this fix's altitude was not usable. */
    val altitudeM: Double?,
    /** The recording was resumed, or the GPS jumped, just before this point: no distance from the one before. */
    val newSegment: Boolean
)

/** The activities a recording can be: the web app's activity keys (lib/workouts/activities.ts). */
object RideActivities {
    val ALL: Set<String> = setOf("ride_outdoor", "run", "walk")

    /**
     * Auto-pause below walking speed: 1 m/s (3.6 km/h) for a ride or a run,
     * 0.5 m/s for a walk, which is itself at walking speed.
     */
    fun autoPauseSpeedMs(activity: String): Double = if (activity == "walk") 0.5 else 1.0
}

object GeoMath {
    /** The mean Earth radius the web app's reducer uses (lib/tracks/reduce.ts), so both sum the same distance. */
    const val EARTH_RADIUS_M = 6_371_008.8

    /** Haversine distance in metres, written as lib/tracks/reduce.ts `metresBetween`. */
    fun metresBetween(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val toRad = Math.PI / 180
        val dLat = (lat2 - lat1) * toRad
        val dLon = (lon2 - lon1) * toRad
        val sinLat = sin(dLat / 2)
        val sinLon = sin(dLon / 2)
        val h = sinLat * sinLat + cos(lat1 * toRad) * cos(lat2 * toRad) * sinLon * sinLon
        return 2 * EARTH_RADIUS_M * asin(min(1.0, sqrt(h)))
    }

    /** Six decimals, rounded as the web app rounds them (lib/tracks/samples.ts). */
    fun round6(value: Double): Double = Math.round(value * 1_000_000.0) / 1_000_000.0

    fun round1(value: Double): Double = Math.round(value * 10.0) / 10.0
}
