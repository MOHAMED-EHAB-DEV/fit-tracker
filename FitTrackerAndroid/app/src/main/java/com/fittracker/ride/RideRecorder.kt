package com.fittracker.ride

import java.io.File
import java.io.IOException

/** What the page and the notification show about a recording. Never a position. */
data class RideSnapshot(
    /** idle, recording, paused, finished or interrupted. */
    val state: String,
    val id: String?,
    val activity: String?,
    val owner: String?,
    val startedAt: Long?,
    val endedAt: Long?,
    val distanceM: Double,
    val movingSec: Long,
    val points: Int,
    /** Recording, but below walking speed: nothing is logged until it moves again. */
    val autoPaused: Boolean,
    /** Recording, and a fix was accepted in the last 15 seconds. */
    val hasGps: Boolean,
    /** Stopped or interrupted, and still inside the 12-hour limit, so it can go on. */
    val canResume: Boolean
)

/**
 * A recording, without Android: start, pause, resume, finish and discard.
 * Each GPS fix is judged ([FixFilter]), held back below walking speed
 * ([AutoPause]), given a smoothed altitude ([ElevationSmoother]), written to
 * disk at once ([RideLog]) and summed ([RideTotals]). One recording at a time.
 *
 * "Interrupted" is a recording that was running when Android closed the app:
 * stored as recording or paused, but not live in this process. The next start
 * offers Resume, Finish or Discard. Not thread-safe: the caller serialises.
 */
class RideRecorder(dir: File, private val newId: () -> String = { RideIds.next() }) {

    companion object {
        const val IDLE = "idle"
        const val INTERRUPTED = "interrupted"
        /** A logged cardio session lasts at most 12 hours (the web app's limit); finish two minutes before it. */
        const val MAX_RIDE_MS = 12L * 60 * 60 * 1000 - 2L * 60 * 1000
        const val GPS_FRESH_MS = 15_000L
    }

    enum class StartResult {
        STARTED,
        /** The same user's recording is still on the phone: it is saved or discarded first. */
        BUSY,
        INVALID,
        /** Set by [RideController]: the phone's storage refused the new recording (a full disk). */
        FAILED
    }

    private val log = RideLog(dir)
    private val filter = FixFilter()
    private val smoother = ElevationSmoother()
    private val totals = RideTotals()
    private var autoPause = AutoPause(1.0)
    private var meta: RideMeta? = null
    private var segmentPending = true
    private var lastAcceptedAt = 0L

    /** True while this process records (the service runs); false after Android closed the app. */
    var isLive: Boolean = false
        private set

    init {
        load()
    }

    private fun load() {
        totals.reset()
        val stored = log.readMeta()
        meta = stored
        if (stored == null) {
            // Points without a recording to belong to are never shown or sent.
            log.clear()
            return
        }
        try {
            log.repairTail()
            var lastAltitude: Double? = null
            for (point in log.readPoints()) {
                totals.add(point)
                if (point.altitudeM != null) lastAltitude = point.altitudeM
            }
            smoother.restore(lastAltitude)
        } catch (_: IOException) {
            // Storage failed while reading (rare): the totals start from nothing; the points stay on disk.
        }
        autoPause = AutoPause(RideActivities.autoPauseSpeedMs(stored.activity))
    }

    private fun isActive(state: String) = state == RideMeta.RECORDING || state == RideMeta.PAUSED

    fun snapshot(now: Long): RideSnapshot {
        val current = meta ?: return RideSnapshot(
            state = IDLE, id = null, activity = null, owner = null, startedAt = null, endedAt = null,
            distanceM = 0.0, movingSec = 0L, points = 0, autoPaused = false, hasGps = false, canResume = false
        )
        val active = isActive(current.state)
        val state = if (active && !isLive) INTERRUPTED else current.state
        val recording = state == RideMeta.RECORDING
        return RideSnapshot(
            state = state,
            id = current.id,
            activity = current.activity,
            owner = current.owner,
            startedAt = current.startedAt,
            endedAt = current.endedAt,
            distanceM = totals.distanceM,
            movingSec = totals.movingMs / 1000,
            points = totals.points,
            autoPaused = recording && autoPause.isPaused,
            hasGps = recording && lastAcceptedAt > 0L && now - lastAcceptedAt <= GPS_FRESH_MS,
            canResume = state != RideMeta.RECORDING && active && now - current.startedAt < MAX_RIDE_MS
        )
    }

