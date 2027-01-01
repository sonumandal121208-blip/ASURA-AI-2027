package com.asura.companion

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * First-launch onboarding for ASURA Android Companion.
 * - Explains privacy before any permission is ever requested.
 * - Never requests Microphone, Camera, Location, or Notifications automatically at startup.
 * - Never stores secrets, PINs, or tokens; only a local boolean marks onboarding completed.
 */
@Composable
fun AsuraOnboardingScreen(
    baseUrlConfigured: Boolean,
    onSetupOwnerAuth: () -> Unit,
    onComplete: () -> Unit
) {
    val bgDark = Color(0xFF050509)
    val cardBg = Color(0xFF0C1020)
    val accent = Color(0xFF00D4FF)
    val borderCol = Color(0xFF1E293B)

    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = accent,
            background = bgDark,
            surface = cardBg
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(bgDark)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(
                    imageVector = Icons.Default.Shield,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(30.dp)
                )
                Column {
                    Text(
                        text = "Welcome to ASURA",
                        color = Color.White,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Privacy-first companion · Android v${BuildConfig.VERSION_NAME}",
                        color = Color(0xFF94A3B8),
                        fontSize = 12.sp
                    )
                }
            }

            Surface(
                color = cardBg,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, borderCol, RoundedCornerShape(14.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "Permissions are requested only when needed",
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    PrivacyRow(
                        icon = Icons.Default.Mic,
                        title = "Microphone",
                        detail = "Used only when you tap voice input or explicitly start the visible microphone service. Unrestricted background listening is never enabled."
                    )
                    PrivacyRow(
                        icon = Icons.Default.CameraAlt,
                        title = "Camera",
                        detail = "Used only for single-frame visual analysis when you open Camera Vision. Images are not saved to disk."
                    )
                    PrivacyRow(
                        icon = Icons.Default.LocationOn,
                        title = "Location",
                        detail = "Optional. Used only when you ask for local GPS intelligence features."
                    )
                    PrivacyRow(
                        icon = Icons.Default.Notifications,
                        title = "Notifications",
                        detail = "Used on Android 13+ to display the mandatory active microphone indicator and user-requested reminders."
                    )
                }
            }

            Surface(
                color = cardBg,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, borderCol, RoundedCornerShape(14.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(
                            imageVector = Icons.Default.Fingerprint,
                            contentDescription = null,
                            tint = Color(0xFF34D399),
                            modifier = Modifier.size(20.dp)
                        )
                        Text(
                            text = "Owner Authentication & Security",
                            color = Color.White,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                    Text(
                        text = "All API keys and Owner PIN verification stay on your HTTPS backend — nothing secret is stored in this APK. Sensitive actions require Owner PIN or device BiometricPrompt, and defensive Self-Protection Mode can lock mic and screen capture instantly.",
                        color = Color(0xFFCBD5E1),
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )
                    if (!baseUrlConfigured) {
                        Text(
                            text = "Heads up: ASURA_BASE_URL is not configured in this build yet. Set it to your deployed HTTPS origin in gradle.properties before rebuilding.",
                            color = Color(0xFFFBBF24),
                            fontSize = 11.sp
                        )
                    }
                    OutlinedButton(
                        onClick = onSetupOwnerAuth,
                        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text("Test Device Biometric / Lock Screen Auth", color = accent, fontSize = 12.sp)
                    }
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            Button(
                onClick = onComplete,
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = accent,
                    contentColor = Color(0xFF041018)
                ),
                modifier = Modifier.fillMaxWidth().height(48.dp)
            ) {
                Text("Enter ASURA Dashboard", fontWeight = FontWeight.Bold, fontSize = 14.sp)
            }
            Text(
                text = "You can continue without granting optional permissions and adjust them anytime in Android Settings.",
                color = Color(0xFF64748B),
                fontSize = 11.sp
            )
        }
    }
}

@Composable
private fun PrivacyRow(
    icon: ImageVector,
    title: String,
    detail: String
) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = Color(0xFF00D4FF),
            modifier = Modifier.size(18.dp).padding(top = 2.dp)
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(text = detail, color = Color(0xFF94A3B8), fontSize = 11.sp, lineHeight = 15.sp)
        }
    }
}
