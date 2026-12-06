package com.fittracker.ride

import android.content.Context
import android.location.LocationManager
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet

/**
 * The phone's one recording, shared by the bridge (the page), the recording
 * service and the activity. Calls into the recorder are serialised on this
 * object; listeners hear of every change (after each logged fix too) on the
 * thread that made it, outside the lock.
 *
 * What leaves here for the page: the state without positions
 * ([stateJson]), and the points of a finished recording ([trackJson]), read
 * only by the app's own page to reduce and save them.
 */
object RideController {

    private const val TAG = "RideController"
    private const val DIR = "ride"
    const val MAX_TRACK_CHUNK = 2000
    private const val EMPTY_TRACK = "{\"id\":null,\"total\":0,\"elevation\":false,\"next\":null,\"points\":[]}"

    private var recorder: RideRecorder? = null
    private var gpsEnabled = true
    private var cachedId: String? = null
    private var cachedCount = -1
    private var cachedPoints: List<RidePoint> = emptyList()
    private var cachedElevation = false
    private val listeners = CopyOnWriteArraySet<() -> Unit>()

    private fun recorderOf(context: Context): RideRecorder =
        recorder ?: RideRecorder(File(context.applicationContext.filesDir, DIR)).also { recorder = it }

    private fun now() = System.currentTimeMillis()

    /**
     * Storage can fail (a full disk). The change is then refused and logged, never thrown: fixes arrive on
     * the main thread every second, and an exception there would close the app.
     */
    private inline fun guarded(block: () -> Boolean): Boolean = try {
        block()
    } catch (e: IOException) {
        Log.w(TAG, "Recording storage failed: ${e.message}")
        false
    }

    /** A phone without a GPS receiver cannot record a route (the manifest lets such phones install the app). */
    fun hasGpsProvider(context: Context): Boolean {
        val manager = context.applicationContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return try {
            LocationManager.GPS_PROVIDER in manager.allProviders
        } catch (_: Exception) {
            false
        }
    }

    fun addListener(listener: () -> Unit) {
        listeners.add(listener)
    }

    fun removeListener(listener: () -> Unit) {
        listeners.remove(listener)
    }

    private fun notifyChanged() {
        for (listener in listeners) {
            try {
                listener()
            } catch (_: Exception) {
            }
        }
    }

    @Synchronized
    fun snapshot(context: Context): RideSnapshot = recorderOf(context).snapshot(now())

    @Synchronized
    fun isOverLimit(context: Context): Boolean = recorderOf(context).isOverLimit(now())

    @Synchronized
    fun isGpsEnabled(): Boolean = gpsEnabled

    fun setGpsEnabled(enabled: Boolean) {
        val changed = synchronized(this) {
            val was = gpsEnabled
            gpsEnabled = enabled
            was != enabled
        }
        if (changed) notifyChanged()
    }

    fun start(context: Context, activity: String, owner: String): RideRecorder.StartResult {
        val result = synchronized(this) {
            gpsEnabled = true
            try {
                recorderOf(context).start(activity, owner, now())
            } catch (e: IOException) {
                Log.w(TAG, "Could not save the new recording: ${e.message}")
                RideRecorder.StartResult.FAILED
            }
        }
        if (result == RideRecorder.StartResult.STARTED) RideRecordingService.start(context)
        notifyChanged()
        return result
    }

    fun onFix(context: Context, fix: Fix) {
        val overLimit = synchronized(this) {
            val current = recorderOf(context)
            try {
                current.onFix(fix)
            } catch (e: IOException) {
                // A full disk: stop rather than record what cannot be kept. The recording reads as stopped,
                // with what is on disk, to resume once there is room, or to finish.
                Log.w(TAG, "Could not save a point: ${e.message}")
                current.detach()
            }
            current.isOverLimit(now())
        }
        if (overLimit) finish(context) else notifyChanged()
    }

    fun pause(context: Context): Boolean {
        val paused = synchronized(this) { guarded { recorderOf(context).pause() } }
        notifyChanged()
        return paused
    }

    fun resume(context: Context): Boolean {
        val resumed = synchronized(this) {
            gpsEnabled = true
            guarded { recorderOf(context).resume(now()) }
        }
        if (resumed) RideRecordingService.start(context)
        notifyChanged()
        return resumed
    }

    /**
     * Finish and discard leave the service to stop itself when it hears of the change: stopped from here
     * before it reached the foreground (a Start then a quick Discard), Android would close the app.
     */
    fun finish(context: Context): Boolean {
        val finished = synchronized(this) { guarded { recorderOf(context).finish(now()) } }
        notifyChanged()
        return finished
    }

