package com.fittracker.ride

import com.fittracker.ride.RideTestData.fix
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoPauseTest {

    @Test
    fun ridingLogsEveryFix() {
        val pause = AutoPause(RideActivities.autoPauseSpeedMs("ride_outdoor"))
        for (second in 0..120) assertTrue(pause.onFix(fix(second, second * 5.0)))
        assertFalse(pause.isPaused)
    }

    @Test
    fun pausesAtALightAndGoesOnWhenTheRiderDoes() {
        val pause = AutoPause(1.0)
        val logged = HashMap<Int, Boolean>()
        // 5 m/s for a minute, standing for 40 s (GPS wobble under 1 m), then 3 m/s.
        for (second in 0..60) logged[second] = pause.onFix(fix(second, second * 5.0))
        for (second in 61..100) logged[second] = pause.onFix(fix(second, 300.0 + (second % 2) * 0.8))
        for (second in 101..140) logged[second] = pause.onFix(fix(second, 300.0 + (second - 100) * 3.0))

        assertEquals(true, logged[65])
        for (second in 72..100) assertEquals("second $second", false, logged[second])
        assertEquals(false, logged[102])
        for (second in 110..140) assertEquals("second $second", true, logged[second])
    }

    @Test
    fun aWalkIsNeverPausedAtWalkingSpeed() {
        val pause = AutoPause(RideActivities.autoPauseSpeedMs("walk"))
        for (second in 0..300) assertTrue(pause.onFix(fix(second, second * 1.2)))
    }

    @Test
    fun aRunWalkingUpAHillIsStillMoving() {
        val pause = AutoPause(RideActivities.autoPauseSpeedMs("run"))
        for (second in 0..120) assertTrue(pause.onFix(fix(second, second * 1.2)))
    }

    @Test
    fun aLongSilenceStartsTheWindowAgain() {
        val pause = AutoPause(1.0)
        for (second in 0..30) pause.onFix(fix(second, second * 5.0))
        // 40 s without a fix (a tunnel), then standing still: no decision until there are 10 s of new fixes.
        for (second in 71..79) assertTrue(pause.onFix(fix(second, 400.0)))
        for (second in 81..90) pause.onFix(fix(second, 400.0))
        assertTrue(pause.isPaused)
    }

    @Test
    fun aResetGoesBackToMoving() {
        val pause = AutoPause(1.0)
        for (second in 0..30) pause.onFix(fix(second, 0.0))
        assertTrue(pause.isPaused)
        pause.reset()
        assertFalse(pause.isPaused)
        assertTrue(pause.onFix(fix(31, 0.0)))
    }
}
