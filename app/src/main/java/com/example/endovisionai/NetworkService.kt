package com.example.endovisionai

import android.content.Context
import android.net.Uri
import android.os.Build
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.util.UUID

// Data models matching the backend database
data class UserProfile(
    val email: String,
    val name: String,
    val age: String,
    val gender: String,
    val phone: String,
    val hospital: String,
    val specialization: String,
    val experience: String,
    val avatar: String?
)

data class UserSettings(
    val notificationsEnabled: Boolean,
    val theme: String,
    val language: String,
    val toothSystem: String,
    val aiThreshold: Int
)

data class DiagnosticFinding(
    val finding: String,
    val status: String,
    val details: String
)

data class ToothAxisMeasurement(
    val status: String,
    val measuredAngleDeg: Double?,
    val referenceAxis: String,
    val isCalibrated: Boolean,
    val contourAreaPixels: Int? = null,
    val elongationRatio: Double? = null,
    val solidity: Double? = null,
    val pcaVarianceRatio: Double? = null,
    val reason: String? = null
)

data class ImageQualityMetrics(
    val rating: String,
    val summary: String,
    val resolution: String,
    val width: Int,
    val height: Int,
    val laplacianVariance: Double,
    val brightnessMean: Double,
    val contrastStd: Double,
    val underexposedPercent: Double,
    val overexposedPercent: Double,
    val dynamicRange: Double,
    val exposureStatus: String
)

data class ExperimentalSegmentation(
    val model: String,
    val target: String,
    val status: String,
    val overlayFilename: String? = null,
    val overlayUrl: String? = null,
    val inputSize: Int? = null,
    val maskPixels: Int? = null,
    val maskCoveragePercent: Double? = null,
    val regionCount: Int? = null,
    val largestRegionPixels: Int? = null,
    val maxProbability: Double? = null,
    val meanMaskProbability: Double? = null,
    val toothAxis: ToothAxisMeasurement? = null,
    val imageQuality: ImageQualityMetrics? = null,
    val disclaimer: String? = null
)

data class AnalysisRecord(
    val id: Int,
    val patientId: String,
    val patientName: String,
    val age: String,
    val gender: String,
    val previousTreatments: String,
    val toothInfo: String,
    val isCorrect: Boolean,
    val badgeText: String,
    val confidence: Double?,
    val riskLevel: String,
    val imageUrl: String?,
    val overlayUrl: String? = null,
    val maxProbability: Double? = null,
    val imageQuality: ImageQualityMetrics? = null,
    val experimentalSegmentation: ExperimentalSegmentation? = null,
    val diagnoses: List<DiagnosticFinding>,
    val createdAt: String,
    val doctorName: String = "",
    val hospital: String = ""
)

data class NotificationItem(
    val id: Int,
    val text: String,
    val type: String,
    val read: Boolean,
    val createdAt: String
)

object NetworkService {
    private const val EMU_ORIGIN = "http://10.0.2.2:5000"
    private const val LOCAL_ORIGIN = "http://localhost:5000"
    @Volatile
    private var activeOrigin: String = if (isRunningOnEmulator()) EMU_ORIGIN else LOCAL_ORIGIN
    private var hasCustomOrigin: Boolean = false
    private var token: String? = null

    val SERVER_ORIGIN: String
        get() = activeOrigin

    private val baseUrl: String
        get() = "$activeOrigin/api"

    fun isRunningOnEmulator(): Boolean {
        val fp = Build.FINGERPRINT ?: ""
        val model = Build.MODEL ?: ""
        val manufacturer = Build.MANUFACTURER ?: ""
        val brand = Build.BRAND ?: ""
        val device = Build.DEVICE ?: ""
        val product = Build.PRODUCT ?: ""
        val hardware = Build.HARDWARE ?: ""
        return fp.startsWith("generic") ||
            fp.startsWith("unknown") ||
            model.contains("google_sdk") ||
            model.contains("Emulator") ||
            model.contains("Android SDK built for x86") ||
            manufacturer.contains("Genymotion") ||
            (brand.startsWith("generic") && device.startsWith("generic")) ||
            product == "google_sdk" ||
            hardware.contains("goldfish") ||
            hardware.contains("ranchu")
    }

