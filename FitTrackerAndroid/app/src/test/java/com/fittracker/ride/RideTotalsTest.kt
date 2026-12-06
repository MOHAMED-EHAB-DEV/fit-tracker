package com.fittracker.ride

import com.fittracker.ride.RideTestData.point
import org.junit.Assert.assertEquals
import org.junit.Test

class RideTotalsTest {

    @Test
    fun sumsTheDistanceBetweenPoints() {
        val totals = RideTotals()
        // Five metres a second for 100 s: 500 m (positions rounded to six decimals, about 10 cm).
        for (second in 0..100) totals.add(point(second, second * 5.0, newSegment = second == 0))
        assertEquals(500.0, totals.distanceM, 0.2)
        assertEquals(100_000L, totals.movingMs)
        assertEquals(101, totals.points)
    }

    @Test
    fun wobbleUnderThreeMetresAddsNothing() {
        val totals = RideTotals()
        for (second in 0..60) totals.add(point(second, if (second % 2 == 0) 0.0 else 2.5))
        assertEquals(0.0, totals.distanceM, 0.0)
    }

    @Test
    fun slowStepsAddUpOnceTheyReachThreeMetres() {
        val totals = RideTotals()
        // 1.2 m a second: a step counts every third second (3.6 m), from the last point that counted.
        for (second in 0..30) totals.add(point(second, second * 1.2))
        assertEquals(36.0, totals.distanceM, 0.2)
    }

    @Test
    fun nothingIsCountedAcrossANewSegment() {
        val totals = RideTotals()
        for (second in 0..10) totals.add(point(second, second * 5.0))
        // Resumed 2 km further on, 50 s later.
        totals.add(point(60, 2050.0, newSegment = true))
        for (second in 61..70) totals.add(point(second, 2050.0 + (second - 60) * 5.0))
        assertEquals(100.0, totals.distanceM, 0.2)
        assertEquals(20_000L, totals.movingMs)
    }

    @Test
    fun aGapOverThirtySecondsIsNotMovingTime() {
        val totals = RideTotals()
        totals.add(point(0, 0.0))
        totals.add(point(10, 50.0))
        totals.add(point(45, 100.0))
        assertEquals(10_000L, totals.movingMs)
        assertEquals(100.0, totals.distanceM, 0.2)
    }
}
