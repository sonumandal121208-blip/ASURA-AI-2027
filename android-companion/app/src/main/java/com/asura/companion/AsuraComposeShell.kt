package com.asura.companion

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import android.webkit.WebView

data class AsuraNativeUiState(
    val baseUrlConfigured: Boolean,
    val isOriginalForm: Boolean,
    val selectedVoiceLabel: String,
    val micGranted: Boolean,
    val cameraGranted: Boolean,
    val locationGranted: Boolean,
    val notificationsGranted: Boolean,
    val wakeServiceRunning: Boolean,
    val ownerVerified: Boolean,
    val selfProtectionLocked: Boolean,
    val automationStopped: Boolean = false,
    val cameraActive: Boolean = false,
    val screenSharingActive: Boolean = false
)

/**
 * Jetpack Compose Material 3 native companion shell hosting the HTTPS ASURA WebView
 * plus transparent privacy, permission, persona mode, and defensive Self-Protection controls.
 */
@Composable
fun AsuraComposeShell(
    state: AsuraNativeUiState,
    webView: WebView,
    onToggleMode: () -> Unit,
    onToggleMicService: () -> Unit,
    onRequestCameraPerm: () -> Unit,
    onRequestLocationPerm: () -> Unit,
    onRequestOwnerAuth: () -> Unit,
    onToggleSelfProtection: () -> Unit,
    onToggleAutomationStop: () -> Unit,
    onOpenCameraPreview: () -> Unit,
    onStopScreenSharing: () -> Unit
) {
    var controlsExpanded by remember { mutableStateOf(false) }
    var pendingPrivacyPrompt by remember { mutableStateOf<String?>(null) }

    val accent = if (state.isOriginalForm) Color(0xFFEF4444) else Color(0xFF00D4FF)
    val bgDark = Color(0xFF050509)
    val barBg = if (state.isOriginalForm) Color(0xFF14070A) else Color(0xFF090C16)

    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = accent,
            background = bgDark,
            surface = barBg
        )
    ) {
        if (pendingPrivacyPrompt != null) {
            val kind = pendingPrivacyPrompt!!
            val title = when (kind) {
                "mic" -> "Microphone Privacy"
                "camera" -> "Camera Privacy"
                else -> "Location Privacy"
            }
            val body = when (kind) {
                "mic" -> "ASURA uses the microphone only while you actively speak or start the visible foreground service. Unrestricted background listening is never active, and you can stop the mic anytime from the notification."
                "camera" -> "ASURA uses the camera only for single-frame visual inspection when you trigger Camera Vision. Frames are not stored to disk."
                else -> "ASURA uses location only for optional GPS intelligence features you request. You can skip this permission and still use chat, voice, and other modules."
            }
            androidx.compose.material3.AlertDialog(
                onDismissRequest = { pendingPrivacyPrompt = null },
                title = { Text(title, color = Color.White, fontWeight = FontWeight.Bold) },
                text = { Text(body, color = Color(0xFFCBD5E1), fontSize = 13.sp) },
                confirmButton = {
                    Button(
                        onClick = {
                            pendingPrivacyPrompt = null
                            when (kind) {
                                "mic" -> onToggleMicService()
                                "camera" -> onRequestCameraPerm()
                                "location" -> onRequestLocationPerm()
                            }
                        }
                    ) { Text("Continue") }
                },
                dismissButton = {
                    androidx.compose.material3.TextButton(
                        onClick = { pendingPrivacyPrompt = null }
                    ) { Text("Not Now") }
                },
                containerColor = Color(0xFF0C1020)
            )
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(bgDark)
        ) {
            // Compact Native Privacy, Mode & Self-Protection Bar
            Surface(color = barBg, tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = if (state.isOriginalForm) "ASURA · Original Form" else "ASURA · Normal Mode",
                                color = Color.White,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "${state.selectedVoiceLabel} · ${if (state.selfProtectionLocked) "Protected Lock" else if (state.ownerVerified) "Owner Verified" else "Guest Mode"}",
                                color = if (state.selfProtectionLocked) Color(0xFFFCA5A5) else Color(0xFF94A3B8),
                                fontSize = 11.sp
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = {
                                if (!state.wakeServiceRunning && !state.micGranted) {
                                    pendingPrivacyPrompt = "mic"
                                } else {
                                    onToggleMicService()
                                }
                            }) {
                                Icon(
                                    imageVector = if (state.wakeServiceRunning) Icons.Default.Mic else Icons.Default.MicOff,
                                    contentDescription = if (state.wakeServiceRunning) "Stop microphone service" else "Start microphone service",
                                    tint = if (state.wakeServiceRunning) Color(0xFF34D399) else Color(0xFF94A3B8),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            IconButton(onClick = onToggleSelfProtection) {
                                Icon(
                                    imageVector = if (state.selfProtectionLocked) Icons.Default.Lock else Icons.Default.Shield,
                                    contentDescription = "Toggle defensive Self-Protection Mode",
                                    tint = if (state.selfProtectionLocked) Color(0xFFF87171) else accent,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            IconButton(onClick = { controlsExpanded = !controlsExpanded }) {
                                Icon(
                                    imageVector = Icons.Default.Tune,
                                    contentDescription = "Native Android controls",
                                    tint = accent,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }

                    if (controlsExpanded) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            NativeChipButton(
                                label = if (state.isOriginalForm) "Normal" else "Original",
                                accent = accent,
                                onClick = onToggleMode,
                                modifier = Modifier.weight(1f)
                            )
                            NativeChipButton(
                                label = if (state.ownerVerified) "Verified" else "Owner Auth",
                                accent = if (state.ownerVerified) Color(0xFF34D399) else accent,
                                onClick = onRequestOwnerAuth,
                                icon = Icons.Default.Fingerprint,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            NativeChipButton(
                                label = if (state.cameraGranted) "Camera OK" else "Camera",
                                accent = if (state.cameraGranted) Color(0xFF34D399) else Color(0xFFFBBF24),
                                onClick = {
                                    if (!state.cameraGranted) pendingPrivacyPrompt = "camera"
                                    else onRequestCameraPerm()
                                },
                                icon = Icons.Default.CameraAlt,
                                modifier = Modifier.weight(1f)
                            )
                            NativeChipButton(
                                label = if (state.locationGranted) "GPS OK" else "Location",
                                accent = if (state.locationGranted) Color(0xFF34D399) else Color(0xFFFBBF24),
                                onClick = {
                                    if (!state.locationGranted) pendingPrivacyPrompt = "location"
                                    else onRequestLocationPerm()
                                },
                                icon = Icons.Default.LocationOn,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            NativeChipButton(
                                label = "CameraX Preview",
                                accent = if (state.cameraGranted) Color(0xFF00D4FF) else Color(0xFFFBBF24),
                                onClick = {
                                    if (!state.cameraGranted) pendingPrivacyPrompt = "camera"
                                    else onOpenCameraPreview()
                                },
                                icon = Icons.Default.CameraAlt,
                                modifier = Modifier.weight(1f)
                            )
                            NativeChipButton(
                                label = if (state.automationStopped) "Resume" else "Stop Auto",
                                accent = if (state.automationStopped) Color(0xFF34D399) else Color(0xFFEF4444),
                                onClick = onToggleAutomationStop,
                                icon = if (state.automationStopped) Icons.Default.Shield else Icons.Default.Lock,
                                modifier = Modifier.weight(1f)
                            )
                        }
                        Text(
                            text = "Note: Unrestricted background listening is not active. Wake-word service requires a visible notification and on-device model.",
                            color = Color(0xFF94A3B8),
                            fontSize = 10.sp,
                            modifier = Modifier.padding(top = 6.dp)
                        )
                    }
                    if (state.screenSharingActive || state.cameraActive) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = listOfNotNull(
                                    if (state.cameraActive) "CAMERA ON" else null,
                                    if (state.screenSharingActive) "SCREEN SHARING ON" else null
                                ).joinToString(" · "),
                                color = Color(0xFFFCA5A5),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold
                            )
                            if (state.screenSharingActive) {
                                androidx.compose.material3.TextButton(onClick = onStopScreenSharing) {
                                    Text("Stop Screen Sharing", color = Color(0xFFFCA5A5), fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }

            // Main HTTPS Web Dashboard Viewport
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (state.baseUrlConfigured) {
                    AndroidView(
                        factory = { webView },
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "ASURA HTTPS Origin Not Configured",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp
                        )
                        Text(
                            text = "Copy gradle.properties.example to gradle.properties and set ASURA_BASE_URL to your deployed HTTPS URL before building.",
                            color = Color(0xFF94A3B8),
                            fontSize = 12.sp,
                            modifier = Modifier.padding(top = 8.dp)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NativeChipButton(
    label: String,
    accent: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null
) {
    Button(
        onClick = onClick,
        shape = RoundedCornerShape(10.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = accent.copy(alpha = 0.16f),
            contentColor = Color.White
        ),
        modifier = modifier.border(1.dp, accent.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
    ) {
        if (icon != null) {
            Icon(imageVector = icon, contentDescription = null, modifier = Modifier.size(14.dp))
        }
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = if (icon != null) 4.dp else 0.dp)
        )
    }
}
