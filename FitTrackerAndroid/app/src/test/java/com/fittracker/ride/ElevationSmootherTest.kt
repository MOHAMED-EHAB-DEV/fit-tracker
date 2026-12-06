package com.fittracker.ride

import com.fittracker.ride.RideTestData.fix
import com.fittracker.ride.RideTestData.point
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class ElevationSmootherTest {

    @Test
    fun anAltitudeThatIsMissingImplausibleOrInaccurateIsNotUsed() {
        val smoother = ElevationSmoother()
        assertNull(smoother.next(fix(0, 0.0, altitudeM = null)))
        assertNull(smoother.next(fix(1, 0.0, altitudeM = 9500.0)))
        assertNull(smoother.next(fix(2, 0.0, altitudeM = -600.0)))
        assertNull(smoother.next(fix(3, 0.0, altitudeM = 100.0, verticalAccuracyM = 25f)))
        assertEquals(100.0, smoother.next(fix(4, 0.0, altitudeM = 100.0, verticalAccuracyM = 20f))!!, 0.0)
        // Before Android 8 the vertical accuracy is unknown: the altitude is used.
        assertEquals(100.0, ElevationSmoother().next(fix(5, 0.0, altitudeM = 100.0))!!, 0.0)
    }

    @Test
    fun wobblingAltitudeAddsNoClimb() {
        val smoother = ElevationSmoother()
        val wobble = doubleArrayOf(100.0, 102.0, 98.0, 101.5, 98.5, 102.0, 99.0, 101.0, 98.0, 102.0)
        val logged = (0 until 120).map { smoother.next(fix(it, it * 5.0, altitudeM = wobble[it % wobble.size]))!! }
        assertTrue(logged.all { it == 100.0 })
    }

    @Test
    fun aClimbIsLoggedInStepsOfAtLeastThreeMetres() {
        val smoother = ElevationSmoother()
        // 0.5 m a second for two minutes: 100 m up to 160 m.
        val logged = (0..120).map { smoother.next(fix(it, it * 5.0, altitudeM = 100.0 + it * 0.5))!! }
        assertEquals(100.0, logged.first(), 0.0)
        assertTrue("ends at ${logged.last()}", logged.last() in 154.0..160.0)
        logged.zipWithNext().forEach { (a, b) -> assertTrue("step $a to $b", b == a || abs(b - a) >= 2.85) }
    }

    @Test
    fun carriesOnFromTheLastLoggedAltitude() {
        val smoother = ElevationSmoother()
        smoother.restore(120.0)
        assertEquals(120.0, smoother.next(fix(0, 0.0, altitudeM = 121.0))!!, 0.0)
    }

    @Test
    fun elevationIsTrustedWithThirtyPointsAndSixtyPercent() {
        val withAltitude = (0 until 30).map { point(it, it * 5.0, altitudeM = 100.0) }
        val without = (30 until 50).map { point(it, it * 5.0) }
        assertTrue(ElevationSmoother.isTrusted(withAltitude + without)) // 30 of 50: 60%
        assertFalse(ElevationSmoother.isTrusted(withAltitude.drop(1))) // 29
        assertFalse(ElevationSmoother.isTrusted(withAltitude + without + point(50, 250.0))) // 30 of 51
        assertFalse(ElevationSmoother.isTrusted(emptyList()))
    }
}
