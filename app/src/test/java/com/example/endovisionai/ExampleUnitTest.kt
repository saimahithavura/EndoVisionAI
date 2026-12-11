package com.example.endovisionai

import org.junit.Assert.*
import org.junit.Test

class ExampleUnitTest {

    @Test
    fun defaultTheme_normalizesCorrectly() {
        assertEquals("default", NetworkService.normalizeTheme(null))
        assertEquals("default", NetworkService.normalizeTheme(""))
        assertEquals("default", NetworkService.normalizeTheme("default"))
        assertEquals("default", NetworkService.normalizeTheme("system"))
        assertEquals("default", NetworkService.normalizeTheme("System Default"))
        assertEquals("dark", NetworkService.normalizeTheme("dark"))
        assertEquals("dark", NetworkService.normalizeTheme("DARK"))
        assertEquals("light", NetworkService.normalizeTheme("light"))
        assertEquals("light", NetworkService.normalizeTheme("Light"))
    }

    @Test
    fun systemDefault_followsDeviceDarkAndLightModes() {
        assertTrue(NetworkService.resolveIsDarkTheme(null, systemIsDark = true))
        assertFalse(NetworkService.resolveIsDarkTheme(null, systemIsDark = false))
        assertTrue(NetworkService.resolveIsDarkTheme("default", systemIsDark = true))
        assertFalse(NetworkService.resolveIsDarkTheme("default", systemIsDark = false))
    }

    @Test
    fun manualLightAndDark_ignoreSystemThemeChanges() {
        assertFalse(NetworkService.resolveIsDarkTheme("light", systemIsDark = true))
        assertFalse(NetworkService.resolveIsDarkTheme("light", systemIsDark = false))

        assertTrue(NetworkService.resolveIsDarkTheme("dark", systemIsDark = false))
        assertTrue(NetworkService.resolveIsDarkTheme("dark", systemIsDark = true))
    }

    @Test
    fun switchingBackToSystemDefault_tracksDynamicSystemChanges() {
        var preference = "dark"
        assertTrue(NetworkService.resolveIsDarkTheme(preference, systemIsDark = false))

        preference = "default"
        assertFalse(NetworkService.resolveIsDarkTheme(preference, systemIsDark = false))
        assertTrue(NetworkService.resolveIsDarkTheme(preference, systemIsDark = true))
    }

    @Test
    fun assessmentSummary_positiveEmptyFailedAndPcaIsolationMatchWebLogic() {
        val positive = AnalysisRecord(
            id = 10,
            patientId = "P-1",
            patientName = "Alice",
            age = "32",
            gender = "Female",
            previousTreatments = "",
            toothInfo = "Pending Identification",
            isCorrect = false,
            badgeText = "Clinical Diagnosis Pending",
            confidence = null,
            riskLevel = "Pending",
            imageUrl = "/uploads/461.jpg",
            overlayUrl = "/uploads/461_overlay.png",
            maxProbability = 0.9595,
            experimentalSegmentation = ExperimentalSegmentation(
                model = "UNet (Experimental)",
                target = "Separated instrument segmentation",
                status = "Experimental",
                inputSize = 384,
                maskPixels = 152,
                maskCoveragePercent = 0.1031,
                regionCount = 1,
                largestRegionPixels = 152,
                maxProbability = 0.9595,
                meanMaskProbability = 0.8326,
                toothAxis = ToothAxisMeasurement(
                    status = "Axis Extraction Unsuccessful",
                    measuredAngleDeg = null,
                    referenceAxis = "Image vertical axis (uncalibrated)",
                    isCalibrated = false,
                    reason = "No isolated contour"
                )
            ),
            diagnoses = emptyList(),
            createdAt = "2026-12-10T04:00:00Z"
        )
        val posSummary = deriveClinicalAssessmentSummary(positive)
        assertFalse(posSummary.isFailed)
        assertEquals("Potential Risk Detected", posSummary.overallRisk?.status)
        assertEquals("Potential Instrument Separation", posSummary.overallRisk?.suspectedFinding)
        assertEquals(AssessmentTone.WARNING, posSummary.overallRisk?.tone)
        // PCA failure does NOT override successful U-Net segmentation result
        assertEquals("Axis Extraction Unsuccessful", posSummary.toothAlignment.status)
        assertEquals("Highlighted Region Detected", posSummary.clinicalDiagnosis.status)
        assertEquals("95.95%", posSummary.historyRow.maxProbabilityText)
        assertEquals("Completed", posSummary.historyRow.analysisStatus)

        val emptyMask = positive.copy(
            id = 11,
            patientId = "P-2",
            maxProbability = 0.2969,
            experimentalSegmentation = positive.experimentalSegmentation!!.copy(
                maskPixels = 0,
                maskCoveragePercent = 0.0,
                regionCount = 0,
                largestRegionPixels = 0,
                maxProbability = 0.2969,
                meanMaskProbability = null,
                toothAxis = ToothAxisMeasurement(
                    status = "Experimental Axis Measured",
                    measuredAngleDeg = 4.97,
                    referenceAxis = "Image vertical axis (uncalibrated)",
                    isCalibrated = false
                )
            )
        )
        val emptySummary = deriveClinicalAssessmentSummary(emptyMask)
        assertEquals("No Risk Signal Detected by Current Model", emptySummary.overallRisk?.status)
        assertEquals("No Region Highlighted", emptySummary.historyRow.identifiedFinding)
        assertEquals("29.69%", emptySummary.historyRow.maxProbabilityText)
        assertEquals("Experimental Orientation: 4.97°", emptySummary.toothAlignment.status)

        val failed = positive.copy(
            id = 12,
            patientId = "P-3",
            badgeText = "Analysis Failed",
            riskLevel = "Pending",
            confidence = null,
            maxProbability = null,
            experimentalSegmentation = null
        )
        val failedSummary = deriveClinicalAssessmentSummary(failed)
        assertTrue(failedSummary.isFailed)
        assertNull(failedSummary.overallRisk)
        assertEquals("Failed", failedSummary.historyRow.identifiedFinding)
        assertEquals("—", failedSummary.historyRow.maxProbabilityText)

        val placeholderSeeded = AnalysisRecord(
            id = 1,
            patientId = "8210",
            patientName = "",
            age = "",
            gender = "",
            previousTreatments = "",
            toothInfo = "Tooth 14",
            isCorrect = true,
            badgeText = "AI Validated",
            confidence = 94.5,
            riskLevel = "Low",
            imageUrl = null,
            experimentalSegmentation = null,
            diagnoses = emptyList(),
            createdAt = "2026-12-10T00:00:00Z"
        )

        val positiveDuplicatePatient = positive.copy(id = 13, patientId = "P-1")
        val stats = calculateDashboardStats(listOf(positive, positiveDuplicatePatient, emptyMask, failed, placeholderSeeded))
        assertEquals(2, stats.patientsScanned)
        assertEquals(2, stats.riskCases)
        assertEquals(1, stats.routineCases)
    }
}
