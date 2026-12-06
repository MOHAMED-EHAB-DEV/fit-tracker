package com.fittracker.ride

import com.fittracker.ride.RideTestData.T0
import com.fittracker.ride.RideTestData.fix
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException

class RideRecorderTest {

    @get:Rule
    val folder = TemporaryFolder()

    private val owner = "64a1f0c2b3d4e5f6a7b8c9d0"
    private val otherOwner = "75b2a1d3c4e5f6a7b8c9d0e1"
    private var nextId = 0
    private fun ids(): () -> String = { String.format("%024x", ++nextId) }
    private fun dir() = File(folder.root, "ride")
    private fun recorder() = RideRecorder(dir(), ids())

    @Test
    fun startsIdle() {
        val snapshot = recorder().snapshot(T0)
        assertEquals(RideRecorder.IDLE, snapshot.state)
        assertNull(snapshot.id)
        assertEquals(0, snapshot.points)
    }

    @Test
    fun recordsARide() {
        val recorder = recorder()
        assertEquals(RideRecorder.StartResult.STARTED, recorder.start("ride_outdoor", owner, T0))
        for (second in 0..120) assertTrue(recorder.onFix(fix(second, second * 5.0)))
        val snapshot = recorder.snapshot(T0 + 120_000)
        assertEquals(RideMeta.RECORDING, snapshot.state)
        assertEquals("000000000000000000000001", snapshot.id)
        assertEquals("ride_outdoor", snapshot.activity)
        assertEquals(owner, snapshot.owner)
        assertEquals(121, snapshot.points)
        assertEquals(600.0, snapshot.distanceM, 0.2)
        assertEquals(120L, snapshot.movingSec)
        assertTrue(snapshot.hasGps)
        assertFalse(snapshot.autoPaused)
        // The first point starts a segment; every point is on disk.
        val points = recorder.readPoints()
        assertEquals(121, points.size)
        assertTrue(points[0].newSegment)
        assertFalse(points[1].newSegment)
    }

    @Test
    fun badFixesAreNotLogged() {
        val recorder = recorder()
        recorder.start("run", owner, T0)
        assertTrue(recorder.onFix(fix(0, 0.0)))
        assertFalse(recorder.onFix(fix(1, 3.0, accuracyM = 45f)))
        assertFalse(recorder.onFix(fix(2, 900.0)))
        assertTrue(recorder.onFix(fix(3, 9.0)))
        assertEquals(2, recorder.snapshot(T0 + 3000).points)
    }

    @Test
    fun aPauseLogsNothingAndNothingIsCountedAcrossIt() {
        val recorder = recorder()
        recorder.start("ride_outdoor", owner, T0)
        for (second in 0..60) recorder.onFix(fix(second, second * 5.0))
        assertTrue(recorder.pause())
        assertEquals(RideMeta.PAUSED, recorder.snapshot(T0 + 61_000).state)
        for (second in 61..90) assertFalse(recorder.onFix(fix(second, 300.0 + (second - 60) * 5.0)))
        assertTrue(recorder.resume(T0 + 90_500))
        // Resumed after riding on 150 m (on a ferry, say): the distance of the pause is not counted.
        for (second in 91..150) assertTrue(recorder.onFix(fix(second, 450.0 + (second - 90) * 5.0)))
        val snapshot = recorder.snapshot(T0 + 150_000)
        assertEquals(121, snapshot.points)
        assertEquals(595.0, snapshot.distanceM, 0.2)
        assertEquals(119L, snapshot.movingSec)
        assertTrue(recorder.readPoints()[61].newSegment)
    }

    @Test
    fun finishesAndKeepsThePointsUntilDiscarded() {
        val recorder = recorder()
        recorder.start("walk", owner, T0)
        for (second in 0..90) recorder.onFix(fix(second, second * 1.4))
        assertTrue(recorder.finish(T0 + 91_000))
        val snapshot = recorder.snapshot(T0 + 100_000)
        assertEquals(RideMeta.FINISHED, snapshot.state)
        assertEquals(T0 + 91_000, snapshot.endedAt)
        assertFalse(snapshot.canResume)
        assertFalse(recorder.onFix(fix(92, 130.0)))
        assertEquals(91, recorder.readPoints().size)
        // A new recorder (the app opened again) finds the same finished recording.
        assertEquals(RideMeta.FINISHED, recorder().snapshot(T0 + 200_000).state)
        recorder.discard()
        assertEquals(RideRecorder.IDLE, recorder.snapshot(T0 + 200_000).state)
        assertEquals(RideRecorder.IDLE, recorder().snapshot(T0 + 200_000).state)
    }

