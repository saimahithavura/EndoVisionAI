package com.example.endovisionai

import androidx.compose.ui.graphics.Color
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

enum class AssessmentTone {
    INFO, NEUTRAL, DANGER, SUCCESS, WARNING
}

data class ToneColors(
    val background: Color,
    val content: Color,
    val border: Color
)

fun getAssessmentToneColors(tone: AssessmentTone): ToneColors {
    return when (tone) {
        AssessmentTone.DANGER -> ToneColors(
            background = Color(0xFFFEE2E2),
            content = Color(0xFFB91C1C),
            border = Color(0xFFFECACA)
        )
        AssessmentTone.WARNING -> ToneColors(
            background = Color(0xFFFEF3C7),
            content = Color(0xFFB45309),
            border = Color(0xFFFCD34D)
        )
        AssessmentTone.SUCCESS -> ToneColors(
            background = Color(0xFFDCFCE7),
            content = Color(0xFF15803D),
            border = Color(0xFFBBF7D0)
        )
        AssessmentTone.INFO -> ToneColors(
            background = Color(0xFFEFF6FF),
            content = Color(0xFF1E3A8A),
            border = Color(0xFFBFDBFE)
        )
        AssessmentTone.NEUTRAL -> ToneColors(
            background = Color(0xFFF1F5F9),
            content = Color(0xFF475569),
            border = Color(0xFFCBD5E1)
        )
    }
}

data class ClinicalAssessmentCardState(
    val status: String,
    val description: String,
    val tone: AssessmentTone
)

data class OverallRiskAssessmentState(
    val status: String,
    val description: String,
    val tone: AssessmentTone,
    val suspectedFinding: String?,
    val recommendedAction: String,
    val analysisStatus: String
)

data class HistoryRowSummary(
    val identifiedFinding: String,
    val findingTone: AssessmentTone,
    val overallRiskStatus: String,
    val overallRiskTone: AssessmentTone,
    val maxProbabilityText: String,
    val analysisStatus: String,
    val analysisStatusTone: AssessmentTone,
    val searchableText: String
)

data class DerivedAssessmentSummary(
    val isFailed: Boolean,
    val isPending: Boolean,
    val analysisStatus: String,
    val maxProbabilityPct: String?,
    val overallRisk: OverallRiskAssessmentState?,
    val toothAlignment: ClinicalAssessmentCardState,
    val clinicalDiagnosis: ClinicalAssessmentCardState,
    val proceduralRisk: ClinicalAssessmentCardState,
    val historyRow: HistoryRowSummary
)

data class DashboardStats(
    val patientsScanned: Int,
    val riskCases: Int,
    val routineCases: Int
)

const val EXPERIMENTAL_FOOTER_LINE =
    "AI-assisted experimental findings — clinical verification required."

fun formatToothLabel(rawTooth: String?): String {
    return if (rawTooth.isNullOrBlank() || rawTooth.contains("Auto-identified", ignoreCase = true)) {
        "Pending Identification"
    } else {
        rawTooth
    }
}

fun isExperimentalFinding(entry: DiagnosticFinding): Boolean {
    val status = entry.status.trim().lowercase(Locale.US)
    val finding = entry.finding.trim().lowercase(Locale.US)
    return status == "experimental" ||
        finding == "separated instrument segmentation" ||
        finding.contains("experimental instrument segmentation")
}

fun filterClinicalFindings(diagnoses: List<DiagnosticFinding>): List<DiagnosticFinding> {
    return diagnoses.filterNot { isExperimentalFinding(it) }
}

private fun formatPercentFromUnit(value: Double?): String? {
    if (value == null || value.isNaN()) return null
    val clamped = min(100.0, max(0.0, value * 100.0))
    return String.format(Locale.US, "%.2f%%", clamped)
}

