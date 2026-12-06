package com.fittracker.ride

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.util.Locale
import kotlin.math.abs

/** What a recording is, kept beside its points. */
data class RideMeta(
    val id: String,
    val activity: String,
    /** The signed-in user's id when it started: the recording is only ever saved to that account. */
    val owner: String,
    /** [RECORDING], [PAUSED] or [FINISHED]. */
    val state: String,
    /** When Start was tapped, in milliseconds since 1970. */
    val startedAt: Long,
    val endedAt: Long? = null
) {
    companion object {
        const val RECORDING = "recording"
        const val PAUSED = "paused"
        const val FINISHED = "finished"
        val STATES: Set<String> = setOf(RECORDING, PAUSED, FINISHED)
    }
}

/**
 * The recording on disk, in the app's own storage: `ride.meta` (key=value
 * lines, replaced whole) and `ride.log` (one line a point, appended the
 * moment a point is accepted, so the recording survives Android closing the
 * app). A line cut short by a crash is skipped when the log is read.
 */
class RideLog(private val dir: File) {

    companion object {
        private const val META = "ride.meta"
        private const val META_TMP = "ride.meta.tmp"
        private const val LOG = "ride.log"

        /** "time,lat,lon,altitude,segment": altitude empty when unknown, segment 1 for a new segment. */
        fun lineOf(point: RidePoint): String {
            val altitude = point.altitudeM?.let { String.format(Locale.ROOT, "%.1f", it) } ?: ""
            return String.format(
                Locale.ROOT,
                "%d,%.6f,%.6f,%s,%d\n",
                point.timeMs,
                point.lat,
                point.lon,
                altitude,
                if (point.newSegment) 1 else 0
            )
        }

        /** A point from one line of the log, or null for a line that is damaged or cut short. */
        fun parse(line: String): RidePoint? {
            val parts = line.trim().split(',')
            if (parts.size != 5) return null
            val time = parts[0].toLongOrNull() ?: return null
            val lat = parts[1].toDoubleOrNull() ?: return null
            val lon = parts[2].toDoubleOrNull() ?: return null
            val altitude = if (parts[3].isEmpty()) null else (parts[3].toDoubleOrNull() ?: return null)
            val newSegment = when (parts[4]) {
                "0" -> false
                "1" -> true
                else -> return null
            }
            if (time <= 0L || lat.isNaN() || lon.isNaN() || abs(lat) > 90.0 || abs(lon) > 180.0) return null
            if (altitude != null && altitude.isNaN()) return null
            return RidePoint(time, lat, lon, altitude, newSegment)
        }
    }

    private val metaFile = File(dir, META)
    private val logFile = File(dir, LOG)

    fun readMeta(): RideMeta? {
        if (!metaFile.isFile) return null
        return try {
            val values = HashMap<String, String>()
            metaFile.readLines(Charsets.UTF_8).forEach { line ->
                val at = line.indexOf('=')
                if (at > 0) values[line.substring(0, at)] = line.substring(at + 1)
            }
            RideMeta(
                id = values["id"]?.takeIf { RideIds.isValid(it) } ?: return null,
                activity = values["activity"]?.takeIf { it in RideActivities.ALL } ?: return null,
                owner = values["owner"]?.takeIf { RideIds.isValid(it) } ?: return null,
                state = values["state"]?.takeIf { it in RideMeta.STATES } ?: return null,
                startedAt = values["startedAt"]?.toLongOrNull()?.takeIf { it > 0L } ?: return null,
                endedAt = values["endedAt"]?.toLongOrNull()
            )
        } catch (_: Exception) {
            null
        }
    }

    /** Replaces the meta file whole: written beside it, then renamed over it. */
    fun writeMeta(meta: RideMeta) {
        ensureDir()
        val text = buildString {
            append("v=1\n")
            append("id=").append(meta.id).append('\n')
            append("activity=").append(meta.activity).append('\n')
            append("owner=").append(meta.owner).append('\n')
            append("state=").append(meta.state).append('\n')
            append("startedAt=").append(meta.startedAt).append('\n')
            val endedAt = meta.endedAt
            if (endedAt != null) append("endedAt=").append(endedAt).append('\n')
        }
        val tmp = File(dir, META_TMP)
        tmp.writeText(text, Charsets.UTF_8)
        if (!tmp.renameTo(metaFile)) {
            metaFile.delete()
            if (!tmp.renameTo(metaFile)) throw IOException("Could not save the recording's state")
        }
    }

    fun append(point: RidePoint) {
        ensureDir()
        logFile.appendText(lineOf(point), Charsets.UTF_8)
    }

    /** After a crash the last line may be cut short: end it, so the next point starts a line of its own. */
    fun repairTail() {
        if (!logFile.isFile || logFile.length() == 0L) return
        val endsWithNewline = RandomAccessFile(logFile, "r").use { file ->
            file.seek(file.length() - 1)
            file.read() == '\n'.code
        }
        if (!endsWithNewline) logFile.appendText("\n", Charsets.UTF_8)
    }

    fun readPoints(): List<RidePoint> {
        if (!logFile.isFile) return emptyList()
        val points = ArrayList<RidePoint>()
        logFile.forEachLine(Charsets.UTF_8) { line ->
            val point = parse(line)
            if (point != null) points.add(point)
        }
        return points
    }

    /** Deletes the recording: its points first, then what it is. */
    fun clear() {
        logFile.delete()
        File(dir, META_TMP).delete()
        metaFile.delete()
    }

    private fun ensureDir() {
        if (!dir.isDirectory && !dir.mkdirs() && !dir.isDirectory) throw IOException("Could not create the recording folder")
    }
}