    fun start(activity: String, owner: String, now: Long): StartResult {
        if (activity !in RideActivities.ALL || !RideIds.isValid(owner)) return StartResult.INVALID
        val current = meta
        if (current != null && current.owner == owner) return StartResult.BUSY
        // Another account's recording (left on the phone when that account signed out or its session ended) is replaced.
        log.clear()
        meta = null
        totals.reset()
        val started = RideMeta(newId(), activity, owner, RideMeta.RECORDING, now)
        log.writeMeta(started)
        meta = started
        filter.reset()
        smoother.reset()
        autoPause = AutoPause(RideActivities.autoPauseSpeedMs(activity))
        segmentPending = true
        lastAcceptedAt = 0L
        isLive = true
        return StartResult.STARTED
    }

    /** Judges, logs and sums one fix. True when it was logged. */
    fun onFix(fix: Fix): Boolean {
        val current = meta ?: return false
        if (current.state != RideMeta.RECORDING || !isLive) return false
        val decision = filter.check(fix)
        if (decision == FixFilter.Decision.REJECT) return false
        lastAcceptedAt = fix.timeMs
        if (decision == FixFilter.Decision.REANCHOR) {
            segmentPending = true
            autoPause.reset()
        }
        if (!autoPause.onFix(fix)) return false
        val last = totals.lastPoint
        if (last != null && fix.timeMs <= last.timeMs) return false
        val point = RidePoint(
            timeMs = fix.timeMs,
            lat = GeoMath.round6(fix.lat),
            lon = GeoMath.round6(fix.lon),
            altitudeM = smoother.next(fix),
            newSegment = segmentPending
        )
        log.append(point)
        totals.add(point)
        segmentPending = false
        return true
    }

    fun pause(): Boolean {
        val current = meta ?: return false
        if (current.state != RideMeta.RECORDING || !isLive) return false
        update(current.copy(state = RideMeta.PAUSED))
        return true
    }

    /** Goes on after a pause, or after Android closed the app. Nothing is counted across the gap. */
    fun resume(now: Long): Boolean {
        val current = meta ?: return false
        if (!isActive(current.state) || now - current.startedAt >= MAX_RIDE_MS) return false
        if (current.state == RideMeta.RECORDING && isLive) return true
        if (current.state != RideMeta.RECORDING) update(current.copy(state = RideMeta.RECORDING))
        filter.reset()
        autoPause.reset()
        segmentPending = true
        lastAcceptedAt = 0L
        isLive = true
        return true
    }

    fun finish(now: Long): Boolean {
        val current = meta ?: return false
        if (current.state == RideMeta.FINISHED) return true
        update(current.copy(state = RideMeta.FINISHED, endedAt = now))
        isLive = false
        return true
    }

    fun discard() {
        log.clear()
        meta = null
        totals.reset()
        filter.reset()
        smoother.reset()
        segmentPending = true
        lastAcceptedAt = 0L
        isLive = false
    }

    /** The service stopped without a finish (the system stopped it): the recording now reads as interrupted. */
    fun detach() {
        isLive = false
    }

    /** True when an unfinished recording has reached the 12-hour limit and has to finish. */
    fun isOverLimit(now: Long): Boolean {
        val current = meta ?: return false
        return current.state != RideMeta.FINISHED && now - current.startedAt >= MAX_RIDE_MS
    }

    fun currentId(): String? = meta?.id

    fun pointCount(): Int = totals.points

    fun readPoints(): List<RidePoint> = log.readPoints()

    private fun update(next: RideMeta) {
        log.writeMeta(next)
        meta = next
    }
}
