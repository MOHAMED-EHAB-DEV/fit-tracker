package com.fittracker.ride

import org.junit.Assert.assertEquals
import org.junit.Test

/** Reference values computed with lib/tracks/reduce.ts `metresBetween` (same formula, same radius). */
class GeoMathTest {

    @Test
    fun oneDegreeOfLatitudeMatchesTheWebReducer() {
        assertEquals(111_195.0802, GeoMath.metresBetween(0.0, 0.0, 1.0, 0.0), 0.001)
    }

    @Test
    fun cairoToAlexandriaMatchesTheWebReducer() {
        assertEquals(179_984.6463, GeoMath.metresBetween(30.0444, 31.2357, 31.2001, 29.9187), 0.001)
    }

    @Test
    fun aSmallStepEastAt30DegreesNorth() {
        assertEquals(9.6298, GeoMath.metresBetween(30.0, 31.0, 30.0, 31.0001), 0.0001)
    }

    @Test
    fun roundsToSixDecimals() {
        assertEquals(30.044445, GeoMath.round6(30.0444449), 0.0)
        assertEquals(-31.235716, GeoMath.round6(-31.2357163), 0.0)
        assertEquals(12.3, GeoMath.round1(12.34), 0.0)
    }
}
