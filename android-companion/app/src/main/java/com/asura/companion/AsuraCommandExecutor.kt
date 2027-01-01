package com.asura.companion

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.BatteryManager
import android.provider.AlarmClock
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Executes permitted phone commands strictly through official Android APIs.
 * - App launches and listing respect Android 11+ <queries> visibility rules.
 * - Calls use Intent.ACTION_DIAL (user MUST confirm; CALL_PHONE intentionally excluded).
 * - SMS uses Intent.ACTION_SENDTO smsto: (user MUST confirm send; SEND_SMS excluded).
 * - Never records calls or silently alters restricted system settings.
 * - Includes an emergency Stop Automation switch and capped in-memory activity log.
 */
object AsuraCommandExecutor {

    private val allowedPackages = mapOf(
        "youtube" to "com.google.android.youtube",
        "whatsapp" to "com.whatsapp",
        "chrome" to "com.android.chrome",
        "maps" to "com.google.android.apps.maps",
        "google maps" to "com.google.android.apps.maps",
        "calendar" to "com.google.android.calendar",
        "spotify" to "com.spotify.music",
        "gmail" to "com.google.android.gm"
    )

    @Volatile
    var automationStopped: Boolean = false
        private set

    private val maxLogEntries = 50
    private val activityLog = ArrayDeque<JSONObject>()

    @Synchronized
    fun recordActivity(action: String, status: String, detail: String = "") {
        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        val entry = JSONObject()
            .put("time", ts)
            .put("action", action.take(40))
            .put("status", status.take(24))
            .put("detail", detail.take(100))
        activityLog.addFirst(entry)
        while (activityLog.size > maxLogEntries) {
            activityLog.removeLast()
        }
    }

    @Synchronized
    fun getActivityLogJson(): JSONArray {
        val arr = JSONArray()
        for (item in activityLog) arr.put(item)
        return arr
    }

    fun stopAutomation() {
        automationStopped = true
        recordActivity("emergency_stop", "stopped", "All Android phone actions paused by owner.")
    }

    fun resumeAutomation() {
        automationStopped = false
        recordActivity("resume_automation", "active", "Permitted Android phone actions resumed.")
    }

    fun readBatteryStatus(context: Context): JSONObject {
        val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val pct = if (level >= 0 && scale > 0) (level * 100) / scale else -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        recordActivity("battery_status", "ok", "$pct% charging=$charging")

        return JSONObject()
            .put("ok", true)
            .put("batteryPercent", pct)
            .put("charging", charging)
            .put("androidSdk", android.os.Build.VERSION.SDK_INT)
            .put("manufacturer", android.os.Build.MANUFACTURER)
            .put("model", android.os.Build.MODEL)
    }

    /**
     * Lists ONLY permitted installed apps declared in AndroidManifest.xml <queries>.
     */
    fun listVisibleInstalledApps(context: Context): Result<String> {
        val pm = context.packageManager
        val installed = JSONArray()
        val seen = mutableSetOf<String>()
        for ((name, pkg) in allowedPackages) {
            if (!seen.add(pkg)) continue
            if (pm.getLaunchIntentForPackage(pkg) != null) {
                installed.put(JSONObject().put("name", name).put("packageName", pkg))
            }
        }
        recordActivity("list_installed_apps", "ok", "${installed.length()} visible apps")
        return Result.success(installed.toString())
    }

    fun returnToAsuraDashboard(context: Context): Result<String> {
        val intent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        recordActivity("return_home", "ok", "Returned to ASURA dashboard")
        return Result.success("Returned to ASURA dashboard")
    }