    @Test
    fun aRecordingSurvivesAndroidClosingTheApp() {
        val first = recorder()
        first.start("ride_outdoor", owner, T0)
        for (second in 0..30) first.onFix(fix(second, second * 5.0))

        // The process is gone; the next start reads the recording back from disk.
        val second = recorder()
        val snapshot = second.snapshot(T0 + 120_000)
        assertEquals(RideRecorder.INTERRUPTED, snapshot.state)
        assertEquals(31, snapshot.points)
        assertEquals(150.0, snapshot.distanceM, 0.2)
        assertEquals(30L, snapshot.movingSec)
        assertTrue(snapshot.canResume)
        assertFalse(second.onFix(fix(121, 600.0)))

        assertTrue(second.resume(T0 + 120_000))
        assertEquals(RideMeta.RECORDING, second.snapshot(T0 + 120_000).state)
        assertTrue(second.onFix(fix(121, 600.0)))
        assertTrue(second.onFix(fix(122, 605.0)))
        val points = second.readPoints()
        assertEquals(33, points.size)
        assertTrue(points[31].newSegment)
        assertEquals(155.0, second.snapshot(T0 + 122_000).distanceM, 0.2)
    }

    @Test
    fun aPausedRecordingClosedByAndroidCanStillBeFinished() {
        val first = recorder()
        first.start("run", owner, T0)
        for (second in 0..10) first.onFix(fix(second, second * 3.0))
        first.pause()
        val second = recorder()
        assertEquals(RideRecorder.INTERRUPTED, second.snapshot(T0 + 60_000).state)
        assertTrue(second.finish(T0 + 60_000))
        assertEquals(RideMeta.FINISHED, second.snapshot(T0 + 60_000).state)
        assertEquals(11, second.readPoints().size)
    }

    @Test
    fun stopsAtTheTwelveHourLimit() {
        val first = recorder()
        first.start("ride_outdoor", owner, T0)
        first.onFix(fix(0, 0.0))
        val limit = T0 + RideRecorder.MAX_RIDE_MS
        assertFalse(first.isOverLimit(limit - 1))
        assertTrue(first.isOverLimit(limit))
        val second = recorder()
        assertFalse(second.snapshot(limit).canResume)
        assertFalse(second.resume(limit))
        assertTrue(second.finish(limit))
        assertFalse(second.isOverLimit(limit + 60_000))
    }

    @Test
    fun oneRecordingAtATime() {
        val recorder = recorder()
        recorder.start("ride_outdoor", owner, T0)
        recorder.onFix(fix(0, 0.0))
        assertEquals(RideRecorder.StartResult.BUSY, recorder.start("run", owner, T0 + 5000))
        recorder.finish(T0 + 10_000)
        // Finished but not saved yet: still busy for the same account.
        assertEquals(RideRecorder.StartResult.BUSY, recorder.start("run", owner, T0 + 20_000))
        // Another account's recording is replaced.
        assertEquals(RideRecorder.StartResult.STARTED, recorder.start("run", otherOwner, T0 + 30_000))
        val snapshot = recorder.snapshot(T0 + 30_000)
        assertEquals(otherOwner, snapshot.owner)
        assertEquals(0, snapshot.points)
        assertTrue(recorder.readPoints().isEmpty())
    }

    @Test
    fun refusesWhatIsNotARecording() {
        val recorder = recorder()
        assertEquals(RideRecorder.StartResult.INVALID, recorder.start("swim", owner, T0))
        assertEquals(RideRecorder.StartResult.INVALID, recorder.start("run", "not-an-id", T0))
        assertFalse(recorder.onFix(fix(0, 0.0)))
        assertFalse(recorder.pause())
        assertFalse(recorder.resume(T0))
        assertFalse(recorder.finish(T0))
    }

    @Test
    fun theServiceStoppingWithoutAFinishReadsAsInterrupted() {
        val recorder = recorder()
        recorder.start("walk", owner, T0)
        recorder.detach()
        assertEquals(RideRecorder.INTERRUPTED, recorder.snapshot(T0 + 1000).state)
        assertFalse(recorder.onFix(fix(1, 0.0)))
    }

    @Test
    fun aRefusedWriteLeavesNoRecordingBehind() {
        // A full disk, stood in for by a file where the recording's folder should be: the start throws
        // (RideController turns that into "failed"), and nothing half-started is left.
        val blocked = File(folder.root, "ride")
        blocked.writeText("not a folder")
        val recorder = RideRecorder(blocked, ids())
        assertThrows(IOException::class.java) { recorder.start("run", owner, T0) }
        assertEquals(RideRecorder.IDLE, recorder.snapshot(T0).state)
        assertNull(recorder.currentId())
    }
}
