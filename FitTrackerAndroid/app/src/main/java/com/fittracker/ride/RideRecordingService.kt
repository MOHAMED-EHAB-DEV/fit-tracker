package com.fittracker.ride

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.fittracker.MainActivity
import com.fittracker.R
import java.util.Locale

/**
 * Records a ride, run or walk: a foreground service of type "location" that
 * takes a GPS fix every second from the platform's own GPS provider (no
 * Google Play services) and hands it to [RideController], which judges it and
 * writes it to disk at once. It runs while the screen is off, with a
 * notification showing the moving time and the distance. Paused, it keeps
 * its notification but stops the GPS.
 */
class RideRecordingService : Service(), LocationListener {

    companion object {
        private const val TAG = "RideRecordingService"
        private const val CHANNEL_ID = "fittracker_ride"
        private const val NOTIFICATION_ID = 4201
        private const val FIX_INTERVAL_MS = 1000L
        private const val TICK_MS = 5000L
        /** Longer than the longest recording (12 hours), so the lock can never be left held. */
        private const val WAKE_LOCK_MS = 13L * 60 * 60 * 1000
        const val RECORD_ROUTE = "/workouts/gps"

        fun start(context: Context) {
            // Android 14 refuses a location service without the permission, and a service that was started
            // must reach the foreground before it stops, or Android closes the app: so it is not started at all.
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                Log.w(TAG, "Location permission missing; the recording service is not started")
                RideController.onServiceFailed(context)
                return
            }
            try {
                ContextCompat.startForegroundService(context, Intent(context, RideRecordingService::class.java))
            } catch (e: Exception) {
                // ForegroundServiceStartNotAllowedException (the app was not in the foreground), SecurityException.
                Log.w(TAG, "Could not start the recording: ${e.message}")
                RideController.onServiceFailed(context)
            }
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private var locationManager: LocationManager? = null
    private var listening = false
    private var wakeLock: PowerManager.WakeLock? = null
    private var lastState: String? = null
    /** Fix times come from the clock since boot, which never jumps, set against the wall clock once. */
    private var wallAnchorMs = 0L
    private var elapsedAnchorMs = 0L

    private val changeListener: () -> Unit = { handler.post { onRecordingChanged() } }

    private val tick = object : Runnable {
        override fun run() {
            if (RideController.isOverLimit(this@RideRecordingService)) {
                RideController.finish(this@RideRecordingService)
                return
            }
            showNotification(RideController.snapshot(this@RideRecordingService))
            handler.postDelayed(this, TICK_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        wallAnchorMs = System.currentTimeMillis()
        elapsedAnchorMs = SystemClock.elapsedRealtime()
        locationManager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        RideController.addListener(changeListener)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // A service started with startForegroundService() must enter the foreground every time.
        if (!enterForeground()) {
            RideController.onServiceFailed(this)
            stopSelf()
            return START_NOT_STICKY
        }
        lastState = null
        onRecordingChanged()
        handler.removeCallbacks(tick)
        handler.postDelayed(tick, TICK_MS)
        return START_NOT_STICKY
    }

    /**
     * Follows the recording: GPS and the wake lock on while recording, both off while paused (the
     * notification stays), the service gone otherwise.
     */
    private fun onRecordingChanged() {
        val snapshot = RideController.snapshot(this)
        if (snapshot.state == lastState) return
        lastState = snapshot.state
        when (snapshot.state) {
            RideMeta.RECORDING -> {
                acquireWakeLock()
                startListening()
                showNotification(snapshot)
            }
            RideMeta.PAUSED -> {
                stopListening()
                releaseWakeLock()
                showNotification(snapshot)
            }
            else -> stopSelf()
        }
    }

    private fun enterForeground(): Boolean {
        val notification = buildNotification(RideController.snapshot(this))
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
            true
        } catch (e: Exception) {
            // SecurityException without the location permission (Android 14), or a start from the background.
            Log.w(TAG, "Could not enter the foreground: ${e.message}")
            false
        }
    }

    @SuppressLint("MissingPermission")
    private fun startListening() {
        if (listening) return
        val manager = locationManager ?: return
        try {
            RideController.setGpsEnabled(manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
            manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, FIX_INTERVAL_MS, 0f, this, Looper.getMainLooper())
            listening = true
        } catch (e: SecurityException) {
            Log.w(TAG, "Location permission missing: ${e.message}")
            RideController.onServiceFailed(this)
        } catch (e: IllegalArgumentException) {
            // No GPS provider on this device (startRide refuses such phones): nothing to keep awake for.
            Log.w(TAG, "No GPS provider: ${e.message}")
            RideController.setGpsEnabled(false)
            releaseWakeLock()
        }
    }

    private fun stopListening() {
        if (!listening) return
        listening = false
        try {
            locationManager?.removeUpdates(this)
        } catch (_: Exception) {
        }
    }

    private fun fixOf(location: Location): Fix {
        val nanos = location.elapsedRealtimeNanos
        val elapsedMs = if (nanos > 0L) nanos / 1_000_000L else SystemClock.elapsedRealtime()
        val verticalAccuracy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && location.hasVerticalAccuracy()) {
            location.verticalAccuracyMeters
        } else {
            null
        }
        return Fix(
            timeMs = wallAnchorMs + (elapsedMs - elapsedAnchorMs),
            lat = location.latitude,
            lon = location.longitude,
            accuracyM = if (location.hasAccuracy()) location.accuracy else null,
            altitudeM = if (location.hasAltitude()) location.altitude else null,
            verticalAccuracyM = verticalAccuracy
        )
    }

    override fun onLocationChanged(location: Location) {
        RideController.onFix(this, fixOf(location))
    }

    override fun onProviderEnabled(provider: String) {
        if (provider == LocationManager.GPS_PROVIDER) RideController.setGpsEnabled(true)
    }

    override fun onProviderDisabled(provider: String) {
        if (provider == LocationManager.GPS_PROVIDER) RideController.setGpsEnabled(false)
    }

    /** Must be implemented: before Android 11 the interface has no default for it. */
    @Deprecated("Deprecated in Android 10; still called before it")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val power = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FitTracker:ride").apply {
            setReferenceCounted(false)
            acquire(WAKE_LOCK_MS)
        }
    }

    private fun releaseWakeLock() {
        try {
            wakeLock?.let { if (it.isHeld) it.release() }
        } catch (_: Exception) {
        }
        wakeLock = null
    }

    // ---- notification -------------------------------------------------------

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.channel_ride_name), NotificationManager.IMPORTANCE_LOW).apply {
            description = getString(R.string.channel_ride_desc)
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun activityLabel(activity: String?): String = getString(
        when (activity) {
            "run" -> R.string.ride_activity_run
            "walk" -> R.string.ride_activity_walk
            else -> R.string.ride_activity_ride
        }
    )

    private fun statusLabel(snapshot: RideSnapshot): String = getString(
        when {
            snapshot.state == RideMeta.PAUSED -> R.string.ride_status_paused
            !RideController.isGpsEnabled() -> R.string.ride_status_gps_off
            !snapshot.hasGps -> R.string.ride_status_waiting
            snapshot.autoPaused -> R.string.ride_status_auto_paused
            else -> R.string.ride_status_recording
        }
    )

    private fun duration(seconds: Long): String {
        val hours = seconds / 3600
        val minutes = (seconds % 3600) / 60
        val secs = seconds % 60
        return if (hours > 0) {
            String.format(Locale.US, "%d:%02d:%02d", hours, minutes, secs)
        } else {
            String.format(Locale.US, "%d:%02d", minutes, secs)
        }
    }

    private fun buildNotification(snapshot: RideSnapshot): Notification {
        ensureChannel()
        val open = Intent(this, MainActivity::class.java).apply {
            action = MainActivity.ACTION_OPEN_ROUTE
            putExtra(MainActivity.EXTRA_ROUTE, RECORD_ROUTE)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val contentIntent = PendingIntent.getActivity(
            this,
            NOTIFICATION_ID,
            open,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val distance = String.format(Locale.US, "%.2f", snapshot.distanceM / 1000.0)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_fittracker)
            .setContentTitle(getString(R.string.ride_notification_title, activityLabel(snapshot.activity), statusLabel(snapshot)))
            .setContentText(getString(R.string.ride_notification_text, duration(snapshot.movingSec), distance))
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    @SuppressLint("MissingPermission")
    private fun showNotification(snapshot: RideSnapshot) {
        if (snapshot.state != RideMeta.RECORDING && snapshot.state != RideMeta.PAUSED) return
        val manager = NotificationManagerCompat.from(this)
        if (!manager.areNotificationsEnabled()) return
        try {
            manager.notify(NOTIFICATION_ID, buildNotification(snapshot))
        } catch (e: SecurityException) {
            // Notifications refused (Android 13+): the service keeps running; Android lists it in the task manager.
            Log.w(TAG, "Notification not shown: ${e.message}")
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        stopListening()
        RideController.removeListener(changeListener)
        releaseWakeLock()
        RideController.onServiceStopped(this)
        super.onDestroy()
    }
}
