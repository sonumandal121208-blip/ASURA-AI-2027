package com.asura.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat

/**
 * Consent-based DHANUK Face Recognition & Dual-Auth Scaffold.
 *
 * IMPORTANT HONESTY & PRIVACY NOTICE:
 * - Permanent owner identity: DHANUK (Creator, Master and Administrator — ASURA'S BOSS).
 * - Requires explicit runtime CAMERA permission and user tap before opening CameraX.
 * - NEVER enables secret camera monitoring or saves raw face photos to disk.
 * - This module defines the secure contract for integrating an on-device face-embedding SDK
 *   (e.g., Google ML Kit Face Detection + TensorFlow Lite MobileFaceNet/FaceNet).
 * - Until a real on-device embedding model is bundled and tested on physical hardware,
 *   [embeddingModelBundled] MUST remain `false` and verification MUST fall back to
 *   [AsuraBiometricAuth] (BiometricPrompt) or server-verified Owner PIN.
 */
object AsuraFaceEnrollManager {

    const val OWNER_NAME = "DHANUK"
    const val OWNER_ROLE = "Creator, Master and Administrator"
    const val OWNER_TITLE = "ASURA'S BOSS"

    // Set to true ONLY after bundling & verifying a real on-device face embedding model.
    const val embeddingModelBundled = false

    enum class Status {
        MODEL_NOT_BUNDLED,
        CAMERA_PERMISSION_REQUIRED,
        READY_FOR_ENROLLMENT,
        VERIFICATION_FALLBACK_REQUIRED
    }

    fun checkStatus(context: Context): Status {
        val hasCamera = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasCamera) return Status.CAMERA_PERMISSION_REQUIRED
        if (!embeddingModelBundled) return Status.MODEL_NOT_BUNDLED
        return Status.READY_FOR_ENROLLMENT
    }

    /**
     * Never returns fake positive matches when no embedding SDK is bundled.
     */
    fun requireHardwareFallbackReason(context: Context): String {
        return when (checkStatus(context)) {
            Status.CAMERA_PERMISSION_REQUIRED ->
                "Camera permission is required for explicit DHANUK face enrollment."
            Status.MODEL_NOT_BUNDLED ->
                "On-device face embedding SDK (ML Kit / MobileFaceNet) is not bundled yet. Use BiometricPrompt or Owner PIN."
            Status.READY_FOR_ENROLLMENT ->
                "Ready for consented DHANUK face enrollment."
            Status.VERIFICATION_FALLBACK_REQUIRED ->
                "Face match confidence insufficient. Use BiometricPrompt or Owner PIN."
        }
    }
}
