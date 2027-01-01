package com.asura.companion

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Android BiometricPrompt wrapper for owner verification.
 * Always pairs with the server-verified ASURA Owner PIN token —
 * never bypasses the OS lock screen or acts as an insecure mock.
 */
object AsuraBiometricAuth {

    enum class Capability {
        READY,
        NOT_ENROLLED,
        UNAVAILABLE
    }

    fun checkCapability(activity: FragmentActivity): Capability {
        val manager = BiometricManager.from(activity)
        val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
            BiometricManager.Authenticators.DEVICE_CREDENTIAL
        return when (manager.canAuthenticate(authenticators)) {
            BiometricManager.BIOMETRIC_SUCCESS -> Capability.READY
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> Capability.NOT_ENROLLED
            else -> Capability.UNAVAILABLE
        }
    }

    fun authenticateOwner(
        activity: FragmentActivity,
        title: String = "Confirm ASURA Owner Identity",
        subtitle: String = "Required for sensitive or administrator phone actions",
        onSuccess: () -> Unit,
        onError: (String) -> Unit
    ) {
        val executor = ContextCompat.getMainExecutor(activity)
        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    onSuccess()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onError(errString.toString())
                }

                override fun onAuthenticationFailed() {
                    // System prompt stays open until user retries or cancels
                }
            }
        )

        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG or
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build()

        prompt.authenticate(info)
    }
}
