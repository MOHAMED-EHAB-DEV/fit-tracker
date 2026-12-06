package com.fittracker.ride

import com.fittracker.ride.FixFilter.Decision
import com.fittracker.ride.RideTestData.fix
import org.junit.Assert.assertEquals
import org.junit.Test

class FixFilterTest {

    @Test
    fun keepsAccuracyOf30MetresOrBetterOnly() {
        assertEquals(Decision.ACCEPT, FixFilter().check(fix(0, 0.0, accuracyM = 30f)))
        assertEquals(Decision.REJECT, FixFilter().check(fix(0, 0.0, accuracyM = 30.5f)))
        assertEquals(Decision.REJECT, FixFilter().check(fix(0, 0.0, accuracyM = null)))
        assertEquals(Decision.REJECT, FixFilter().check(fix(0, 0.0, accuracyM = 0f)))
        assertEquals(Decision.REJECT, FixFilter().check(fix(0, 0.0, accuracyM = Float.NaN)))
    }

    @Test
    fun refusesPositionsThatAreNotReal() {
        assertEquals(Decision.REJECT, FixFilter().check(Fix(RideTestData.T0, 0.0, 0.0, 5f)))
        assertEquals(Decision.REJECT, FixFilter().check(Fix(RideTestData.T0, Double.NaN, 31.0, 5f)))
        assertEquals(Decision.REJECT, FixFilter().check(Fix(RideTestData.T0, 91.0, 31.0, 5f)))
        assertEquals(Decision.REJECT, FixFilter().check(Fix(RideTestData.T0, 30.0, 181.0, 5f)))
        assertEquals(Decision.REJECT, FixFilter().check(Fix(0L, 30.0, 31.0, 5f)))
    }

    @Test
    fun refusesTimeThatDoesNotMoveForward() {
        val filter = FixFilter()
        assertEquals(Decision.ACCEPT, filter.check(fix(10, 0.0)))
        assertEquals(Decision.REJECT, filter.check(fix(10, 5.0)))
        assertEquals(Decision.REJECT, filter.check(fix(9, 5.0)))
        assertEquals(Decision.ACCEPT, filter.check(fix(11, 5.0)))
    }

    @Test
    fun dropsAnImpossibleJumpAndKeepsTheRide() {
        val filter = FixFilter()
        assertEquals(Decision.ACCEPT, filter.check(fix(0, 0.0)))
        assertEquals(Decision.ACCEPT, filter.check(fix(1, 8.0)))
        // 600 m in a second is 600 m/s.
        assertEquals(Decision.REJECT, filter.check(fix(2, 608.0)))
        // Back on the road: compared with the last fix kept, 16 m in 2 s.
        assertEquals(Decision.ACCEPT, filter.check(fix(3, 24.0)))
    }

    @Test
    fun acceptsFiftyMetresASecondButNotMore() {
        val filter = FixFilter()
        filter.check(fix(0, 0.0))
        assertEquals(Decision.ACCEPT, filter.check(fix(1, 49.9)))
        assertEquals(Decision.REJECT, filter.check(fix(2, 49.9 + 50.5)))
    }

    @Test
    fun startsAgainWhenTheGpsSettlesSomewhereNew() {
        val filter = FixFilter()
        // The first fix kept was the bad one: every later fix is 2 km away, and they agree with each other.
        assertEquals(Decision.ACCEPT, filter.check(fix(0, 0.0)))
        assertEquals(Decision.REJECT, filter.check(fix(1, 2000.0)))
        assertEquals(Decision.REJECT, filter.check(fix(2, 2005.0)))
        assertEquals(Decision.REANCHOR, filter.check(fix(3, 2010.0)))
        assertEquals(Decision.ACCEPT, filter.check(fix(4, 2015.0)))
    }

    @Test
    fun jumpsThatDisagreeNeverMoveTheRide() {
        val filter = FixFilter()
        filter.check(fix(0, 0.0))
        assertEquals(Decision.REJECT, filter.check(fix(1, 2000.0)))
        assertEquals(Decision.REJECT, filter.check(fix(2, -3000.0)))
        assertEquals(Decision.REJECT, filter.check(fix(3, 2010.0)))
        assertEquals(Decision.REJECT, filter.check(fix(4, -3010.0)))
        assertEquals(Decision.ACCEPT, filter.check(fix(5, 20.0)))
    }

    @Test
    fun aResetForgetsTheLastFix() {
        val filter = FixFilter()
        filter.check(fix(0, 0.0))
        filter.reset()
        // After a resume the rider may be far away: the first fix is kept whatever the distance.
        assertEquals(Decision.ACCEPT, filter.check(fix(60, 30_000.0)))
    }
}
