package com.fittracker.ride

/** Fixes for the tests: a rider going north from 30° N, 31° E (Cairo), one fix a second. */
object RideTestData {
    /** 2025-12-06, in milliseconds since 1970. */
    const val T0 = 1_765_000_000_000L
    const val START_LAT = 30.0
    const val LON = 31.0

    /** Metres in one degree of latitude with the reducer's Earth radius (2πR / 360). */
    const val METRES_PER_DEGREE = 111_195.0802335329

    fun latAfter(metres: Double): Double = START_LAT + metres / METRES_PER_DEGREE

    fun fix(
        second: Int,
        metresNorth: Double,
        accuracyM: Float? = 5f,
        altitudeM: Double? = null,
        verticalAccuracyM: Float? = null,
        lon: Double = LON
    ): Fix = Fix(
        timeMs = T0 + second * 1000L,
        lat = latAfter(metresNorth),
        lon = lon,
        accuracyM = accuracyM,
        altitudeM = altitudeM,
        verticalAccuracyM = verticalAccuracyM
    )

    fun point(second: Int, metresNorth: Double, newSegment: Boolean = false, altitudeM: Double? = null): RidePoint =
        RidePoint(T0 + second * 1000L, GeoMath.round6(latAfter(metresNorth)), LON, altitudeM, newSegment)
}
