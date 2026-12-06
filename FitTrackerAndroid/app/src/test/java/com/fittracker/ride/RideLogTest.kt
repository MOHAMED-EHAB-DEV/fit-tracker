package com.fittracker.ride

import com.fittracker.ride.RideTestData.T0
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.Locale

class RideLogTest {

    @get:Rule
    val folder = TemporaryFolder()

    private val owner = "64a1f0c2b3d4e5f6a7b8c9d0"
    private val id = "0123456789abcdef01234567"

    @Test
    fun keepsWhatTheRecordingIs() {
        val log = RideLog(File(folder.root, "ride"))
        assertNull(log.readMeta())
        val meta = RideMeta(id, "ride_outdoor", owner, RideMeta.RECORDING, T0)
        log.writeMeta(meta)
        assertEquals(meta, log.readMeta())
        log.writeMeta(meta.copy(state = RideMeta.FINISHED, endedAt = T0 + 60_000))
        assertEquals(meta.copy(state = RideMeta.FINISHED, endedAt = T0 + 60_000), log.readMeta())
    }

    @Test
    fun aDamagedMetaFileReadsAsNoRecording() {
        val dir = folder.newFolder("ride")
        File(dir, "ride.meta").writeText("id=$id\nactivity=swim\nowner=$owner\nstate=recording\nstartedAt=$T0\n")
        assertNull(RideLog(dir).readMeta())
        File(dir, "ride.meta").writeText("id=$id\nactivity=run\nowner=$owner\nstate=recording\n")
        assertNull(RideLog(dir).readMeta())
    }

    @Test
    fun writesEachPointAsALineAndReadsItBack() {
        val log = RideLog(folder.newFolder("ride"))
        val first = RidePoint(T0, 30.044421, 31.235712, 23.4, true)
        val second = RidePoint(T0 + 1000, 30.044466, 31.235712, null, false)
        log.append(first)
        log.append(second)
        assertEquals(listOf(first, second), log.readPoints())
    }

    @Test
    fun writesDotsWhateverThePhonesLanguage() {
        val previous = Locale.getDefault()
        try {
            Locale.setDefault(Locale.GERMANY)
            assertEquals(
                "$T0,30.044421,-31.235712,23.4,1\n",
                RideLog.lineOf(RidePoint(T0, 30.044421, -31.235712, 23.4, true))
            )
        } finally {
            Locale.setDefault(previous)
        }
    }

    @Test
    fun skipsALineCutShortAndCarriesOnAfterIt() {
        val dir = folder.newFolder("ride")
        val log = RideLog(dir)
        log.append(RidePoint(T0, 30.0, 31.0, null, true))
        // Android closed the app in the middle of a line.
        File(dir, "ride.log").appendText("${T0 + 1000},30.0000")
        assertEquals(1, log.readPoints().size)
        log.repairTail()
        log.append(RidePoint(T0 + 2000, 30.0001, 31.0, null, false))
        val points = log.readPoints()
        assertEquals(2, points.size)
        assertEquals(T0 + 2000, points[1].timeMs)
    }

    @Test
    fun refusesLinesThatAreNotPoints() {
        assertNull(RideLog.parse(""))
        assertNull(RideLog.parse("$T0,30.0,31.0,,2"))
        assertNull(RideLog.parse("$T0,95.0,31.0,,0"))
        assertNull(RideLog.parse("$T0,30.0,31.0,high,0"))
        assertNull(RideLog.parse("$T0,30.0,31.0,,0,extra"))
        assertEquals(RidePoint(T0, 30.0, 31.0, null, false), RideLog.parse("$T0,30.0,31.0,,0"))
    }

    @Test
    fun clearDeletesTheRecording() {
        val dir = folder.newFolder("ride")
        val log = RideLog(dir)
        log.writeMeta(RideMeta(id, "walk", owner, RideMeta.PAUSED, T0))
        log.append(RidePoint(T0, 30.0, 31.0, null, true))
        log.clear()
        assertNull(log.readMeta())
        assertTrue(log.readPoints().isEmpty())
        assertFalse(File(dir, "ride.log").exists())
    }
}