    /** Deletes the recording: after the page saved it, or when the rider discards it. */
    fun discard(context: Context) {
        synchronized(this) {
            recorderOf(context).discard()
            cachedId = null
            cachedCount = -1
            cachedPoints = emptyList()
        }
        notifyChanged()
    }

    /** The service could not enter the foreground: the recording reads as interrupted, to resume or finish. */
    fun onServiceFailed(context: Context) {
        synchronized(this) { recorderOf(context).detach() }
        notifyChanged()
    }

    /** The service stopped. Without a finish (the system stopped it) the recording reads as interrupted. */
    fun onServiceStopped(context: Context) {
        synchronized(this) {
            val current = recorderOf(context)
            val state = current.snapshot(now()).state
            if (state == RideMeta.RECORDING || state == RideMeta.PAUSED) current.detach()
        }
        notifyChanged()
    }

    fun errorOf(result: RideRecorder.StartResult): String? = when (result) {
        RideRecorder.StartResult.STARTED -> null
        RideRecorder.StartResult.BUSY -> "busy"
        RideRecorder.StartResult.INVALID -> "invalid"
        RideRecorder.StartResult.FAILED -> "failed"
    }

    /**
     * The state for the page (services/webview-bridge.ts `NativeRideState`). No position: the
     * distance and the moving time only.
     */
    fun stateJson(context: Context, permission: String, error: String? = null, pendingPermission: Boolean = false): JSONObject {
        val (snapshot, gpsOn) = synchronized(this) { recorderOf(context).snapshot(now()) to gpsEnabled }
        val gps = when {
            snapshot.state != RideMeta.RECORDING -> "idle"
            !gpsOn -> "off"
            snapshot.hasGps -> "ok"
            else -> "searching"
        }
        return JSONObject().apply {
            put("v", 1)
            put("state", snapshot.state)
            put("id", snapshot.id ?: JSONObject.NULL)
            put("activity", snapshot.activity ?: JSONObject.NULL)
            put("owner", snapshot.owner ?: JSONObject.NULL)
            put("startedAt", snapshot.startedAt ?: JSONObject.NULL)
            put("endedAt", snapshot.endedAt ?: JSONObject.NULL)
            put("distanceM", Math.round(snapshot.distanceM))
            put("movingSec", snapshot.movingSec)
            put("points", snapshot.points)
            put("autoPaused", snapshot.autoPaused)
            put("gps", gps)
            put("canResume", snapshot.canResume)
            put("permission", permission)
            if (error != null) put("error", error)
            if (pendingPermission) put("pending", "permission")
        }
    }

    /**
     * A chunk of a finished recording's points for the page:
     * {"id","total","elevation","next","points":[[time,lat,lon,altitude|null,newSegment 0|1],...]}.
     * Nothing while the recording is still running.
     */
    @Synchronized
    fun trackJson(context: Context, fromIndex: Int, maxPoints: Int): String {
        val current = recorderOf(context)
        val snapshot = current.snapshot(now())
        val id = snapshot.id
        if (snapshot.state != RideMeta.FINISHED || id == null) return EMPTY_TRACK
        if (cachedId != id || cachedCount != snapshot.points) {
            cachedPoints = try {
                current.readPoints()
            } catch (e: IOException) {
                Log.w(TAG, "Could not read the recording: ${e.message}")
                return EMPTY_TRACK
            }
            cachedElevation = ElevationSmoother.isTrusted(cachedPoints)
            cachedId = id
            cachedCount = snapshot.points
        }
        val points = cachedPoints
        val from = fromIndex.coerceIn(0, points.size)
        val to = minOf(points.size, from + maxPoints.coerceIn(1, MAX_TRACK_CHUNK))
        val out = StringBuilder(96 + (to - from) * 48)
        out.append("{\"id\":\"").append(id).append("\",\"total\":").append(points.size)
        out.append(",\"elevation\":").append(cachedElevation)
        out.append(",\"next\":").append(if (to < points.size) to.toString() else "null")
        out.append(",\"points\":[")
        for (i in from until to) {
            if (i > from) out.append(',')
            val point = points[i]
            out.append('[').append(point.timeMs)
            out.append(',').append(String.format(Locale.ROOT, "%.6f", point.lat))
            out.append(',').append(String.format(Locale.ROOT, "%.6f", point.lon))
            val altitude = point.altitudeM
            out.append(',').append(if (altitude == null) "null" else String.format(Locale.ROOT, "%.1f", altitude))
            out.append(',').append(if (point.newSegment) 1 else 0).append(']')
        }
        out.append("]}")
        return out.toString()
    }
}
