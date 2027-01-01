package com.asura.companion

import android.content.Context
import android.util.Log
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.nio.ByteBuffer

/**
 * Consented live CameraX preview & single-frame capture overlay.
 * - Mounted ONLY after runtime CAMERA permission is granted and the user taps Camera Vision.
 * - Displays an unmistakable "CAMERA ON" badge at all times while bound.
 * - Supports front/rear lens switching and immediate stop (unbindAll() on dispose).
 * - Never saves images to disk or uploads without user tap.
 */
@Composable
fun AsuraCameraPreviewDialog(
    visionManager: AsuraCameraVisionManager,
    onFrameCaptured: (dataUrl: String) -> Unit,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var useFront by remember { mutableStateOf(visionManager.currentLens == AsuraCameraVisionManager.Lens.FRONT) }
    var statusText by remember { mutableStateOf("Tap Capture to analyze one frame.") }
    var capturing by remember { mutableStateOf(false) }

    val previewView = remember { PreviewView(context) }
    val imageCapture = remember {
        ImageCapture.Builder()
            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
            .build()
    }

    DisposableEffect(useFront, lifecycleOwner) {
        val future = ProcessCameraProvider.getInstance(context)
        val executor = ContextCompat.getMainExecutor(context)
        var boundProvider: ProcessCameraProvider? = null

        future.addListener({
            runCatching {
                val provider = future.get()
                boundProvider = provider
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                val selector = if (useFront) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                provider.unbindAll()
                provider.bindToLifecycle(lifecycleOwner, selector, preview, imageCapture)
                visionManager.markCameraOpened(
                    if (useFront) AsuraCameraVisionManager.Lens.FRONT else AsuraCameraVisionManager.Lens.REAR
                )
            }.onFailure { err ->
                Log.w("AsuraCameraX", "Camera bind failed", err)
                statusText = err.message ?: "Camera unavailable on this device."
            }
        }, executor)

        onDispose {
            boundProvider?.unbindAll()
            visionManager.markCameraClosed()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF050509))
    ) {
        AndroidView(
            factory = { previewView },
            modifier = Modifier.fillMaxSize()
        )

        // Unmistakable CAMERA ON indicator bar
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .background(Color(0xCC050509))
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .background(Color(0xFFEF4444), CircleShape)
                )
                Text(
                    text = "CAMERA ON · ${if (useFront) "Front" else "Rear"}",
                    color = Color.White,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
            }
            OutlinedButton(
                onClick = onClose,
                shape = RoundedCornerShape(10.dp)
            ) {
                Icon(Icons.Default.Close, contentDescription = "Stop camera", tint = Color.White, modifier = Modifier.size(16.dp))
                Text("Stop", color = Color.White, fontSize = 12.sp, modifier = Modifier.padding(start = 4.dp))
            }
        }

        // Bottom capture & lens switch controls
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(Color(0xDD050509))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(text = statusText, color = Color(0xFFCBD5E1), fontSize = 12.sp)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = { useFront = !useFront },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).border(1.dp, Color(0xFF334155), RoundedCornerShape(12.dp))
                ) {
                    Icon(Icons.Default.Cameraswitch, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    Text("Switch", color = Color.White, fontSize = 12.sp, modifier = Modifier.padding(start = 6.dp))
                }
                Button(
                    enabled = !capturing,
                    onClick = {
                        capturing = true
                        statusText = "Capturing single frame..."
                        captureOneJpeg(context, imageCapture, visionManager) { res ->
                            capturing = false
                            res.onSuccess { dataUrl ->
                                statusText = "Frame captured (never saved to disk)."
                                onFrameCaptured(dataUrl)
                            }.onFailure { err ->
                                statusText = err.message ?: "Capture failed."
                            }
                        }
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF00D4FF), contentColor = Color(0xFF041018)),
                    modifier = Modifier.weight(1.4f)
                ) {
                    Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp))
                    Text(
                        if (capturing) "Capturing..." else "Capture Photo",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(start = 6.dp)
                    )
                }
            }
        }
    }
}

private fun captureOneJpeg(
    context: Context,
    imageCapture: ImageCapture,
    visionManager: AsuraCameraVisionManager,
    onDone: (Result<String>) -> Unit
) {
    val executor = ContextCompat.getMainExecutor(context)
    imageCapture.takePicture(
        executor,
        object : ImageCapture.OnImageCapturedCallback() {
            override fun onCaptureSuccess(image: ImageProxy) {
                val res = runCatching {
                    val buffer: ByteBuffer = image.planes[0].buffer
                    val bytes = ByteArray(buffer.remaining())
                    buffer.get(bytes)
                    val rotation = image.imageInfo.rotationDegrees.toFloat()
                    image.close()
                    visionManager.encodeConsentedFrameToDataUrl(bytes, rotation).getOrThrow()
                }
                if (res.isFailure) runCatching { image.close() }
                onDone(res)
            }

            override fun onError(exception: ImageCaptureException) {
                onDone(Result.failure(exception))
            }
        }
    )
}
