package com.asura.companion

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.TimeUnit

/**
 * Secure HTTPS client for communicating with the ASURA backend.
 * - Rejects non-HTTPS base URLs (no cleartext traffic).
 * - Stores ownerToken strictly in RAM only (never SharedPreferences/logs/disk).
 * - Never embeds API keys, Owner PINs, or recovery secrets in APK code.
 */
class AsuraApiClient(rawBaseUrl: String) {

    private val baseUrl: String = rawBaseUrl.trim().trimEnd('/').also { url ->
        require(url.isEmpty() || URI(url).scheme.equals("https", ignoreCase = true)) {
            "ASURA_BASE_URL must use HTTPS."
        }
    }

    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var ownerTokenInMemory: String? = null

    fun isConfigured(): Boolean = baseUrl.startsWith("https://")
    fun hasOwnerSession(): Boolean = !ownerTokenInMemory.isNullOrBlank()
    fun allowedOrigin(): String = baseUrl

    fun clearOwnerSession() {
        ownerTokenInMemory = null
    }

    suspend fun getStatus(): Result<JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.failure(IllegalStateException("ASURA_BASE_URL not configured"))
        val reqBuilder = Request.Builder().url("$baseUrl/api/assistant/status").get()
        ownerTokenInMemory?.let { reqBuilder.header("Authorization", "Bearer $it") }
        runJson(reqBuilder.build())
    }

    suspend fun verifyOwnerPin(pin: String): Result<JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.failure(IllegalStateException("ASURA_BASE_URL not configured"))
        val payload = JSONObject().put("pin", pin)
        val req = Request.Builder()
            .url("$baseUrl/api/assistant/owner/verify")
            .post(payload.toString().toRequestBody(jsonType))
            .build()
        val res = runJson(req)
        res.onSuccess { json ->
            val token = json.optString("token", "")
            if (json.optBoolean("ok", false) && token.isNotBlank()) {
                ownerTokenInMemory = token
            }
        }
        res
    }

    suspend fun logoutOwner(): Result<JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.failure(IllegalStateException("ASURA_BASE_URL not configured"))
        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/assistant/owner/logout")
            .post("{}".toRequestBody(jsonType))
        ownerTokenInMemory?.let { reqBuilder.header("Authorization", "Bearer $it") }
        clearOwnerSession()
        runJson(reqBuilder.build())
    }

    suspend fun sendConverse(
        message: String,
        mode: String = "normal",
        voiceId: String = "sweet_female",
        uiLang: String = "en"
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.failure(IllegalStateException("ASURA_BASE_URL not configured"))
        val payload = JSONObject()
            .put("message", message.take(2000))
            .put("mode", if (mode == "original") "original" else "normal")
            .put("voiceId", voiceId.take(40))
            .put("uiLang", if (uiLang == "hi") "hi" else "en")
        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/assistant/converse")
            .post(payload.toString().toRequestBody(jsonType))
        ownerTokenInMemory?.let { reqBuilder.header("Authorization", "Bearer $it") }
        runJson(reqBuilder.build())
    }

    suspend fun uploadVisionFrame(
        imageDataUrl: String,
        question: String,
        sourceType: String,
        mode: String = "normal",
        uiLang: String = "en"
    ): Result<JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.failure(IllegalStateException("ASURA_BASE_URL not configured"))
        val payload = JSONObject()
            .put("imageDataUrl", imageDataUrl)
            .put("question", question.take(400))
            .put("sourceType", if (sourceType == "screen") "screen" else "camera")
            .put("mode", if (mode == "original") "original" else "normal")
            .put("uiLang", if (uiLang == "hi") "hi" else "en")
            .put("consent", true)
        val reqBuilder = Request.Builder()
            .url("$baseUrl/api/assistant/vision")
            .post(payload.toString().toRequestBody(jsonType))
        ownerTokenInMemory?.let { reqBuilder.header("Authorization", "Bearer $it") }
        runJson(reqBuilder.build())
    }

    private fun runJson(request: Request): Result<JSONObject> {
        return try {
            client.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                val json = if (body.isNotBlank()) JSONObject(body) else JSONObject()
                if (response.isSuccessful) {
                    Result.success(json)
                } else {
                    if (response.code == 401 || response.code == 423) {
                        clearOwnerSession()
                    }
                    Result.failure(
                        IllegalStateException(
                            json.optString("error", "HTTP ${response.code}")
                        )
                    )
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
