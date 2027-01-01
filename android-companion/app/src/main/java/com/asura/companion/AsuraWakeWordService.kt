package com.asura.companion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Foreground microphone service template for the "Hey ASURA" wake phrase.
 *
 * IMPORTANT:
 * - Always displays a persistent visible notification (required on Android 12-15).
 * - Checks RECORD_AUDIO permission before entering foreground.
 * - Plug in an on-device wake-word model (e.g., Picovoice Porcupine or openWakeWord TFLite)
 *   inside [startOnDeviceWakeEngine]. Never stream raw background microphone audio to the cloud.
 * - STATUS: Architectural scaffold — MUST be tested on a physical Android 13/14/15 device.
 */
class AsuraWakeWordService : Service() {

    companion object {
        const val CHANNEL_ID = "asura_wake_word_channel"
        const val NOTIFICATION_ID = 4101
        const val ACTION_START = "com.asura.companion.WAKE_START"
        const val ACTION_STOP = "com.asura.companion.WAKE_STOP"

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var wakeEngineIntegrated: Boolean = false
            private set
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopWakeListening()
            stopSelf()
            return START_NOT_STICKY
        }

        val hasMic = ContextCompat.checkSelfPermission(
            this,
            android.Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasMic) {
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        createNotificationChannel()
        val notification = buildPersistentNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (_: Exception) {
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        isRunning = true
        startOnDeviceWakeEngine()
        return START_NOT_STICKY
    }

    private fun startOnDeviceWakeEngine() {
        // Integration point for local wake-word detection:
        //   1. Initialize Picovoice Porcupine or openWakeWord ONNX/TFLite model for "Hey ASURA".
        //   2. On trigger, launch MainActivity / SpeechRecognizer (hi-IN or en-IN).
        //   3. Never claim background wake detection works until an actual model is bundled & device-tested.
        wakeEngineIntegrated = false
    }

    private fun stopWakeListening() {
        isRunning = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    override fun onDestroy() {
        stopWakeListening()
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "ASURA Wake-Word Listening",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Persistent indicator shown whenever ASURA microphone service is active."
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildPersistentNotification(): Notification {
        val stopIntent = Intent(this, AsuraWakeWordService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val openIntent = Intent(this, MainActivity::class.java)
        val openPending = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("ASURA Microphone Active")
            .setContentText("Waiting for \"Hey ASURA\" (tap Stop to turn off mic)")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setContentIntent(openPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPending)
            .build()
    }
}