    fun openInstalledApp(context: Context, appName: String): Result<String> {
        val key = appName.trim().lowercase()
        val pkg = allowedPackages[key]
            ?: return Result.failure(IllegalArgumentException("App '$appName' is not in the permitted launch list."))
        val launchIntent = context.packageManager.getLaunchIntentForPackage(pkg)
            ?: return Result.failure(IllegalStateException("$appName is not installed on this device."))
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)
        recordActivity("open_app", "ok", key)
        return Result.success("Opened $appName")
    }

    /**
     * Opens the system dialer — NEVER places calls silently and NEVER records calls.
     */
    fun openDialerWithConfirmation(context: Context, phoneNumber: String): Result<String> {
        val cleaned = phoneNumber.replace(Regex("[^0-9+*#]"), "").take(20)
        val uri = if (cleaned.length >= 3) Uri.parse("tel:$cleaned") else Uri.parse("tel:")
        val dialIntent = Intent(Intent.ACTION_DIAL, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(dialIntent)
        recordActivity("place_call", "dialer_opened", if (cleaned.isNotEmpty()) "prefilled" else "empty")
        return Result.success(
            if (cleaned.isNotEmpty()) "Opened dialer for confirmation"
            else "Opened phone dialer"
        )
    }

    /**
     * Opens the default SMS composer prefilled — NEVER sends SMS secretly.
     */
    fun openSmsComposer(context: Context, phoneNumber: String, draftMessage: String): Result<String> {
        val cleaned = phoneNumber.replace(Regex("[^0-9+*#]"), "").take(20)
        val smsIntent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:$cleaned")).apply {
            if (draftMessage.isNotBlank()) {
                putExtra("sms_body", draftMessage.take(240))
            }
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(smsIntent)
            recordActivity("open_sms", "composer_opened", "User confirmation required to send")
            "Opened SMS composer for user confirmation"
        }
    }

    fun setSystemAlarm(context: Context, hour: Int, minute: Int, label: String = "ASURA Alarm"): Result<String> {
        val safeHour = hour.coerceIn(0, 23)
        val safeMin = minute.coerceIn(0, 59)
        val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
            putExtra(AlarmClock.EXTRA_HOUR, safeHour)
            putExtra(AlarmClock.EXTRA_MINUTES, safeMin)
            putExtra(AlarmClock.EXTRA_MESSAGE, label.take(60))
            putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        recordActivity("set_alarm", "ok", "$safeHour:${safeMin.toString().padStart(2, '0')}")
        return Result.success("Requested alarm for $safeHour:${safeMin.toString().padStart(2, '0')}")
    }

    fun setSystemTimer(context: Context, seconds: Int, label: String = "ASURA Timer"): Result<String> {
        val safeSeconds = seconds.coerceIn(1, 86400)
        val intent = Intent(AlarmClock.ACTION_SET_TIMER).apply {
            putExtra(AlarmClock.EXTRA_LENGTH, safeSeconds)
            putExtra(AlarmClock.EXTRA_MESSAGE, label.take(60))
            putExtra(AlarmClock.EXTRA_SKIP_UI, false)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        recordActivity("set_timer", "ok", "${safeSeconds}s")
        return Result.success("Requested timer for ${safeSeconds}s")
    }

    /**
     * Toggles rear camera torch using official CameraManager.setTorchMode API.
     */
    fun setFlashlight(context: Context, enabled: Boolean): Result<String> {
        return runCatching {
            val camMgr = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val torchId = camMgr.cameraIdList.firstOrNull { id ->
                val chars = camMgr.getCameraCharacteristics(id)
                chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            } ?: throw IllegalStateException("No flashlight hardware available on this device.")
            camMgr.setTorchMode(torchId, enabled)
            recordActivity("flashlight_toggle", "ok", if (enabled) "ON" else "OFF")
            if (enabled) "Flashlight turned ON" else "Flashlight turned OFF"
        }
    }

    fun openPermittedSettings(context: Context, section: String = "main"): Result<String> {
        val action = when (section.lowercase()) {
            "wifi", "wi-fi" -> Settings.ACTION_WIFI_SETTINGS
            "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
            "display", "brightness" -> Settings.ACTION_DISPLAY_SETTINGS
            "location", "gps" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS
            "sound", "volume" -> Settings.ACTION_SOUND_SETTINGS
            "battery" -> Settings.ACTION_BATTERY_SAVER_SETTINGS
            "accessibility" -> Settings.ACTION_ACCESSIBILITY_SETTINGS
            "app" -> Settings.ACTION_APPLICATION_DETAILS_SETTINGS
            else -> Settings.ACTION_SETTINGS
        }
        val intent = Intent(action).apply {
            if (action == Settings.ACTION_APPLICATION_DETAILS_SETTINGS) {
                data = Uri.fromParts("package", context.packageName, null)
            }
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        recordActivity("device_settings", "ok", section.lowercase())
        return Result.success("Opened system settings ($section)")
    }
}