    fun getServerOrigin(context: Context): String {
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        val saved = prefs.getString("server_origin", null)?.trim()?.trimEnd('/')
        return if (!saved.isNullOrBlank()) {
            saved
        } else {
            if (isRunningOnEmulator()) EMU_ORIGIN else LOCAL_ORIGIN
        }
    }

    fun setServerOrigin(context: Context, origin: String?) {
        val cleaned = origin?.trim()?.trimEnd('/')
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        if (cleaned.isNullOrBlank()) {
            prefs.edit().remove("server_origin").apply()
            hasCustomOrigin = false
            activeOrigin = if (isRunningOnEmulator()) EMU_ORIGIN else LOCAL_ORIGIN
        } else {
            val normalized = if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
                cleaned
            } else {
                "http://$cleaned"
            }
            prefs.edit().putString("server_origin", normalized).apply()
            hasCustomOrigin = true
            activeOrigin = normalized
        }
    }

    private fun candidateOrigins(): List<String> {
        if (hasCustomOrigin) return listOf(activeOrigin)
        val alt = if (activeOrigin == EMU_ORIGIN) LOCAL_ORIGIN else EMU_ORIGIN
        return listOf(activeOrigin, alt)
    }

    fun resolveMediaUrl(path: String?): String? {
        if (path.isNullOrBlank()) return null
        if (path.startsWith("http") || path.startsWith("data:") || path.startsWith("blob:")) return path
        val clean = if (path.startsWith("/")) path else "/$path"
        return "$activeOrigin$clean"
    }

    fun normalizeTheme(raw: String?): String {
        return when (raw?.trim()?.lowercase()) {
            "dark" -> "dark"
            "light" -> "light"
            else -> "default"
        }
    }

    fun resolveIsDarkTheme(themePreference: String?, systemIsDark: Boolean): Boolean {
        return when (normalizeTheme(themePreference)) {
            "dark" -> true
            "light" -> false
            else -> systemIsDark
        }
    }

    fun normalizeLanguage(raw: String?): String {
        return when (raw?.trim()?.lowercase()) {
            "es", "spanish", "español" -> "Spanish"
            "te", "telugu" -> "Telugu"
            "hi", "hindi" -> "Hindi"
            "ta", "tamil" -> "Tamil"
            else -> "English"
        }
    }

    fun initialize(context: Context) {
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        token = prefs.getString("token", null)
        val savedOrigin = prefs.getString("server_origin", null)?.trim()?.trimEnd('/')
        if (!savedOrigin.isNullOrBlank()) {
            hasCustomOrigin = true
            activeOrigin = savedOrigin
        } else {
            hasCustomOrigin = false
            activeOrigin = if (isRunningOnEmulator()) EMU_ORIGIN else LOCAL_ORIGIN
        }
    }

    fun getPersistedTheme(context: Context): String {
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        return normalizeTheme(prefs.getString("app_theme", "default"))
    }

    fun savePersistedTheme(context: Context, theme: String) {
        val normalized = normalizeTheme(theme)
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        prefs.edit().putString("app_theme", normalized).apply()
    }

    fun setToken(context: Context, newToken: String?) {
        token = newToken
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        prefs.edit().putString("token", newToken).apply()
    }

    fun setCurrentEmail(context: Context, email: String?) {
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        prefs.edit().putString("current_email", email?.trim()?.lowercase()).apply()
    }

    fun getCurrentEmail(context: Context): String? {
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        return prefs.getString("current_email", null)
    }

    fun cacheSettings(context: Context, email: String?, settings: UserSettings) {
        val keyPrefix = email?.trim()?.lowercase()?.ifBlank { "guest" } ?: "guest"
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        val persistedTheme = getPersistedTheme(context)
        prefs.edit()
            .putString("theme_$keyPrefix", persistedTheme)
            .putString("lang_$keyPrefix", normalizeLanguage(settings.language))
            .putBoolean("notif_$keyPrefix", settings.notificationsEnabled)
            .putString("tooth_$keyPrefix", settings.toothSystem)
            .putInt("thresh_$keyPrefix", settings.aiThreshold)
            .apply()
    }

    fun getCachedSettings(context: Context, email: String?): UserSettings {
        val keyPrefix = email?.trim()?.lowercase()?.ifBlank { "guest" } ?: "guest"
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        return UserSettings(
            notificationsEnabled = prefs.getBoolean("notif_$keyPrefix", true),
            theme = getPersistedTheme(context),
            language = normalizeLanguage(prefs.getString("lang_$keyPrefix", "English")),
            toothSystem = prefs.getString("tooth_$keyPrefix", "FDI") ?: "FDI",
            aiThreshold = prefs.getInt("thresh_$keyPrefix", 75)
        )
    }

    fun getLocalFlag(context: Context, email: String?, key: String, defaultVal: Boolean): Boolean {
        val keyPrefix = email?.trim()?.lowercase()?.ifBlank { "guest" } ?: "guest"
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        return prefs.getBoolean("${key}_$keyPrefix", defaultVal)
    }

    fun setLocalFlag(context: Context, email: String?, key: String, value: Boolean) {
        val keyPrefix = email?.trim()?.lowercase()?.ifBlank { "guest" } ?: "guest"
        val prefs = context.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
        prefs.edit().putBoolean("${key}_$keyPrefix", value).apply()
    }

    fun getToken(): String? = token

    fun clearToken(context: Context) {
        setToken(context, null)
        setCurrentEmail(context, null)
    }

    private class HttpErrorException(val statusCode: Int, message: String) : Exception(message)

    private val maxJsonResponseBytes = 16 * 1024 * 1024

    private fun readStreamBounded(
        stream: InputStream?,
        maxBytes: Int = maxJsonResponseBytes
    ): String {
        if (stream == null) return ""
        return stream.use { input ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(16384)
            var total = 0
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                total += read
                if (total > maxBytes) {
                    throw IOException("Server response exceeded ${maxBytes / (1024 * 1024)} MB safety limit.")
                }
                output.write(buffer, 0, read)
            }
            output.toString(Charsets.UTF_8.name())
        }
    }

    private suspend fun makeRequest(
        path: String,
        method: String,
        body: String? = null,
        contentType: String = "application/json"
    ): String = withContext(Dispatchers.IO) {
        var lastError: Exception? = null
        for (origin in candidateOrigins()) {
            var conn: HttpURLConnection? = null
            try {
                val url = URL("$origin/api$path")
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 10000
                    readTimeout = 15000
                }

                token?.let {
                    conn.setRequestProperty("Authorization", "Bearer $it")
                }

                if (body != null) {
                    conn.doOutput = true
                    conn.setRequestProperty("Content-Type", contentType)
                    val os = conn.outputStream
                    os.write(body.toByteArray(Charsets.UTF_8))
                    os.flush()
                    os.close()
                }

                val status = conn.responseCode
                if (status >= 400) {
                    val errorText = readStreamBounded(conn.errorStream, 1024 * 1024)
                    val errorJson = try { JSONObject(errorText) } catch (e: Exception) { null }
                    val errorMsg = errorJson?.optString("error")?.ifBlank { null } ?: "HTTP error $status"
                    throw HttpErrorException(status, errorMsg)
                }

                val declaredLength = conn.contentLengthLong
                if (declaredLength > maxJsonResponseBytes) {
                    throw IOException("Server response ($declaredLength bytes) exceeds memory safety limit.")
                }

                val response = readStreamBounded(conn.inputStream, maxJsonResponseBytes)
                activeOrigin = origin
                return@withContext response
            } catch (e: HttpErrorException) {
                throw Exception(e.message)
            } catch (oom: OutOfMemoryError) {
                System.gc()
                lastError = IOException("Response too large for device memory.", oom)
            } catch (e: Exception) {
                lastError = e
                val isNetworkUnreachable = e is ConnectException || e is SocketTimeoutException || e is IOException
                if (!isNetworkUnreachable) throw e
            } finally {
                conn?.disconnect()
            }
        }
        throw lastError ?: Exception("Unable to connect to EndoVision backend server ($activeOrigin).")
    }

    suspend fun checkBackendHealth(): Pair<Boolean, String> = withContext(Dispatchers.IO) {
        try {
            val resp = JSONObject(makeRequest("/health/python", "GET"))
            val ok = resp.optBoolean("ok", false)
            val version = resp.optString("version", "")
            val statusMsg = if (ok) {
                "Connected ($activeOrigin • Python $version)"
            } else {
                "Backend reachable ($activeOrigin), ML unavailable: ${resp.optString("error", "unknown")}"
            }
            ok to statusMsg
        } catch (e: Exception) {
            false to "Unreachable ($activeOrigin): ${e.message ?: "connection failed"}"
        }
    }

    // Authenticate
    suspend fun login(email: String, password: String): JSONObject {
        val body = JSONObject().apply {
            put("email", email)
            put("password", password)
        }.toString()
        return JSONObject(makeRequest("/auth/login", "POST", body))
    }

    suspend fun register(email: String, password: String, name: String): JSONObject {
        val body = JSONObject().apply {
            put("email", email)
            put("password", password)
            put("name", name)
        }.toString()
        return JSONObject(makeRequest("/auth/register", "POST", body))
    }

    suspend fun forgotPassword(email: String): JSONObject {
        val body = JSONObject().apply {
            put("email", email)
        }.toString()
        return JSONObject(makeRequest("/auth/forgot-password", "POST", body))
    }

    suspend fun verifyCode(email: String, code: String): JSONObject {
        val body = JSONObject().apply {
            put("email", email)
            put("code", code)
        }.toString()
        return JSONObject(makeRequest("/auth/verify-code", "POST", body))
    }

    suspend fun resetPassword(email: String, code: String, newPassword: String): JSONObject {
        val body = JSONObject().apply {
            put("email", email)
            put("code", code)
            put("newPassword", newPassword)
        }.toString()
        return JSONObject(makeRequest("/auth/reset-password", "POST", body))
    }

    // Profile
    suspend fun getProfile(): UserProfile {
        val resp = JSONObject(makeRequest("/auth/me", "GET"))
        return UserProfile(
            email = resp.optString("email"),
            name = resp.optString("name"),
            age = resp.optString("age"),
            gender = resp.optString("gender"),
            phone = resp.optString("phone"),
            hospital = resp.optString("hospital"),
            specialization = resp.optString("specialization"),
            experience = resp.optString("experience"),
            avatar = if (resp.isNull("avatar")) null else resp.optString("avatar")
        )
    }

    suspend fun updateProfile(profile: UserProfile): String {
        val body = JSONObject().apply {
            put("name", profile.name)
            put("age", profile.age)
            put("gender", profile.gender)
            put("phone", profile.phone)
            put("hospital", profile.hospital)
            put("specialization", profile.specialization)
            put("experience", profile.experience)
        }.toString()
        val resp = JSONObject(makeRequest("/auth/profile", "POST", body))
        return resp.optString("message", "Profile updated")
    }

    suspend fun uploadProfilePicture(context: Context, imageUri: Uri): String = withContext(Dispatchers.IO) {
        val boundary = "Boundary-" + UUID.randomUUID().toString()
        val url = URL("$baseUrl/auth/profile-picture")
        val conn = url.openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 15000
        conn.readTimeout = 15000
        conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        token?.let {
            conn.setRequestProperty("Authorization", "Bearer $it")
        }

        val dos = DataOutputStream(conn.outputStream)
        dos.writeBytes("--$boundary\r\n")
        dos.writeBytes("Content-Disposition: form-data; name=\"avatar\"; filename=\"avatar.jpg\"\r\n")
        dos.writeBytes("Content-Type: image/jpeg\r\n\r\n")

        context.contentResolver.openInputStream(imageUri)?.use { input ->
            val buffer = ByteArray(4096)
            var bytesRead: Int
            while (input.read(buffer).also { bytesRead = it } != -1) {
                dos.write(buffer, 0, bytesRead)
            }
        }
        dos.writeBytes("\r\n")
        dos.writeBytes("--$boundary--\r\n")
        dos.flush()
        dos.close()

        val status = conn.responseCode
        if (status >= 400) {
            throw Exception("Failed to upload profile picture: HTTP $status")
        }

        val response = conn.inputStream.bufferedReader().use { it.readText() }
        JSONObject(response).optString("avatar", "")
    }

    suspend fun removeProfilePicture(): String {
        val resp = JSONObject(makeRequest("/auth/profile-picture", "DELETE", "{}"))
        return resp.optString("message", "Profile picture removed")
    }

    // Settings
    suspend fun getSettings(): UserSettings {
        val resp = JSONObject(makeRequest("/settings", "GET"))
        return UserSettings(
            notificationsEnabled = resp.optInt("notificationsEnabled", 1) == 1,
            theme = normalizeTheme(resp.optString("theme", "default")),
            language = normalizeLanguage(resp.optString("language", "English")),
            toothSystem = resp.optString("toothSystem", "FDI"),
            aiThreshold = resp.optInt("aiThreshold", 75)
        )
    }

    suspend fun updateSettings(settings: UserSettings): String {
        val body = JSONObject().apply {
            put("notificationsEnabled", if (settings.notificationsEnabled) 1 else 0)
            put("theme", settings.theme)
            put("language", settings.language)
            put("toothSystem", settings.toothSystem)
            put("aiThreshold", settings.aiThreshold)
        }.toString()
        val resp = JSONObject(makeRequest("/settings", "POST", body))
        return resp.optString("message", "Settings updated")
    }

    // Notifications
    suspend fun getNotifications(): List<NotificationItem> {
        val resp = JSONArray(makeRequest("/notifications", "GET"))
        val list = mutableListOf<NotificationItem>()
        for (i in 0 until resp.length()) {
            val item = resp.getJSONObject(i)
            list.add(
                NotificationItem(
                    id = item.getInt("id"),
                    text = item.getString("text"),
                    type = item.getString("type"),
                    read = item.optInt("read", 0) == 1,
                    createdAt = item.optString("createdAt", "")
                )
            )
        }
        return list
    }

    suspend fun markNotificationsRead(id: Int? = null): String {
        val body = if (id != null) {
            JSONObject().apply { put("id", id) }.toString()
        } else {
            "{}"
        }
        val resp = JSONObject(makeRequest("/notifications/read", "POST", body))
        return resp.optString("message", "Success")
    }

    // History & Scans
    suspend fun getHistory(limit: Int? = null, offset: Int? = null): List<AnalysisRecord> {
        val queryParts = mutableListOf<String>()
        if (limit != null && limit > 0) queryParts.add("limit=$limit")
        if (offset != null && offset >= 0) queryParts.add("offset=$offset")
        val querySuffix = if (queryParts.isNotEmpty()) "?${queryParts.joinToString("&")}" else ""
        val resp = JSONArray(makeRequest("/xray/history$querySuffix", "GET"))
        val list = mutableListOf<AnalysisRecord>()
        for (i in 0 until resp.length()) {
            val item = resp.getJSONObject(i)
            list.add(parseAnalysisRecord(item))
        }
        return list
    }

    suspend fun clearHistory(): String {
        val resp = JSONObject(makeRequest("/xray/clear-history", "POST", "{}"))
        return resp.optString("message", "History cleared")
    }

    private fun JSONObject.optNullableDouble(key: String): Double? {
        if (!has(key) || isNull(key)) return null
        val v = optDouble(key, Double.NaN)
        return if (v.isNaN()) null else v
    }

    private fun JSONObject.optNullableInt(key: String): Int? {
        if (!has(key) || isNull(key)) return null
        return optInt(key)
    }

    private fun JSONObject.optNullableString(key: String): String? {
        if (!has(key) || isNull(key)) return null
        val s = optString(key, "")
        return s.ifBlank { null }
    }

    private fun parseImageQuality(obj: JSONObject?): ImageQualityMetrics? {
        if (obj == null) return null
        val rating = obj.optString("rating", "")
        if (rating.isBlank()) return null
        return ImageQualityMetrics(
            rating = rating,
            summary = obj.optString("summary", rating),
            resolution = obj.optString("resolution", "${obj.optInt("width", 0)} × ${obj.optInt("height", 0)}"),
            width = obj.optInt("width", 0),
            height = obj.optInt("height", 0),
            laplacianVariance = obj.optDouble("laplacianVariance", 0.0),
            brightnessMean = obj.optDouble("brightnessMean", 0.0),
            contrastStd = obj.optDouble("contrastStd", 0.0),
            underexposedPercent = obj.optDouble("underexposedPercent", 0.0),
            overexposedPercent = obj.optDouble("overexposedPercent", 0.0),
            dynamicRange = obj.optDouble("dynamicRange", 0.0),
            exposureStatus = obj.optString("exposureStatus", "Balanced Exposure")
        )
    }

    private fun parseToothAxis(obj: JSONObject?): ToothAxisMeasurement? {
        if (obj == null) return null
        val status = obj.optString("status", "")
        if (status.isBlank()) return null
        return ToothAxisMeasurement(
            status = status,
            measuredAngleDeg = obj.optNullableDouble("measuredAngleDeg"),
            referenceAxis = obj.optString("referenceAxis", "Image vertical axis (uncalibrated)"),
            isCalibrated = obj.optBoolean("isCalibrated", false),
            contourAreaPixels = obj.optNullableInt("contourAreaPixels"),
            elongationRatio = obj.optNullableDouble("elongationRatio"),
            solidity = obj.optNullableDouble("solidity"),
            pcaVarianceRatio = obj.optNullableDouble("pcaVarianceRatio"),
            reason = obj.optNullableString("reason")
        )
    }

    private fun parseExperimentalSegmentation(obj: JSONObject?): ExperimentalSegmentation? {
        if (obj == null) return null
        return ExperimentalSegmentation(
            model = obj.optString("model", "UNet (Experimental)"),
            target = obj.optString("target", "Separated instrument segmentation"),
            status = obj.optString("status", "Experimental"),
            overlayFilename = obj.optNullableString("overlayFilename"),
            overlayUrl = obj.optNullableString("overlayUrl"),
            inputSize = obj.optNullableInt("inputSize"),
            maskPixels = obj.optNullableInt("maskPixels"),
            maskCoveragePercent = obj.optNullableDouble("maskCoveragePercent"),
            regionCount = obj.optNullableInt("regionCount"),
            largestRegionPixels = obj.optNullableInt("largestRegionPixels"),
            maxProbability = obj.optNullableDouble("maxProbability"),
            meanMaskProbability = obj.optNullableDouble("meanMaskProbability"),
            toothAxis = parseToothAxis(obj.optJSONObject("toothAxis")),
            imageQuality = parseImageQuality(obj.optJSONObject("imageQuality")),
            disclaimer = obj.optNullableString("disclaimer")
        )
    }

    private fun parseAnalysisRecord(item: JSONObject): AnalysisRecord {
        val diagnosesArray = item.optJSONArray("diagnoses")
        val findings = mutableListOf<DiagnosticFinding>()
        if (diagnosesArray != null) {
            for (j in 0 until diagnosesArray.length()) {
                val d = diagnosesArray.getJSONObject(j)
                findings.add(
                    DiagnosticFinding(
                        finding = d.optString("finding"),
                        status = d.optString("status"),
                        details = d.optString("details")
                    )
                )
            }
        }
        val isCorrectVal = item.opt("isCorrect")
        val parsedIsCorrect = if (isCorrectVal is Boolean) {
            isCorrectVal
        } else {
            item.optInt("isCorrect", 0) == 1
        }

        val expSegObj = item.optJSONObject("experimentalSegmentation")
        val expSeg = parseExperimentalSegmentation(expSegObj)
        val topQuality = parseImageQuality(item.optJSONObject("imageQuality")) ?: expSeg?.imageQuality
        val maxProb = item.optNullableDouble("maxProbability") ?: expSeg?.maxProbability
        val overlayUrl = item.optNullableString("overlayUrl") ?: expSeg?.overlayUrl

        return AnalysisRecord(
            id = item.getInt("id"),
            patientId = item.getString("patientId"),
            patientName = item.optString("patientName", ""),
            age = item.optString("age", ""),
            gender = item.optString("gender", ""),
            previousTreatments = item.optString("previousTreatments", ""),
            toothInfo = formatToothLabel(item.optString("toothInfo", "")),
            isCorrect = parsedIsCorrect,
            badgeText = item.optString("badgeText", ""),
            confidence = item.optNullableDouble("confidence"),
            riskLevel = item.optString("riskLevel", "Pending"),
            imageUrl = item.optNullableString("imageUrl"),
            overlayUrl = overlayUrl,
            maxProbability = maxProb,
            imageQuality = topQuality,
            experimentalSegmentation = expSeg,
            diagnoses = filterClinicalFindings(findings),
            createdAt = item.optString("createdAt", ""),
            doctorName = item.optString("doctorName", ""),
            hospital = item.optString("hospital", "")
        )
    }

    private fun isNonRetryableValidationMessage(msg: String): Boolean {
        val lower = msg.lowercase()
        return lower.contains("valid dental x-ray") ||
            lower.contains("invalid image format") ||
            lower.contains("corrupted file") ||
            lower.contains("no image provided") ||
            lower.contains("access token") ||
            lower.contains("token is invalid")
    }

    // Multi-part image upload with extended ML timeout and single automatic retry on transient errors
    suspend fun uploadXray(
        context: Context,
        patientName: String,
        patientId: String,
        age: String,
        gender: String,
        previousTreatments: String,
        toothInfo: String,
        imageUri: Uri?
    ): AnalysisRecord = withContext(Dispatchers.IO) {
        suspend fun executeAttempt(origin: String): AnalysisRecord {
            val boundary = "Boundary-" + UUID.randomUUID().toString()
            val url = URL("$origin/api/xray/upload")
            val conn = url.openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.connectTimeout = 20000
            conn.readTimeout = 135000
            conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            token?.let {
                conn.setRequestProperty("Authorization", "Bearer $it")
            }

            val dos = DataOutputStream(conn.outputStream)

            fun writeField(name: String, value: String) {
                dos.writeBytes("--$boundary\r\n")
                dos.writeBytes("Content-Disposition: form-data; name=\"$name\"\r\n\r\n")
                dos.write(value.toByteArray(Charsets.UTF_8))
                dos.writeBytes("\r\n")
            }

            writeField("patientName", patientName)
            writeField("patientId", patientId)
            writeField("age", age)
            writeField("gender", gender)
            writeField("previousTreatments", previousTreatments)
            writeField("toothInfo", toothInfo)

            dos.writeBytes("--$boundary\r\n")
            dos.writeBytes("Content-Disposition: form-data; name=\"xray\"; filename=\"xray_upload.jpg\"\r\n")
            dos.writeBytes("Content-Type: image/jpeg\r\n\r\n")

            if (imageUri != null) {
                context.contentResolver.openInputStream(imageUri)?.use { input ->
                    val buffer = ByteArray(4096)
                    var bytesRead: Int
                    while (input.read(buffer).also { bytesRead = it } != -1) {
                        dos.write(buffer, 0, bytesRead)
                    }
                }
            } else {
                dos.write(ByteArray(100))
            }
            dos.writeBytes("\r\n")
            dos.writeBytes("--$boundary--\r\n")
            dos.flush()
            dos.close()

            val status = conn.responseCode
            if (status >= 400) {
                val errorText = readStreamBounded(conn.errorStream, 1024 * 1024)
                val errorJson = try { JSONObject(errorText) } catch (e: Exception) { null }
                val errorMsg = errorJson?.optString("error")?.ifBlank { null } ?: "Upload failed: HTTP $status"
                throw HttpErrorException(status, errorMsg)
            }

            val response = readStreamBounded(conn.inputStream, maxJsonResponseBytes)
            activeOrigin = origin
            return parseAnalysisRecord(JSONObject(response))
        }

        var lastError: Exception? = null
        val origins = candidateOrigins()
        // Try primary origin (+ single automatic retry on transient failure; or switch to fallback origin on connection failure)
        for (attempt in 0 until 2) {
            val origin = origins[attempt % origins.size]
            try {
                return@withContext executeAttempt(origin)
            } catch (e: HttpErrorException) {
                if (e.statusCode in 400..499 || isNonRetryableValidationMessage(e.message ?: "")) {
                    throw Exception(e.message)
                }
                lastError = Exception(e.message)
            } catch (oom: OutOfMemoryError) {
                System.gc()
                lastError = IOException("Analysis response exceeded device memory.", oom)
            } catch (e: Exception) {
                lastError = e
            }
        }
        throw lastError ?: Exception("Upload failed after automatic retry.")
    }

    fun getReportPrintUrl(id: Int): String {
        val tokenQuery = token?.let { "?token=${Uri.encode(it)}" } ?: ""
        return "$baseUrl/xray/report/$id$tokenQuery"
    }
}
