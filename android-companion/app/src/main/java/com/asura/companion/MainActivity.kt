package com.asura.companion

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import org.json.JSONObject
import java.net.URI

/**
 * Entry Activity for the ASURA native Android app.
 * Uses Jetpack Compose + SplashScreen to host the existing HTTPS ASURA web dashboard
 * alongside official Android permissions, Foreground Microphone Service, BiometricPrompt,
 * defensive Self-Protection Mode, and consented MediaProjection.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var apiClient: AsuraApiClient
    private lateinit var webView: WebView
    private lateinit var cameraVisionManager: AsuraCameraVisionManager
    private var selfProtectionLocked = false
    private var isOriginalForm = false
    private val showOnboarding = mutableStateOf(false)
    private val cameraPreviewOpen = mutableStateOf(false)
    private val uiState = mutableStateOf(
        AsuraNativeUiState(
            baseUrlConfigured = false,
            isOriginalForm = false,
            selectedVoiceLabel = "Aoede (Warm)",
            micGranted = false,
            cameraGranted = false,
            locationGranted = false,
            notificationsGranted = false,
            wakeServiceRunning = false,
            ownerVerified = false,
            selfProtectionLocked = false
        )
    )

    private val micPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val micOk = grants[Manifest.permission.RECORD_AUDIO] == true
        if (micOk) {
            startWakeWordService()
        } else {
            Toast.makeText(this, "Microphone permission denied.", Toast.LENGTH_SHORT).show()
        }
        refreshNativeState()
    }

    private val cameraPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (!granted) {
            Toast.makeText(this, "Camera permission denied.", Toast.LENGTH_SHORT).show()
        }
        refreshNativeState()
    }

    private val locationPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val ok = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (!ok) {
            Toast.makeText(this, "Location permission denied.", Toast.LENGTH_SHORT).show()
        }
        refreshNativeState()
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val svcIntent = Intent(this, AsuraScreenCaptureService::class.java).apply {
                putExtra(AsuraScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(AsuraScreenCaptureService.EXTRA_RESULT_DATA, result.data)
            }
            try {
                ContextCompat.startForegroundService(this, svcIntent)
            } catch (_: Exception) {
                Toast.makeText(this, "Screen capture could not start in current Android state.", Toast.LENGTH_SHORT).show()
            }
        }
        refreshNativeState()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        apiClient = AsuraApiClient(BuildConfig.ASURA_BASE_URL)
        cameraVisionManager = AsuraCameraVisionManager(this) { _, _ ->
            if (::webView.isInitialized) refreshNativeState()
        }
        webView = WebView(this)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = true
        }

        val allowedOrigin = apiClient.allowedOrigin()
        val allowedUri = runCatching { URI(allowedOrigin) }.getOrNull()
        val allowedHost = allowedUri?.host
        val allowedPort = allowedUri?.port?.takeIf { it != -1 } ?: 443

        fun isAllowedHttps(url: Uri?): Boolean {
            if (url == null || allowedHost.isNullOrBlank()) return false
            val port = url.port.takeIf { it != -1 } ?: 443
            return url.scheme.equals("https", ignoreCase = true) &&
                url.host.equals(allowedHost, ignoreCase = true) &&
                port == allowedPort
        }

        val bridge = AsuraBridgeInterface(
            activity = this,
            allowedOriginUrl = allowedOrigin,
            apiClient = apiClient,
            getSnapshot = ::buildStatusSnapshot,
            onStartWakeService = {
                if (selfProtectionLocked) {
                    Toast.makeText(this, "Unlock Self-Protection Mode first.", Toast.LENGTH_SHORT).show()
                } else {
                    requestMicAndStartWakeService()
                }
            },
            onStopWakeService = ::stopWakeWordService,
            onRequestOwnerBiometric = { cb ->
                AsuraBiometricAuth.authenticateOwner(
                    activity = this,
                    onSuccess = {
                        selfProtectionLocked = false
                        refreshNativeState()
                        cb(true, "Verified")
                    },
                    onError = { err -> cb(false, err) }
                )
            },
            onRequestScreenCapture = {
                if (selfProtectionLocked) {
                    Toast.makeText(this, "Self-Protection Mode blocks screen sharing.", Toast.LENGTH_SHORT).show()
                } else {
                    requestConsentedScreenCapture()
                }
            }
        )

        webView.addJavascriptInterface(bridge, "AsuraAndroidBridge")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null || !isAllowedHttps(request.origin) || selfProtectionLocked) {
                    request?.deny()
                    return
                }
                val grantable = mutableListOf<String>()
                for (res in request.resources) {
                    if (res == PermissionRequest.RESOURCE_AUDIO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    ) {
                        grantable.add(res)
                    } else if (res == PermissionRequest.RESOURCE_VIDEO_CAPTURE &&
                        ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                    ) {
                        grantable.add(res)
                    }
                }
                if (grantable.isNotEmpty()) {
                    request.grant(grantable.toTypedArray())
                } else {
                    request.deny()
                }
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return true
                return if (isAllowedHttps(url)) {
                    false
                } else {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    true
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                refreshNativeState()
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        if (apiClient.isConfigured()) {
            webView.loadUrl(allowedOrigin)
        }

        val prefs = getSharedPreferences("asura_prefs", MODE_PRIVATE)
        showOnboarding.value = !prefs.getBoolean("onboarding_completed", false)

        refreshNativeState()
        setContent {
            if (showOnboarding.value) {
                AsuraOnboardingScreen(
                    baseUrlConfigured = uiState.value.baseUrlConfigured,
                    onSetupOwnerAuth = {
                        AsuraBiometricAuth.authenticateOwner(
                            activity = this,
                            onSuccess = {
                                selfProtectionLocked = false
                                refreshNativeState()
                                Toast.makeText(this, "Device owner authentication verified.", Toast.LENGTH_SHORT).show()
                            },
                            onError = { err ->
                                Toast.makeText(this, err, Toast.LENGTH_SHORT).show()
                            }
                        )
                    },
                    onComplete = {
                        prefs.edit().putBoolean("onboarding_completed", true).apply()
                        showOnboarding.value = false
                    }
                )
            } else {
                AsuraComposeShell(
                    state = uiState.value,
                    webView = webView,
                onToggleMode = {
                    isOriginalForm = !isOriginalForm
                    refreshNativeState()
                },
                onToggleMicService = {
                    if (AsuraWakeWordService.isRunning) stopWakeWordService()
                    else if (!selfProtectionLocked) requestMicAndStartWakeService()
                    else Toast.makeText(this, "Unlock Self-Protection Mode first.", Toast.LENGTH_SHORT).show()
                },
                onRequestCameraPerm = {
                    cameraPermLauncher.launch(Manifest.permission.CAMERA)
                },
                onRequestLocationPerm = {
                    locationPermLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        )
                    )
                },
                onRequestOwnerAuth = {
                    AsuraBiometricAuth.authenticateOwner(
                        activity = this,
                        onSuccess = {
                            selfProtectionLocked = false
                            refreshNativeState()
                            Toast.makeText(this, "Owner verified.", Toast.LENGTH_SHORT).show()
                        },
                        onError = { err ->
                            Toast.makeText(this, err, Toast.LENGTH_SHORT).show()
                        }
                    )
                },
                onToggleSelfProtection = {
                    if (!selfProtectionLocked) {
                        selfProtectionLocked = true
                        cameraPreviewOpen.value = false
                        stopWakeWordService()
                        AsuraScreenCaptureService.stopCaptureImmediately(this)
                        Toast.makeText(this, "Self-Protection Mode enabled.", Toast.LENGTH_SHORT).show()
                        refreshNativeState()
                    } else {
                        AsuraBiometricAuth.authenticateOwner(
                            activity = this,
                            title = "Unlock Self-Protection Mode",
                            subtitle = "Owner verification required",
                            onSuccess = {
                                selfProtectionLocked = false
                                refreshNativeState()
                            },
                            onError = { err ->
                                Toast.makeText(this, err, Toast.LENGTH_SHORT).show()
                            }
                        )
                    }
                },
                onToggleAutomationStop = {
                    if (!AsuraCommandExecutor.automationStopped) {
                        AsuraCommandExecutor.stopAutomation()
                        cameraPreviewOpen.value = false
                        stopWakeWordService()
                        AsuraScreenCaptureService.stopCaptureImmediately(this)
                        Toast.makeText(this, "Emergency Stop Automation activated.", Toast.LENGTH_SHORT).show()
                        refreshNativeState()
                    } else {
                        AsuraBiometricAuth.authenticateOwner(
                            activity = this,
                            title = "Resume ASURA Automation",
                            subtitle = "Owner verification required",
                            onSuccess = {
                                AsuraCommandExecutor.resumeAutomation()
                                refreshNativeState()
                                Toast.makeText(this, "Automation resumed.", Toast.LENGTH_SHORT).show()
                            },
                            onError = { err ->
                                Toast.makeText(this, err, Toast.LENGTH_SHORT).show()
                            }
                        )
                    }
                },
                onOpenCameraPreview = {
                    if (selfProtectionLocked) {
                        Toast.makeText(this, "Unlock Self-Protection Mode first.", Toast.LENGTH_SHORT).show()
                    } else if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        cameraPreviewOpen.value = true
                    } else {
                        cameraPermLauncher.launch(Manifest.permission.CAMERA)
                    }
                },
                onStopScreenSharing = {
                    AsuraScreenCaptureService.stopCaptureImmediately(this)
                    refreshNativeState()
                }
            )
            if (cameraPreviewOpen.value) {
                AsuraCameraPreviewDialog(
                    visionManager = cameraVisionManager,
                    onFrameCaptured = { _ ->
                        // Frame stays in memory only; never saved to disk or auto-uploaded. Backend upload requires device testing.
                        Toast.makeText(this, "Frame captured in memory only (not saved or uploaded).", Toast.LENGTH_SHORT).show()
                    },
                    onClose = {
                        cameraPreviewOpen.value = false
                        refreshNativeState()
                    }
                )
            }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            refreshNativeState()
        }
    }

    private fun refreshNativeState() {
        val micGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val camGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        val locGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else true

        uiState.value = AsuraNativeUiState(
            baseUrlConfigured = apiClient.isConfigured(),
            isOriginalForm = isOriginalForm,
            selectedVoiceLabel = if (isOriginalForm) "Fenrir (Deep)" else "Aoede (Warm)",
            micGranted = micGranted,
            cameraGranted = camGranted,
            locationGranted = locGranted,
            notificationsGranted = notifGranted,
            wakeServiceRunning = AsuraWakeWordService.isRunning,
            ownerVerified = apiClient.hasOwnerSession(),
            selfProtectionLocked = selfProtectionLocked,
            automationStopped = AsuraCommandExecutor.automationStopped,
            cameraActive = cameraVisionManager.isCameraActive,
            screenSharingActive = AsuraScreenCaptureService.isActive
        )
        pushStatusToWeb()
    }

    private fun buildStatusSnapshot(): JSONObject {
        val s = uiState.value
        val powerMgr = getSystemService(POWER_SERVICE) as PowerManager
        val batteryUnrestricted = powerMgr.isIgnoringBatteryOptimizations(packageName)

        return JSONObject()
            .put("connected", true)
            .put("platform", "android")
            .put("appVersion", BuildConfig.VERSION_NAME)
            .put("androidSdk", Build.VERSION.SDK_INT)
            .put("micPermission", if (s.micGranted) "granted" else "prompt")
            .put("cameraPermission", if (s.cameraGranted) "granted" else "prompt")
            .put("locationPermission", if (s.locationGranted) "granted" else "prompt")
            .put("notificationsPermission", if (s.notificationsGranted) "granted" else "prompt")
            .put("wakeWordServiceActive", AsuraWakeWordService.isRunning)
            .put("wakeEngineBundled", AsuraWakeWordService.wakeEngineIntegrated)
            .put("screenSharingActive", AsuraScreenCaptureService.isActive)
            .put("accessibilityEnabled", AsuraAccessibilityService.isEnabledByUser)
            .put("biometricCapability", AsuraBiometricAuth.checkCapability(this).name)
            .put("batteryOptimizationIgnored", batteryUnrestricted)
            .put("selfProtectionLocked", selfProtectionLocked)
            .put("automationStopped", AsuraCommandExecutor.automationStopped)
            .put("assistantMode", if (isOriginalForm) "original" else "normal")
            .put("ownerVerified", apiClient.hasOwnerSession())
    }

    private fun pushStatusToWeb() {
        val json = buildStatusSnapshot().toString()
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('asura-android-status',{detail:$json}));",
                null
            )
        }
    }

    private fun requestMicAndStartWakeService() {
        val needed = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        micPermLauncher.launch(needed.toTypedArray())
    }

    private fun startWakeWordService() {
        val svcIntent = Intent(this, AsuraWakeWordService::class.java).apply {
            action = AsuraWakeWordService.ACTION_START
        }
        try {
            ContextCompat.startForegroundService(this, svcIntent)
        } catch (_: Exception) {
            Toast.makeText(this, "Foreground mic service unavailable right now.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun stopWakeWordService() {
        val svcIntent = Intent(this, AsuraWakeWordService::class.java).apply {
            action = AsuraWakeWordService.ACTION_STOP
        }
        startService(svcIntent)
        refreshNativeState()
    }

    @Suppress("unused")
    private fun requestIgnoreBatteryOptimizations() {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:$packageName")
        }
        startActivity(intent)
    }

    private fun requestConsentedScreenCapture() {
        val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        screenCaptureLauncher.launch(mgr.createScreenCaptureIntent())
    }
}
