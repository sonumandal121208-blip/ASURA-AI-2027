package com.asura.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.os.BatteryManager
import android.util.Base64
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream

/**
 * ASURA AI — Phase 8 Native Camera Vision Manager (Permission-Gated).
 *
 * Security & Battery Design:
 * - Never activates camera without explicit Android CAMERA permission + user tap.
 * - Supports explicit front ("front" / LENS_FACING_FRONT) and rear ("rear" / LENS_FACING_BACK) selection.
 * - Clearly signals active camera state via [onCameraStateChanged].
 * - Real-time throttled analysis defaults OFF and pauses automatically below 15% battery
 *   or when interval < 3000 ms to protect device battery and thermal budget.
 * - STATUS: Prepared Kotlin module ready for Android Studio + CameraX wiring; NOT tested on
 *   a physical Android device in this web preview environment.
 */
class AsuraCameraVisionManager(
    private val context: Context,
    private val onCameraStateChanged: (active: Boolean, lensFacing: String) -> Unit
) {
    enum class Lens { FRONT, REAR }

    @Volatile
    var isCameraActive: Boolean = false
        private set

    @Volatile
    var currentLens: Lens = Lens.REAR
        private set

    @Volatile
    var lastFrameTimestampMs: Long = 0L
        private set

    private val minRealtimeIntervalMs = 3_000L
    private val lowBatteryThresholdPct = 15

    fun hasCameraPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun selectLens(facing: String): Lens {
        currentLens = if (facing.equals("front", ignoreCase = true)) Lens.FRONT else Lens.REAR
        return currentLens
    }

    fun getBatteryPercent(): Int {
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager ?: return 100
        return bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
    }

    /**
     * Checks whether a consented real-time frame is permitted to run right now
     * based on CAMERA permission, battery safety threshold, and throttle interval.
     */
    fun canProcessRealtimeFrame(nowMs: Long = System.currentTimeMillis()): Pair<Boolean, String> {
        if (!hasCameraPermission()) return Pair(false, "CAMERA permission not granted.")
        if (!isCameraActive) return Pair(false, "Camera is not active.")
        val batteryPct = getBatteryPercent()
        if (batteryPct in 1 until lowBatteryThresholdPct) {
            return Pair(false, "Real-time vision paused to conserve low battery ($batteryPct%).")
        }
        if (nowMs - lastFrameTimestampMs < minRealtimeIntervalMs) {
            return Pair(false, "Throttled for battery/performance safety.")
        }
        return Pair(true, "Ready for consented frame analysis.")
    }

    /**
     * Marks camera active ONLY when runtime CAMERA permission is verified.
     * Actual CameraX Preview/ImageCapture binding executes inside MainActivity LifecycleOwner.
     */
    fun markCameraOpened(lens: Lens = currentLens): Result<String> {
        if (!hasCameraPermission()) {
            return Result.failure(SecurityException("Explicit Android CAMERA permission is required."))
        }
        currentLens = lens
        isCameraActive = true
        onCameraStateChanged(true, lens.name.lowercase())
        return Result.success("Camera active (${lens.name.lowercase()}). Indicator visible.")
    }

    fun markCameraClosed() {
        isCameraActive = false
        onCameraStateChanged(false, currentLens.name.lowercase())
    }

    /**
     * Resizes and compresses a single user-approved JPEG byte array (max 720px wide, q=70)
     * for low-bandwidth server vision analysis without storing images to disk.
     */
    fun encodeConsentedFrameToDataUrl(rawJpegBytes: ByteArray, rotationDegrees: Float = 0f): Result<String> {
        if (!hasCameraPermission()) {
            return Result.failure(SecurityException("CAMERA permission required."))
        }
        return runCatching {
            val decoded = BitmapFactory.decodeByteArray(rawJpegBytes, 0, rawJpegBytes.size)
                ?: throw IllegalArgumentException("Could not decode camera frame.")

            val rotated = if (rotationDegrees != 0f) {
                val matrix = Matrix().apply { postRotate(rotationDegrees) }
                Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
                    .also { if (it != decoded) decoded.recycle() }
            } else {
                decoded
            }

            val maxW = 720
            val scaled = if (rotated.width > maxW) {
                val h = (rotated.height * maxW) / rotated.width.coerceAtLeast(1)
                Bitmap.createScaledBitmap(rotated, maxW, h, true)
                    .also { if (it != rotated) rotated.recycle() }
            } else {
                rotated
            }

            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 70, out)
            scaled.recycle()

            lastFrameTimestampMs = System.currentTimeMillis()
            val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            "data:image/jpeg;base64,$b64"
        }
    }
}
