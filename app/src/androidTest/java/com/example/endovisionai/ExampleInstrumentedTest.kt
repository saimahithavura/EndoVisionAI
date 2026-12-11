package com.example.endovisionai

import android.content.Context
import android.content.Intent
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class ExampleInstrumentedTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    private lateinit var appContext: Context

    private val sampleRecord = AnalysisRecord(
        id = 99,
        patientId = "8210",
        patientName = "Jane Doe",
        age = "34",
        gender = "Female",
        previousTreatments = "Root Canal Therapy",
        toothInfo = "Tooth #19 (Lower Left 1st Molar - L6)",
        isCorrect = false,
        badgeText = "Apical Curvature Risk",
        confidence = 88.5,
        riskLevel = "High",
        imageUrl = null,
        diagnoses = listOf(
            DiagnosticFinding("Root canal obturation status", "Suboptimal", "Severe apical curvature detected."),
            DiagnosticFinding("Procedural error risk", "High Risk", "High probability of file separation.")
        ),
        createdAt = "2026-12-09T10:30:00Z",
        doctorName = "Dr. Julian Reed",
        hospital = "City Dental Hospital"
    )

    private val sampleProfile = UserProfile(
        email = "doctor@endovision.ai",
        name = "Dr. Julian Reed",
        age = "38",
        gender = "Male",
        phone = "+1 (555) 000-0000",
        hospital = "City Dental Hospital",
        specialization = "Rotary Endodontics",
        experience = "12",
        avatar = null
    )

    @Before
    fun setup() {
        appContext = InstrumentationRegistry.getInstrumentation().targetContext
        appContext.getSharedPreferences("EndoVisionPrefs", Context.MODE_PRIVATE)
            .edit()
            .clear()
            .commit()
    }

    @Test
    fun useAppContext() {
        assertEquals("com.example.endovisionai", appContext.packageName)
    }

    @Test
    fun defaultThemeIsSystemDefault_andPersistsAcrossAuthState() {
        assertEquals("default", NetworkService.getPersistedTheme(appContext))

        NetworkService.savePersistedTheme(appContext, "dark")
        assertEquals("dark", NetworkService.getPersistedTheme(appContext))

        NetworkService.setToken(appContext, "test-token")
        NetworkService.setCurrentEmail(appContext, "doctor@endovision.ai")
        assertEquals("dark", NetworkService.getCachedSettings(appContext, "doctor@endovision.ai").theme)

        NetworkService.clearToken(appContext)
        assertEquals("dark", NetworkService.getPersistedTheme(appContext))

        NetworkService.savePersistedTheme(appContext, "default")
        assertEquals("default", NetworkService.getPersistedTheme(appContext))
        assertEquals("default", NetworkService.getCachedSettings(appContext, null).theme)
    }

    @Test
    fun appLaunch_displaysSplashAndNavigatesToWelcome() {
        composeRule.onNodeWithText("EndoVision AI").assertExists()
        composeRule.waitUntil(timeoutMillis = 6000) {
            composeRule.onAllNodesWithText("Get Started").fetchSemanticsNodes().isNotEmpty()
        }
        composeRule.onNodeWithText("Get Started").assertExists()
    }

    @Test
    fun pdfGenerationDownloadAndShareUri_produceValidPdfFile() = runBlocking {
        val uri = generateReportPdf(appContext, sampleRecord, sampleProfile)
        assertNotNull("Generated PDF URI must not be null", uri)
        assertTrue(uri.toString().contains("EndoVision_AI_Report_8210_99.pdf"))

        val cachedPdf = File(appContext.cacheDir, "EndoVision_AI_Report_8210_99.pdf")
        assertTrue("Cached PDF file must exist", cachedPdf.exists())
        assertTrue("Cached PDF file must not be empty", cachedPdf.length() > 500)

        val header = cachedPdf.inputStream().use { stream ->
            val buf = ByteArray(5)
            stream.read(buf)
            String(buf, Charsets.US_ASCII)
        }
        assertEquals("%PDF-", header)

        val mimeType = appContext.contentResolver.getType(uri!!)
        assertEquals("application/pdf", mimeType)

        // Verify share intent builds with EXTRA_STREAM pointing to the actual PDF URI
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "application/pdf"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        assertEquals(uri, shareIntent.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java))

        // Verify Download to Downloads succeeds
        val downloaded = downloadReportPdf(appContext, sampleRecord, sampleProfile)
        assertTrue("downloadReportPdf must succeed", downloaded)
    }
}
