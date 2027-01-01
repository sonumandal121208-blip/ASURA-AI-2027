package com.asura.companion

import android.app.AlertDialog
import android.webkit.JavascriptInterface
import androidx.fragment.app.FragmentActivity
import org.json.JSONObject
import java.net.URI

/**
 * Secure WebView-to-Android bridge exposing ONLY non-secret status and
 * explicitly gated command requests to the configured ASURA HTTPS origin.
 * - Verifies exact HTTPS scheme, host, and normalized port.
 * - Blocks all phone actions while emergency Stop Automation is enabled.
 * - Requires in-app confirmation dialog for calls, SMS, and flagged sensitive actions.
 * - Never exposes API keys, Owner PINs, or session tokens through JS injection.
 */
class AsuraBridgeInterface(
    private val activity: FragmentActivity,
    private val allowedOriginUrl: String,
    private val apiClient: AsuraApiClient,
    private val getSnapshot: () -> JSONObject,
    private val onStartWakeService: () -> Unit,
    private val onStopWakeService: () -> Unit,
    private val onRequestOwnerBiometric: (onResult: (Boolean, String) -> Unit) -> Unit,
    private val onRequestScreenCapture: () -> Unit
) {
    private val allowedUri: URI? = runCatching { URI(allowedOriginUrl) }.getOrNull()
    private val allowedHost: String? = allowedUri?.host
    private val allowedPort: Int = allowedUri?.port?.takeIf { it != -1 } ?: 443

    private fun isTrustedCall(currentUrl: String?): Boolean {
        if (currentUrl.isNullOrBlank() || allowedHost.isNullOrBlank()) return false
        val uri = runCatching { URI(currentUrl) }.getOrNull() ?: return false
        val port = uri.port.takeIf { it != -1 } ?: 443
        return uri.scheme.equals("https", ignoreCase = true) &&
            uri.host.equals(allowedHost, ignoreCase = true) &&
            port == allowedPort
    }

    @JavascriptInterface
    fun getStatusJson(): String = getSnapshot().toString()

    @JavascriptInterface
    fun readBatteryJson(): String = AsuraCommandExecutor.readBatteryStatus(activity).toString()

    @JavascriptInterface
    fun executePermittedAction(actionJson: String, currentPageUrl: String?): String {
        if (!isTrustedCall(currentPageUrl)) {
            return JSONObject().put("ok", false).put("error", "Untrusted origin blocked.").toString()
        }
        val req = runCatching { JSONObject(actionJson) }.getOrNull()
            ?: return JSONObject().put("ok", false).put("error", "Invalid action payload.").toString()
        val actionType = req.optString("actionType", "")
        val target = req.optString("target", "")
        val requiresOwner = req.optBoolean("requiresOwner", false)

        if (actionType == "stop_automation") {
            AsuraCommandExecutor.stopAutomation()
            activity.runOnUiThread { onStopWakeService() }
            return JSONObject().put("ok", true).put("message", "Emergency Stop Automation activated.").toString()
        }
        if (actionType == "get_activity_log") {
            return JSONObject().put("ok", true).put("log", AsuraCommandExecutor.getActivityLogJson()).toString()
        }
        if (actionType == "resume_automation") {
            if (!apiClient.hasOwnerSession()) {
                return JSONObject().put("ok", false).put("error", "Owner authentication required to resume automation.").toString()
            }
            AsuraCommandExecutor.resumeAutomation()
            return JSONObject().put("ok", true).put("message", "Automation resumed.").toString()
        }

        if (AsuraCommandExecutor.automationStopped) {
            return JSONObject()
                .put("ok", false)
                .put("error", "Automation is paused by Emergency Stop. Owner must resume first.")
                .toString()
        }

        if (requiresOwner && !apiClient.hasOwnerSession()) {
            AsuraCommandExecutor.recordActivity(actionType, "blocked_auth", "Owner verification required")
            return JSONObject()
                .put("ok", false)
                .put("error", "Owner authentication required before executing this command.")
                .toString()
        }

        // Confirmation dialog for calls, SMS, and explicitly flagged sensitive actions
        val needsPrompt = actionType == "place_call" ||
            actionType == "open_sms" ||
            req.optBoolean("requiresConfirmation", false)

        if (needsPrompt) {
            val summary = when (actionType) {
                "place_call" -> if (target.isNotBlank()) "Open system dialer for $target? You will still confirm before dialing." else "Open the phone dialer?"
                "open_sms" -> "Open SMS composer for $target? ASURA will never send a message silently."
                else -> "Proceed with permitted action: $actionType ($target)?"
            }
            activity.runOnUiThread {
                AlertDialog.Builder(activity)
                    .setTitle("Confirm ASURA Action")
                    .setMessage(summary)
                    .setPositiveButton("Continue") { _, _ ->
                        dispatchAction(actionType, target, req)
                    }
                    .setNegativeButton("Cancel") { _, _ ->
                        AsuraCommandExecutor.recordActivity(actionType, "cancelled", "User cancelled confirmation")
                    }
                    .show()
            }
            return JSONObject().put("ok", true).put("message", "Confirmation dialog shown to user.").toString()
        }

        val outcome = dispatchAction(actionType, target, req)
        return if (outcome.isSuccess) {
            JSONObject().put("ok", true).put("message", outcome.getOrNull()).toString()
        } else {
            JSONObject().put("ok", false).put("error", outcome.exceptionOrNull()?.message ?: "Failed").toString()
        }
    }

    private fun dispatchAction(actionType: String, target: String, req: JSONObject): Result<String> {
        return when (actionType) {
            "open_app" -> AsuraCommandExecutor.openInstalledApp(activity, target)
            "place_call" -> AsuraCommandExecutor.openDialerWithConfirmation(activity, target)
            "open_sms" -> AsuraCommandExecutor.openSmsComposer(activity, target, req.optString("message", ""))
            "set_alarm" -> AsuraCommandExecutor.setSystemAlarm(
                activity,
                req.optInt("hour", 7),
                req.optInt("minute", 0),
                req.optString("label", "ASURA Alarm")
            )
            "set_timer" -> AsuraCommandExecutor.setSystemTimer(
                activity,
                req.optInt("seconds", 60),
                req.optString("label", "ASURA Timer")
            )
            "flashlight_toggle" -> AsuraCommandExecutor.setFlashlight(
                activity,
                req.optBoolean("enabled", target.equals("on", ignoreCase = true))
            )
            "list_installed_apps" -> AsuraCommandExecutor.listVisibleInstalledApps(activity)
            "return_home" -> AsuraCommandExecutor.returnToAsuraDashboard(activity)
            "device_settings" -> AsuraCommandExecutor.openPermittedSettings(activity, target)
            "start_wake_service" -> {
                activity.runOnUiThread { onStartWakeService() }
                Result.success("Wake-word service start requested")
            }
            "stop_wake_service" -> {
                activity.runOnUiThread { onStopWakeService() }
                Result.success("Wake-word service stopped")
            }
            "request_screen_capture" -> {
                activity.runOnUiThread { onRequestScreenCapture() }
                Result.success("MediaProjection prompt requested")
            }
            "stop_screen_capture" -> {
                AsuraScreenCaptureService.stopCaptureImmediately(activity)
                Result.success("Screen capture stopped immediately")
            }
            else -> Result.failure(IllegalArgumentException("Unsupported actionType: $actionType"))
        }
    }

    @JavascriptInterface
    fun requestBiometricCheck(currentPageUrl: String?): String {
        if (!isTrustedCall(currentPageUrl)) {
            return JSONObject().put("ok", false).put("error", "Untrusted origin blocked.").toString()
        }
        val cap = AsuraBiometricAuth.checkCapability(activity)
        if (cap != AsuraBiometricAuth.Capability.READY) {
            return JSONObject()
                .put("ok", false)
                .put("capability", cap.name)
                .put("error", "Android biometric prompt unavailable or not enrolled on this device.")
                .toString()
        }
        activity.runOnUiThread {
            onRequestOwnerBiometric { _, _ -> }
        }
        return JSONObject().put("ok", true).put("capability", cap.name).toString()
    }
}