fun deriveClinicalAssessmentSummary(record: AnalysisRecord?): DerivedAssessmentSummary {
    val riskUpper = (record?.riskLevel ?: "Pending").uppercase(Locale.US)
    val badgeUpper = (record?.badgeText ?: "").uppercase(Locale.US)

    val isFailed = badgeUpper == "ANALYSIS FAILED" ||
        badgeUpper == "AI ERROR" ||
        riskUpper == "ANALYSIS FAILED" ||
        riskUpper == "FAILED" ||
        riskUpper == "ERROR"

    val rawConfidence = record?.confidence
    val isPending = !isFailed && (
        riskUpper == "PENDING" ||
            riskUpper == "UNKNOWN" ||
            rawConfidence == null ||
            rawConfidence <= 0.0 ||
            badgeUpper == "PENDING" ||
            badgeUpper == "CLINICAL DIAGNOSIS PENDING" ||
            badgeUpper == "EXPERIMENTAL INSTRUMENT SEGMENTATION" ||
            badgeUpper == "AI INTEGRATION PENDING"
        )

    val isLowRisk = !isFailed && !isPending && (
        record?.riskLevel == "Low" ||
            record?.riskLevel == "Normal" ||
            record?.badgeText == "AI Validated" ||
            record?.badgeText == "Normal" ||
            record?.badgeText == "Optimal Obturation"
        )
    val isHighRisk = !isFailed && !isPending && record?.riskLevel == "High"
    val isMediumRisk = !isFailed && !isPending && (
        record?.riskLevel == "Medium" || record?.riskLevel == "Moderate"
        )

    val expSeg = record?.experimentalSegmentation
    val maskPixels = expSeg?.maskPixels
    val regionCount = expSeg?.regionCount
    val largestRegionPixels = expSeg?.largestRegionPixels
    val coveragePct: String? = when {
        expSeg?.maskCoveragePercent != null ->
            String.format(Locale.US, "%.2f%%", expSeg.maskCoveragePercent)
        maskPixels != null && (expSeg?.inputSize ?: 0) > 0 -> {
            val sz = expSeg!!.inputSize!!
            String.format(Locale.US, "%.2f%%", (100.0 * maskPixels) / (sz * sz))
        }
        else -> null
    }

    val rawMaxProb = record?.maxProbability ?: expSeg?.maxProbability
    val maxProbabilityPct = formatPercentFromUnit(rawMaxProb)
    val meanMaskProbPct = formatPercentFromUnit(expSeg?.meanMaskProbability)
    val toothAxis = expSeg?.toothAxis

    // 0. Overall Risk Assessment (ONLY two states when inference succeeds; null on failure)
    val overallRisk: OverallRiskAssessmentState? = if (isFailed) {
        null
    } else if (!isPending) {
        if (isHighRisk || isMediumRisk) {
            val findingName = record?.badgeText?.ifBlank { "Clinical Risk Flagged" } ?: "Clinical Risk Flagged"
            OverallRiskAssessmentState(
                status = "Potential Risk Detected",
                description = "Suspected finding: $findingName.",
                tone = if (isHighRisk) AssessmentTone.DANGER else AssessmentTone.WARNING,
                suspectedFinding = findingName,
                recommendedAction = "Targeted clinical and radiographic evaluation recommended.",
                analysisStatus = "Analysis Complete"
            )
        } else {
            OverallRiskAssessmentState(
                status = "No Risk Signal Detected by Current Model",
                description = "Current instrument-separation model recorded no risk signal.",
                tone = AssessmentTone.SUCCESS,
                suspectedFinding = "No Separated Instrument Detected",
                recommendedAction = "Routine manual radiographic review recommended for canal anatomy and non-instrument findings.",
                analysisStatus = "Analysis Complete"
            )
        }
    } else if ((maskPixels != null && maskPixels > 0) ||
        (maskPixels == null && (!record?.overlayUrl.isNullOrBlank() || !expSeg?.overlayUrl.isNullOrBlank()))
    ) {
        val regionSummary = if (maskPixels != null) {
            val regionText = if (regionCount != null) {
                ", $regionCount region${if (regionCount == 1) "" else "s"}"
            } else {
                ""
            }
            " (mask: $maskPixels px$regionText)"
        } else {
            ""
        }
        OverallRiskAssessmentState(
            status = "Potential Risk Detected",
            description = "Suspected finding: Potential Instrument Separation (region highlighted by U-Net).",
            tone = AssessmentTone.WARNING,
            suspectedFinding = "Potential Instrument Separation",
            recommendedAction = "Targeted endodontic review of the highlighted region recommended$regionSummary.",
            analysisStatus = "Analysis Complete"
        )
    } else {
        OverallRiskAssessmentState(
            status = "No Risk Signal Detected by Current Model",
            description = "No highlighted instrument-separation region detected by the current U-Net model.",
            tone = AssessmentTone.SUCCESS,
            suspectedFinding = "No Separated Instrument Detected",
            recommendedAction = "Manual clinical and radiographic review required for canal anatomy and non-instrument findings.",
            analysisStatus = "Analysis Complete"
        )
    }

    // 1. Tooth Alignment Risk (independent from U-Net result)
    val toothAlignment: ClinicalAssessmentCardState = when {
        isFailed -> ClinicalAssessmentCardState(
            status = "Axis Extraction Unsuccessful",
            description = "Analysis failed before PCA orientation could be measured.",
            tone = AssessmentTone.DANGER
        )
        toothAxis?.status == "Experimental Axis Measured" && toothAxis.measuredAngleDeg != null -> ClinicalAssessmentCardState(
            status = String.format(Locale.US, "Experimental Orientation: %.2f°", toothAxis.measuredAngleDeg),
            description = "Principal axis angle relative to image vertical (uncalibrated).",
            tone = AssessmentTone.INFO
        )
        toothAxis?.status == "Axis Extraction Unsuccessful" -> ClinicalAssessmentCardState(
            status = "Axis Extraction Unsuccessful",
            description = toothAxis.reason ?: "Reliable single-tooth contour could not be isolated.",
            tone = AssessmentTone.NEUTRAL
        )
        else -> ClinicalAssessmentCardState(
            status = "Axis Extraction Unsuccessful",
            description = "OpenCV PCA orientation was not recorded for this historical scan.",
            tone = AssessmentTone.NEUTRAL
        )
    }

    // 2. Clinical Diagnosis
    val clinicalDiagnosis: ClinicalAssessmentCardState = when {
        isFailed -> ClinicalAssessmentCardState(
            status = "Analysis Failed",
            description = "Inference could not be completed.",
            tone = AssessmentTone.DANGER
        )
        !isPending -> {
            val confSuffix = if (rawConfidence != null && rawConfidence > 0.0) {
                val confDisplay = if (rawConfidence % 1.0 == 0.0) {
                    "${rawConfidence.toInt()}% Confidence"
                } else {
                    String.format(Locale.US, "%.1f%% Confidence", rawConfidence)
                }
                " ($confDisplay)"
            } else {
                ""
            }
            ClinicalAssessmentCardState(
                status = "${record?.badgeText?.ifBlank { "Assessed" } ?: "Assessed"}$confSuffix",
                description = "Recorded assessment from validated model output.",
                tone = when {
                    isHighRisk -> AssessmentTone.DANGER
                    isMediumRisk -> AssessmentTone.WARNING
                    else -> AssessmentTone.SUCCESS
                }
            )
        }
        maskPixels != null && maskPixels > 0 -> {
            val parts = mutableListOf("Experimental Potential Instrument Separation")
            if (regionCount != null) parts.add("Regions: $regionCount")
            if (largestRegionPixels != null) parts.add("Largest: $largestRegionPixels px")
            if (maxProbabilityPct != null) parts.add("Max prob: $maxProbabilityPct")
            if (meanMaskProbPct != null) parts.add("Mean: $meanMaskProbPct")
            ClinicalAssessmentCardState(
                status = "Highlighted Region Detected",
                description = "${parts.joinToString(" • ")}.",
                tone = AssessmentTone.INFO
            )
        }
        maskPixels == 0 -> ClinicalAssessmentCardState(
            status = "No Highlighted Region Detected",
            description = "Experimental scan summary • Regions: 0 • Largest: 0 px • Max prob: ${maxProbabilityPct ?: "Not Available"} • Mean: N/A.",
            tone = AssessmentTone.NEUTRAL
        )
        else -> ClinicalAssessmentCardState(
            status = "Pending Validation",
            description = "Segmentation counts were not recorded on this historical scan.",
            tone = AssessmentTone.NEUTRAL
        )
    }

    // 3. Procedural Risk Status
    val proceduralRisk: ClinicalAssessmentCardState = when {
        isFailed -> ClinicalAssessmentCardState(
            status = "Unavailable",
            description = "Could not evaluate procedural status due to inference error.",
            tone = AssessmentTone.DANGER
        )
        !isPending -> ClinicalAssessmentCardState(
            status = when {
                isHighRisk -> "High Risk"
                isMediumRisk -> "Moderate Risk"
                isLowRisk -> "Normal / Low Risk"
                else -> record?.riskLevel ?: "Assessed"
            },
            description = "Recorded procedural risk classification.",
            tone = when {
                isHighRisk -> AssessmentTone.DANGER
                isMediumRisk -> AssessmentTone.WARNING
                else -> AssessmentTone.SUCCESS
            }
        )
        maskPixels != null && maskPixels > 0 -> {
            val parts = mutableListOf("Mask: $maskPixels px")
            if (coveragePct != null) parts.add("Coverage: $coveragePct")
            if (largestRegionPixels != null) parts.add("Largest: $largestRegionPixels px")
            ClinicalAssessmentCardState(
                status = "Highlighted Region Requires Review",
                description = "${parts.joinToString(" • ")}.",
                tone = AssessmentTone.INFO
            )
        }
        maskPixels == 0 -> ClinicalAssessmentCardState(
            status = "Manual Radiographic Review Required",
            description = "Mask: 0 px • Coverage: ${coveragePct ?: "0.00%"} • Largest: 0 px.",
            tone = AssessmentTone.NEUTRAL
        )
        else -> ClinicalAssessmentCardState(
            status = "Manual Radiographic Review Required",
            description = "Segmentation coverage was not recorded on this historical scan.",
            tone = AssessmentTone.NEUTRAL
        )
    }

    val analysisStatus = if (isFailed) "Analysis Failed" else "Analysis Complete"

    val historyRow: HistoryRowSummary = if (isFailed || overallRisk == null) {
        HistoryRowSummary(
            identifiedFinding = "Failed",
            findingTone = AssessmentTone.DANGER,
            overallRiskStatus = "Failed",
            overallRiskTone = AssessmentTone.DANGER,
            maxProbabilityText = "—",
            analysisStatus = "Failed",
            analysisStatusTone = AssessmentTone.DANGER,
            searchableText = "${record?.patientId.orEmpty()} ${record?.patientName.orEmpty()} ${record?.toothInfo.orEmpty()} Failed".lowercase(Locale.US)
        )
    } else {
        val isDetected = overallRisk.status == "Potential Risk Detected"
        val identifiedFinding = if (isDetected) {
            overallRisk.suspectedFinding ?: "Potential Instrument Separation"
        } else {
            "No Region Highlighted"
        }
        val maxProbabilityText = maxProbabilityPct ?: if (!isPending && rawConfidence != null) {
            String.format(Locale.US, "%.1f%%", rawConfidence)
        } else {
            "N/A"
        }
        HistoryRowSummary(
            identifiedFinding = identifiedFinding,
            findingTone = if (isDetected) overallRisk.tone else AssessmentTone.NEUTRAL,
            overallRiskStatus = overallRisk.status,
            overallRiskTone = overallRisk.tone,
            maxProbabilityText = maxProbabilityText,
            analysisStatus = "Completed",
            analysisStatusTone = AssessmentTone.SUCCESS,
            searchableText = "${record?.patientId.orEmpty()} ${record?.patientName.orEmpty()} ${record?.toothInfo.orEmpty()} ${record?.badgeText.orEmpty()} $identifiedFinding ${overallRisk.status} Completed".lowercase(Locale.US)
        )
    }

    return DerivedAssessmentSummary(
        isFailed = isFailed,
        isPending = isPending,
        analysisStatus = analysisStatus,
        maxProbabilityPct = maxProbabilityPct,
        overallRisk = overallRisk,
        toothAlignment = toothAlignment,
        clinicalDiagnosis = clinicalDiagnosis,
        proceduralRisk = proceduralRisk,
        historyRow = historyRow
    )
}

fun calculateDashboardStats(history: List<AnalysisRecord>): DashboardStats {
    val completedScans = history.filter { record ->
        val summary = deriveClinicalAssessmentSummary(record)
        !summary.isFailed && record.experimentalSegmentation?.maskPixels != null
    }
    val distinctPatients = completedScans.map { record ->
        val pid = record.patientId.trim().lowercase(Locale.US)
        val pname = record.patientName.trim().lowercase(Locale.US)
        when {
            pid.isNotEmpty() -> "id:$pid"
            pname.isNotEmpty() -> "name:$pname"
            else -> "row:${record.id}"
        }
    }.toSet()

    val riskCases = completedScans.count { (it.experimentalSegmentation?.maskPixels ?: 0) > 0 }
    val routineCases = completedScans.count { it.experimentalSegmentation?.maskPixels == 0 }
    return DashboardStats(
        patientsScanned = distinctPatients.size,
        riskCases = riskCases,
        routineCases = routineCases
    )
}
