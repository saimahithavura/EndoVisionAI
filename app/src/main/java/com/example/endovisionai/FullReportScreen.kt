package com.example.endovisionai

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.FileDownload
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import com.example.endovisionai.ui.theme.AppTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

private fun formatReportDate(raw: String): String {
    if (raw.isBlank()) return "N/A"
    return raw.replace("T", " ").substringBefore(".")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FullReportScreen(
    record: AnalysisRecord?,
    userProfile: UserProfile? = null,
    onBackClick: () -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(
            AppTheme.colors.gradientStart,
            AppTheme.colors.gradientMid1,
            AppTheme.colors.gradientMid2,
            AppTheme.colors.gradientEnd
        )
    )

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    var isGeneratingPdf by remember { mutableStateOf(false) }
    var isSharingPdf by remember { mutableStateOf(false) }
    var isPrinting by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        t("Diagnostic Assessment Record"),
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.secondary,
                        fontSize = 17.sp
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Back",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent)
            )
        },
        containerColor = Color.Transparent
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(backgroundGradient)
                .padding(paddingValues)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (record == null) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Default.Warning, contentDescription = "Error", modifier = Modifier.size(44.dp), tint = AppTheme.colors.danger)
                        Spacer(modifier = Modifier.height(10.dp))
                        Text("Report Not Found", color = AppTheme.colors.danger, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            "The requested diagnostic record does not exist or has been cleared.",
                            color = AppTheme.colors.textSecondary,
                            fontSize = 12.5.sp,
                            textAlign = TextAlign.Center
                        )
                    }
                }
                return@Column
            }

            val assessment = remember(record) { deriveClinicalAssessmentSummary(record) }
            val expSeg = record.experimentalSegmentation
            val imageQuality = record.imageQuality ?: expSeg?.imageQuality
            val overlaySrc = record.overlayUrl ?: expSeg?.overlayUrl
            val hasIdentifiedTooth = record.toothInfo.isNotBlank() && record.toothInfo != "Pending Identification"
            val clinicalFindings = remember(record) { filterClinicalFindings(record.diagnoses) }
            val hasExperimentalSeg = !overlaySrc.isNullOrBlank() || assessment.maxProbabilityPct != null || expSeg != null || imageQuality != null
            val hasCompletedExpSeg = !assessment.isFailed && (!overlaySrc.isNullOrBlank() || expSeg?.status == "Experimental")

            val hospitalName = record.hospital.ifBlank { userProfile?.hospital?.ifBlank { "Dental Care Center" } ?: "Dental Care Center" }
            val doctorName = record.doctorName.ifBlank { userProfile?.name?.ifBlank { "Clinician" } ?: "Clinician" }

            // Top Action Row matching Web ReportViewer (Print, Share PDF, Download PDF)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        if (!isPrinting && !isGeneratingPdf && !isSharingPdf) {
                            isPrinting = true
                            coroutineScope.launch {
                                printReportPdf(context, record, userProfile)
                                isPrinting = false
                            }
                        }
                    },
                    enabled = !isPrinting && !isGeneratingPdf && !isSharingPdf,
                    modifier = Modifier.weight(1f).height(42.dp),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 8.dp)
                ) {
                    Icon(Icons.Default.Print, null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (isPrinting) "..." else t("Print"), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }

                OutlinedButton(
                    onClick = {
                        if (!isSharingPdf && !isGeneratingPdf) {
                            isSharingPdf = true
                            coroutineScope.launch {
                                val uri = generateReportPdf(context, record, userProfile)
                                isSharingPdf = false
                                if (uri != null) {
                                    sharePdf(context, uri, record)
                                } else {
                                    Toast.makeText(context, "Failed to generate PDF", Toast.LENGTH_SHORT).show()
                                }
                            }
                        }
                    },
                    enabled = !isSharingPdf && !isGeneratingPdf,
                    modifier = Modifier.weight(1f).height(42.dp),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 8.dp)
                ) {
                    Icon(Icons.Default.Share, null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (isSharingPdf) "..." else t("Share"), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }

                Button(
                    onClick = {
                        if (!isGeneratingPdf && !isSharingPdf) {
                            isGeneratingPdf = true
                            coroutineScope.launch {
                                val success = downloadReportPdf(context, record, userProfile)
                                isGeneratingPdf = false
                                if (success) {
                                    Toast.makeText(context, "Report PDF saved to Downloads", Toast.LENGTH_LONG).show()
                                } else {
                                    Toast.makeText(context, "Failed to download report", Toast.LENGTH_SHORT).show()
                                }
                            }
                        }
                    },
                    enabled = !isGeneratingPdf && !isSharingPdf,
                    modifier = Modifier.weight(1.2f).height(42.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 8.dp)
                ) {
                    Icon(Icons.Default.FileDownload, null, tint = Color.White, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (isGeneratingPdf) "..." else t("Download PDF"), fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Color.White)
                }
            }

            // Clinical A4 Document Sheet (matches Web ReportViewer & Backend Print View)
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = Color.White,
                shape = RoundedCornerShape(8.dp),
                border = BorderStroke(1.dp, Color(0xFFCBD5E1)),
                shadowElevation = 2.dp
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp)
                ) {
                    // 1. HOSPITAL LETTERHEAD & REPORT HEADER
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text(
                                text = hospitalName.uppercase(),
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color(0xFF0F172A),
                                lineHeight = 18.sp
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "Department of Endodontics & Radiodiagnosis",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Medium,
                                color = Color(0xFF475569)
                            )
                            Text(
                                text = "Reporting Clinician: $doctorName",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Medium,
                                color = Color(0xFF475569)
                            )
                        }

                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                text = "ENDOVISION AI — DIAGNOSTIC REPORT",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color(0xFF1E3A8A),
                                textAlign = TextAlign.End
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = "Report ID: #RPT-${record.id}",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF475569)
                            )
                            Text(
                                text = "Date: ${formatReportDate(record.createdAt)}",
                                fontSize = 9.5.sp,
                                color = Color(0xFF475569)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    HorizontalDivider(thickness = 2.dp, color = Color(0xFF1E3A8A))
                    Spacer(modifier = Modifier.height(12.dp))

                    // SECTION I: PATIENT & CLINICAL DEMOGRAPHICS
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        color = Color(0xFFF8FAFC),
                        shape = RoundedCornerShape(6.dp),
                        border = BorderStroke(1.dp, Color(0xFFCBD5E1))
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                DemoCell(
                                    label = "Patient Name",
                                    value = record.patientName.ifBlank { "Registered Patient" },
                                    modifier = Modifier.weight(1f)
                                )
                                DemoCell(
                                    label = "Patient ID",
                                    value = "#${record.patientId}",
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                DemoCell(
                                    label = "Age / Gender",
                                    value = "${record.age.ifBlank { "N/A" }} / ${record.gender.ifBlank { "N/A" }}",
                                    modifier = Modifier.weight(1f)
                                )
                                DemoCell(
                                    label = "Previous Treatment",
                                    value = record.previousTreatments.ifBlank { "None Reported" },
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (hasIdentifiedTooth) {
                                    DemoCell(
                                        label = "Target Tooth",
                                        value = record.toothInfo,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                DemoCell(
                                    label = "Image Modality",
                                    value = "Digital Periapical Radiograph (RVG)",
                                    modifier = Modifier.weight(1f)
                                )
                                if (!hasIdentifiedTooth) {
                                    DemoCell(
                                        label = "Image Quality",
                                        value = imageQuality?.let { "${it.rating} (${it.resolution})" } ?: "Unavailable (Source Missing)",
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (hasIdentifiedTooth) {
                                    DemoCell(
                                        label = "Image Quality",
                                        value = imageQuality?.let { "${it.rating} (${it.resolution})" } ?: "Unavailable (Source Missing)",
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "Evaluation Status",
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color(0xFF64748B)
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    val statusLabel = when {
                                        assessment.isFailed -> "Analysis Failed"
                                        hasCompletedExpSeg && assessment.isPending -> "AI Analysis Complete (Experimental)"
                                        assessment.isPending -> assessment.analysisStatus
                                        record.riskLevel == "High" -> "HIGH RISK"
                                        record.riskLevel == "Medium" || record.riskLevel == "Moderate" -> "MODERATE"
                                        else -> "NORMAL"
                                    }
                                    val statusTone = when {
                                        assessment.isFailed || record.riskLevel == "High" -> AssessmentTone.DANGER
                                        hasCompletedExpSeg && assessment.isPending -> AssessmentTone.INFO
                                        assessment.isPending -> AssessmentTone.SUCCESS
                                        record.riskLevel == "Medium" || record.riskLevel == "Moderate" -> AssessmentTone.WARNING
                                        else -> AssessmentTone.SUCCESS
                                    }
                                    val statusColors = getAssessmentToneColors(statusTone)
                                    Surface(
                                        color = statusColors.background,
                                        shape = RoundedCornerShape(4.dp),
                                        border = BorderStroke(1.dp, statusColors.border)
                                    ) {
                                        Text(
                                            text = statusLabel,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = statusColors.content,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // SECTION II: SIDE-BY-SIDE RADIOGRAPHIC SCAN & SEGMENTATION VIEW
                    ReportSectionHeader("RADIOGRAPHIC SCAN & SEGMENTATION VIEW")
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .border(1.dp, Color(0xFFCBD5E1), RoundedCornerShape(6.dp))
                                .background(Color(0xFFF8FAFC), RoundedCornerShape(6.dp))
                                .padding(8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(145.dp)
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(Color(0xFF0F172A)),
                                contentAlignment = Alignment.Center
                            ) {
                                RadiographImage(
                                    imageUrl = record.imageUrl,
                                    contentDescription = "Original Dental X-Ray",
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Fit
                                )
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "Original Dental X-Ray",
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF475569),
                                textAlign = TextAlign.Center
                            )
                        }

                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .border(1.dp, Color(0xFFCBD5E1), RoundedCornerShape(6.dp))
                                .background(Color(0xFFF8FAFC), RoundedCornerShape(6.dp))
                                .padding(8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(145.dp)
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(Color(0xFF0F172A)),
                                contentAlignment = Alignment.Center
                            ) {
                                if (!overlaySrc.isNullOrBlank()) {
                                    RadiographImage(
                                        imageUrl = overlaySrc,
                                        contentDescription = "Red Segmentation Highlight Overlay",
                                        modifier = Modifier.fillMaxSize(),
                                        contentScale = ContentScale.Fit
                                    )
                                } else {
                                    Text(
                                        text = "Overlay not generated",
                                        fontSize = 10.sp,
                                        fontStyle = FontStyle.Italic,
                                        color = Color(0xFF94A3B8),
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.padding(8.dp)
                                    )
                                }
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "Red Segmentation Highlight Overlay (Experimental)",
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF475569),
                                textAlign = TextAlign.Center
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // SECTION III: CLINICAL RISK ASSESSMENT (4 CARDS OR FAILURE NOTICE)
                    ReportSectionHeader("CLINICAL RISK ASSESSMENT")
                    if (assessment.isFailed || assessment.overallRisk == null) {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            color = Color(0xFFFEF2F2),
                            shape = RoundedCornerShape(6.dp),
                            border = BorderStroke(1.dp, Color(0xFFFECACA))
                        ) {
                            Text(
                                text = "Inference Failed: Automated ML inference could not be completed after automatic retry. No overall risk assessment was generated for this scan. Please re-run analysis from the X-Ray Upload screen.",
                                fontSize = 10.5.sp,
                                color = Color(0xFF991B1B),
                                lineHeight = 14.5.sp,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ReportAssessmentCard(
                                    title = "Overall Risk Assessment",
                                    status = assessment.overallRisk.status,
                                    description = assessment.overallRisk.description,
                                    tone = assessment.overallRisk.tone,
                                    modifier = Modifier.weight(1f)
                                )
                                ReportAssessmentCard(
                                    title = "Tooth Alignment Risk",
                                    status = assessment.toothAlignment.status,
                                    description = assessment.toothAlignment.description,
                                    tone = assessment.toothAlignment.tone,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ReportAssessmentCard(
                                    title = "Clinical Diagnosis",
                                    status = assessment.clinicalDiagnosis.status,
                                    description = assessment.clinicalDiagnosis.description,
                                    tone = assessment.clinicalDiagnosis.tone,
                                    modifier = Modifier.weight(1f)
                                )
                                ReportAssessmentCard(
                                    title = "Procedural Risk Status",
                                    status = assessment.proceduralRisk.status,
                                    description = assessment.proceduralRisk.description,
                                    tone = assessment.proceduralRisk.tone,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }
                    }

                    // SECTION IV: EXPERIMENTAL AI SEGMENTATION & QUALITY METRICS
                    if (hasExperimentalSeg) {
                        Spacer(modifier = Modifier.height(14.dp))
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            color = Color(0xFFF8FAFC),
                            shape = RoundedCornerShape(6.dp),
                            border = BorderStroke(1.dp, Color(0xFF94A3B8))
                        ) {
                            Column(
                                modifier = Modifier.padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("EXPERIMENTAL AI SEGMENTATION", fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
                                    Surface(color = Color(0xFFE2E8F0), shape = RoundedCornerShape(999.dp)) {
                                        Text("Research Output Only", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = Color(0xFF334155), modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                                    }
                                }
                                HorizontalDivider(color = Color(0xFFE2E8F0))

                                val pipelineLabel = when {
                                    assessment.isFailed -> "Analysis Failed"
                                    hasCompletedExpSeg -> "AI Analysis Complete (Experimental)"
                                    else -> assessment.analysisStatus
                                }
                                ReportKeyValueRow("AI Pipeline Status", pipelineLabel, false)
                                ReportKeyValueRow("Segmentation Model", expSeg?.model ?: if (hasCompletedExpSeg) "UNet (Experimental)" else "Not Available", false)
                                ReportKeyValueRow("Segmentation Target", expSeg?.target ?: "Not Available", false)
                                ReportKeyValueRow("Maximum Pixel Prediction Probability", assessment.maxProbabilityPct ?: "Not Available", false)
                                ReportKeyValueRow("Segmented Mask Pixel Count", expSeg?.maskPixels?.let { "$it pixels" } ?: "Not Available", false)
                                ReportKeyValueRow("Model Input Resolution", expSeg?.inputSize?.let { "$it × $it" } ?: "Not Available", false)

                                if (imageQuality != null) {
                                    ReportKeyValueRow("Image Quality Rating", "${imageQuality.rating} (${imageQuality.exposureStatus})", false)
                                    ReportKeyValueRow("Original Resolution", imageQuality.resolution, false)
                                    ReportKeyValueRow(
                                        "Sharpness / Brightness / Contrast",
                                        String.format(
                                            Locale.US,
                                            "Laplacian %.1f • Mean %.1f • Std %.1f",
                                            imageQuality.laplacianVariance,
                                            imageQuality.brightnessMean,
                                            imageQuality.contrastStd
                                        ),
                                        false
                                    )
                                    ReportKeyValueRow(
                                        "Exposure Clipping",
                                        String.format(
                                            Locale.US,
                                            "Dark (<15): %.1f%% • Bright (>240): %.1f%%",
                                            imageQuality.underexposedPercent,
                                            imageQuality.overexposedPercent
                                        ),
                                        false
                                    )
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("Overall Risk Status:", fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
                                    val statusTone = if (assessment.isFailed || assessment.overallRisk == null) AssessmentTone.DANGER else assessment.overallRisk.tone
                                    val statusColors = getAssessmentToneColors(statusTone)
                                    Surface(color = statusColors.background, shape = RoundedCornerShape(999.dp), border = BorderStroke(1.dp, statusColors.border)) {
                                        Text(
                                            text = if (assessment.isFailed || assessment.overallRisk == null) "Analysis Failed" else assessment.overallRisk.status,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = statusColors.content,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                        )
                                    }
                                }

                                val findingTone = if (assessment.isFailed || assessment.overallRisk == null) AssessmentTone.DANGER else assessment.overallRisk.tone
                                val findingColors = getAssessmentToneColors(findingTone)
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    color = Color.White,
                                    shape = RoundedCornerShape(5.dp),
                                    border = BorderStroke(1.dp, Color(0xFFCBD5E1))
                                ) {
                                    Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text("Identified Finding", fontSize = 9.5.sp, fontWeight = FontWeight.Bold, color = Color(0xFF475569))
                                        if (assessment.isFailed || assessment.overallRisk == null) {
                                            Text("Unavailable — Automated inference failed. Please re-run analysis or review manually.", fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = findingColors.content)
                                        } else {
                                            Text(assessment.overallRisk.suspectedFinding ?: assessment.overallRisk.status, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = findingColors.content)
                                            Text(assessment.overallRisk.recommendedAction, fontSize = 10.sp, color = Color(0xFF475569), lineHeight = 13.5.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // SECTION V: CONFIRMED CLINICAL FINDINGS TABLE (IF ANY)
                    if (clinicalFindings.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(14.dp))
                        ReportSectionHeader("DETAILED ENDODONTIC FINDINGS")
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0xFFF8FAFC))
                                .padding(horizontal = 6.dp, vertical = 6.dp)
                        ) {
                            Text("Diagnostic Parameter", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF475569), modifier = Modifier.weight(0.32f))
                            Text("Status", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF475569), modifier = Modifier.weight(0.22f))
                            Text("Clinical Observation", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF475569), modifier = Modifier.weight(0.46f))
                        }
                        HorizontalDivider(thickness = 1.5.dp, color = Color(0xFFCBD5E1))
                        clinicalFindings.forEach { d ->
                            val stColor = when {
                                d.status == "Optimal" || d.status == "None" -> Color(0xFF059669)
                                d.status == "Analysis Failed" || record.riskLevel == "High" -> Color(0xFFDC2626)
                                else -> Color(0xFFD97706)
                            }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 6.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.Top
                            ) {
                                Text(d.finding, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF334155), modifier = Modifier.weight(0.32f).padding(end = 4.dp))
                                Text(d.status, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = stColor, modifier = Modifier.weight(0.22f).padding(end = 4.dp))
                                Text(d.details, fontSize = 10.sp, color = Color(0xFF475569), lineHeight = 13.5.sp, modifier = Modifier.weight(0.46f))
                            }
                            HorizontalDivider(thickness = 1.dp, color = Color(0xFFE2E8F0))
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    // FOOTER & SIGN-OFF (unboxed concise experimental footer + signature)
                    HorizontalDivider(thickness = 1.dp, color = Color(0xFFE2E8F0))
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = EXPERIMENTAL_FOOTER_LINE,
                        fontSize = 9.5.sp,
                        color = Color(0xFF64748B)
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Attending Clinician Signature: ______________________ ($doctorName)",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF0F172A),
                        textAlign = TextAlign.End,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
private fun ReportAssessmentCard(
    title: String,
    status: String,
    description: String,
    tone: AssessmentTone,
    modifier: Modifier = Modifier
) {
    val colors = getAssessmentToneColors(tone)
    Surface(
        modifier = modifier,
        color = Color(0xFFF8FAFC),
        shape = RoundedCornerShape(6.dp),
        border = BorderStroke(1.dp, Color(0xFFCBD5E1))
    ) {
        Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
            Text(status, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = colors.content)
            Text(description, fontSize = 9.5.sp, color = Color(0xFF475569), lineHeight = 12.5.sp)
        }
    }
}

@Composable
private fun DemoCell(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier = modifier) {
        Text(text = label, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF64748B))
        Spacer(modifier = Modifier.height(1.dp))
        Text(text = value, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A), lineHeight = 13.sp)
    }
}

@Composable
private fun ReportSectionHeader(title: String) {
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(text = title, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
        Spacer(modifier = Modifier.height(3.dp))
        HorizontalDivider(thickness = 1.dp, color = Color(0xFFE2E8F0))
        Spacer(modifier = Modifier.height(6.dp))
    }
}

@Composable
private fun ReportKeyValueRow(label: String, value: String, isUnavailable: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            color = Color(0xFF0F172A),
            modifier = Modifier.weight(0.46f).padding(end = 4.dp)
        )
        Text(
            text = value,
            fontSize = 10.sp,
            fontWeight = if (isUnavailable) FontWeight.Normal else FontWeight.Medium,
            fontStyle = if (isUnavailable) FontStyle.Italic else FontStyle.Normal,
            color = if (isUnavailable) Color(0xFF64748B) else Color(0xFF334155),
            modifier = Modifier.weight(0.54f)
        )
    }
}

// --- A4 PDF Generation, Print, Download & File Sharing ---

private fun loadBitmapForPdf(imageUrl: String?): Bitmap? {
    if (imageUrl.isNullOrBlank()) return null
    decodeBase64Image(imageUrl)?.let { return it }
    val resolved = NetworkService.resolveMediaUrl(imageUrl) ?: return null
    if (!resolved.startsWith("http")) return null
    var conn: HttpURLConnection? = null
    return try {
        conn = (URL(resolved).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 8000
        }
        NetworkService.getToken()?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        if (conn.responseCode >= 400) return null
        val maxImageBytes = 12 * 1024 * 1024
        val output = java.io.ByteArrayOutputStream()
        conn.inputStream.use { input ->
            val buf = ByteArray(16384)
            var total = 0
            while (true) {
                val read = input.read(buf)
                if (read == -1) break
                total += read
                if (total > maxImageBytes) return null
                output.write(buf, 0, read)
            }
        }
        decodeByteArrayDownsampled(output.toByteArray(), maxDimension = 1280)
    } catch (_: OutOfMemoryError) {
        System.gc()
        null
    } catch (_: Exception) {
        null
    } finally {
        conn?.disconnect()
    }
}

private fun drawWrappedText(
    canvas: Canvas,
    text: String,
    x: Float,
    startY: Float,
    maxWidth: Float,
    lineHeight: Float,
    paint: Paint
): Float {
    var y = startY
    var remaining = text
    while (remaining.isNotEmpty()) {
        val count = paint.breakText(remaining, true, maxWidth, null)
        if (count <= 0) break
        canvas.drawText(remaining.substring(0, count), x, y, paint)
        remaining = remaining.substring(count).trimStart()
        y += lineHeight
    }
    return y
}

private fun drawBitmapBox(
    canvas: Canvas,
    bitmap: Bitmap?,
    x: Float,
    y: Float,
    w: Float,
    h: Float,
    emptyText: String,
    caption: String,
    borderPaint: Paint,
    subPaint: Paint,
    captionPaint: Paint
) {
    val bgPaint = Paint().apply { color = android.graphics.Color.rgb(15, 23, 42) }
    canvas.drawRect(x, y, x + w, y + h, bgPaint)
    canvas.drawRect(x, y, x + w, y + h, borderPaint)
    if (bitmap != null) {
        val scale = minOf((w - 8f) / bitmap.width.coerceAtLeast(1), (h - 8f) / bitmap.height.coerceAtLeast(1))
        val drawW = (bitmap.width * scale).toInt().coerceAtLeast(1)
        val drawH = (bitmap.height * scale).toInt().coerceAtLeast(1)
        val dx = (x + (w - drawW) / 2f).toInt()
        val dy = (y + (h - drawH) / 2f).toInt()
        canvas.drawBitmap(bitmap, null, Rect(dx, dy, dx + drawW, dy + drawH), null)
    } else {
        val msgPaint = Paint(subPaint).apply { textAlign = Paint.Align.CENTER }
        canvas.drawText(emptyText, x + w / 2f, y + h / 2f, msgPaint)
    }
    canvas.drawText(caption, x + w / 2f, y + h + 12f, captionPaint)
}

private suspend fun generatePdfDocument(
    context: Context,
    record: AnalysisRecord,
    userProfile: UserProfile? = null
): PdfDocument {
    return withContext(Dispatchers.IO) {
        val pdfDocument = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        val page = pdfDocument.startPage(pageInfo)
        val canvas: Canvas = page.canvas

        val assessment = deriveClinicalAssessmentSummary(record)
        val expSeg = record.experimentalSegmentation
        val imageQuality = record.imageQuality ?: expSeg?.imageQuality
        val overlaySrc = record.overlayUrl ?: expSeg?.overlayUrl
        val hasExperimentalSeg = !overlaySrc.isNullOrBlank() || assessment.maxProbabilityPct != null || expSeg != null || imageQuality != null
        val hasCompletedExpSeg = !assessment.isFailed && (!overlaySrc.isNullOrBlank() || expSeg?.status == "Experimental")
        val clinicalFindings = filterClinicalFindings(record.diagnoses)

        val margin = 34f
        val contentWidth = 595f - margin * 2
        val hospitalName = record.hospital.ifBlank { userProfile?.hospital?.ifBlank { "Dental Care Center" } ?: "Dental Care Center" }
        val doctorName = record.doctorName.ifBlank { userProfile?.name?.ifBlank { "Clinician" } ?: "Clinician" }

        val titlePaint = Paint().apply {
            color = android.graphics.Color.rgb(15, 23, 42)
            textSize = 13.5f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            isAntiAlias = true
        }
        val blueHeaderPaint = Paint().apply {
            color = android.graphics.Color.rgb(30, 58, 138)
            textSize = 10f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
            isAntiAlias = true
        }
        val rightMetaPaint = Paint().apply {
            color = android.graphics.Color.rgb(71, 85, 105)
            textSize = 9f
            textAlign = Paint.Align.RIGHT
            isAntiAlias = true
        }
        val subPaint = Paint().apply {
            color = android.graphics.Color.rgb(71, 85, 105)
            textSize = 9f
            isAntiAlias = true
        }
        val sectionPaint = Paint().apply {
            color = android.graphics.Color.rgb(15, 23, 42)
            textSize = 9.5f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            isAntiAlias = true
        }
        val labelPaint = Paint().apply {
            color = android.graphics.Color.rgb(100, 116, 139)
            textSize = 8f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            isAntiAlias = true
        }
        val valuePaint = Paint().apply {
            color = android.graphics.Color.rgb(15, 23, 42)
            textSize = 8.8f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            isAntiAlias = true
        }
        val bodyPaint = Paint().apply {
            color = android.graphics.Color.rgb(51, 65, 85)
            textSize = 8.3f
            isAntiAlias = true
        }
        val captionPaint = Paint().apply {
            color = android.graphics.Color.rgb(71, 85, 105)
            textSize = 8.2f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
            isAntiAlias = true
        }
        val linePaint = Paint().apply {
            color = android.graphics.Color.rgb(226, 232, 240)
            strokeWidth = 1f
        }
        val demoBgPaint = Paint().apply { color = android.graphics.Color.rgb(248, 250, 252) }
        val demoBorderPaint = Paint().apply {
            color = android.graphics.Color.rgb(203, 213, 225)
            style = Paint.Style.STROKE
            strokeWidth = 1f
        }

        var y = 36f

        // 1. Letterhead
        canvas.drawText(hospitalName.uppercase(), margin, y, titlePaint)
        canvas.drawText("ENDOVISION AI — DIAGNOSTIC REPORT", 595f - margin, y, blueHeaderPaint)
        y += 13f
        canvas.drawText("Department of Endodontics & Radiodiagnosis", margin, y, subPaint)
        canvas.drawText("Report ID: #RPT-${record.id}", 595f - margin, y, rightMetaPaint)
        y += 12f
        canvas.drawText("Reporting Clinician: $doctorName", margin, y, subPaint)
        canvas.drawText("Date: ${formatReportDate(record.createdAt)}", 595f - margin, y, rightMetaPaint)
        y += 9f

        val headerLinePaint = Paint().apply {
            color = android.graphics.Color.rgb(30, 58, 138)
            strokeWidth = 2f
        }
        canvas.drawLine(margin, y, 595f - margin, y, headerLinePaint)
        y += 14f

        // 2. Demographics Box
        val demoTop = y
        val demoHeight = 68f
        canvas.drawRect(margin, demoTop, 595f - margin, demoTop + demoHeight, demoBgPaint)
        canvas.drawRect(margin, demoTop, 595f - margin, demoTop + demoHeight, demoBorderPaint)

        val colW = contentWidth / 4f
        val row1Y = demoTop + 15f
        val row2Y = demoTop + 44f
        val hasTooth = record.toothInfo.isNotBlank() && record.toothInfo != "Pending Identification"

        val row1 = listOf(
            "Patient Name" to record.patientName.ifBlank { "Registered Patient" },
            "Patient ID" to "#${record.patientId}",
            "Age / Gender" to "${record.age.ifBlank { "N/A" }} / ${record.gender.ifBlank { "N/A" }}",
            if (hasTooth) ("Target Tooth" to record.toothInfo) else ("Previous Treatment" to record.previousTreatments.ifBlank { "None Reported" })
        )
        row1.forEachIndexed { idx, (lbl, valText) ->
            val cx = margin + 8f + idx * colW
            canvas.drawText(lbl, cx, row1Y, labelPaint)
            canvas.drawText(valText.take(22), cx, row1Y + 11f, valuePaint)
        }

        val statusLabel = when {
            assessment.isFailed -> "Analysis Failed"
            hasCompletedExpSeg && assessment.isPending -> "AI Analysis Complete (Exp.)"
            assessment.isPending -> assessment.analysisStatus
            record.riskLevel == "High" -> "HIGH RISK"
            record.riskLevel == "Medium" || record.riskLevel == "Moderate" -> "MODERATE"
            else -> "NORMAL"
        }
        val statusTone = when {
            assessment.isFailed || record.riskLevel == "High" -> AssessmentTone.DANGER
            hasCompletedExpSeg && assessment.isPending -> AssessmentTone.INFO
            assessment.isPending -> AssessmentTone.SUCCESS
            record.riskLevel == "Medium" || record.riskLevel == "Moderate" -> AssessmentTone.WARNING
            else -> AssessmentTone.SUCCESS
        }

        val row2 = listOf(
            "Image Modality" to "Digital Periapical (RVG)",
            "Image Quality" to (imageQuality?.let { "${it.rating} (${it.resolution})" } ?: "Unavailable"),
            if (hasTooth) ("Previous Treatment" to record.previousTreatments.ifBlank { "None Reported" }) else ("Report Scope" to "Experimental AI Review"),
            "Evaluation Status" to statusLabel
        )
        row2.forEachIndexed { idx, (lbl, valText) ->
            val cx = margin + 8f + idx * colW
            canvas.drawText(lbl, cx, row2Y, labelPaint)
            if (idx == 3) {
                val stPaint = Paint(valuePaint).apply { color = getAssessmentToneColors(statusTone).content.toArgb() }
                canvas.drawText(valText.take(26), cx, row2Y + 11f, stPaint)
            } else {
                canvas.drawText(valText.take(22), cx, row2Y + 11f, valuePaint)
            }
        }
        y = demoTop + demoHeight + 16f

        // 3. Side-by-Side Original X-Ray & Red Overlay
        canvas.drawText("RADIOGRAPHIC SCAN & SEGMENTATION VIEW", margin, y, sectionPaint)
        y += 5f
        canvas.drawLine(margin, y, 595f - margin, y, linePaint)
        y += 9f

        val boxW = (contentWidth - 14f) / 2f
        val boxH = 128f
        val origBitmap = loadBitmapForPdf(record.imageUrl)
        val overlayBitmap = loadBitmapForPdf(overlaySrc)

        drawBitmapBox(canvas, origBitmap, margin, y, boxW, boxH, "Dental Radiograph", "Original Dental X-Ray", demoBorderPaint, subPaint, captionPaint)
        drawBitmapBox(canvas, overlayBitmap, margin + boxW + 14f, y, boxW, boxH, "Overlay Not Generated", "Red Segmentation Highlight Overlay (Exp.)", demoBorderPaint, subPaint, captionPaint)
        y += boxH + 26f

        // 4. CLINICAL RISK ASSESSMENT (4 CARDS OR FAILURE NOTICE)
        canvas.drawText("CLINICAL RISK ASSESSMENT", margin, y, sectionPaint)
        y += 5f
        canvas.drawLine(margin, y, 595f - margin, y, linePaint)
        y += 10f

        if (assessment.isFailed || assessment.overallRisk == null) {
            val failBg = Paint().apply { color = android.graphics.Color.rgb(254, 242, 242) }
            val failBorder = Paint().apply { color = android.graphics.Color.rgb(254, 202, 202); style = Paint.Style.STROKE; strokeWidth = 1f }
            canvas.drawRect(margin, y, 595f - margin, y + 36f, failBg)
            canvas.drawRect(margin, y, 595f - margin, y + 36f, failBorder)
            val failPaint = Paint(bodyPaint).apply { color = android.graphics.Color.rgb(153, 27, 27) }
            drawWrappedText(
                canvas,
                "Inference Failed: Automated ML inference could not be completed after automatic retry. No overall risk assessment was generated.",
                margin + 8f,
                y + 13f,
                contentWidth - 16f,
                11f,
                failPaint
            )
            y += 46f
        } else {
            val cards = listOf(
                Triple("Overall Risk Assessment", assessment.overallRisk.status, Pair(assessment.overallRisk.description, assessment.overallRisk.tone)),
                Triple("Tooth Alignment Risk", assessment.toothAlignment.status, Pair(assessment.toothAlignment.description, assessment.toothAlignment.tone)),
                Triple("Clinical Diagnosis", assessment.clinicalDiagnosis.status, Pair(assessment.clinicalDiagnosis.description, assessment.clinicalDiagnosis.tone)),
                Triple("Procedural Risk Status", assessment.proceduralRisk.status, Pair(assessment.proceduralRisk.description, assessment.proceduralRisk.tone))
            )
            val cardW = (contentWidth - 10f) / 2f
            val cardH = 54f
            cards.forEachIndexed { idx, (cTitle, cStatus, pair) ->
                val (cDesc, cTone) = pair
                val col = idx % 2
                val rowIdx = idx / 2
                val cx = margin + col * (cardW + 10f)
                val cy = y + rowIdx * (cardH + 8f)
                canvas.drawRect(cx, cy, cx + cardW, cy + cardH, demoBgPaint)
                canvas.drawRect(cx, cy, cx + cardW, cy + cardH, demoBorderPaint)
                canvas.drawText(cTitle, cx + 8f, cy + 12f, valuePaint)
                val stPaint = Paint(valuePaint).apply {
                    textSize = 8.4f
                    color = getAssessmentToneColors(cTone).content.toArgb()
                }
                canvas.drawText(cStatus.take(40), cx + 8f, cy + 23f, stPaint)
                drawWrappedText(canvas, cDesc.take(105), cx + 8f, cy + 34f, cardW - 16f, 9.5f, bodyPaint)
            }
            y += cardH * 2 + 18f
        }

        // 5. EXPERIMENTAL AI SEGMENTATION & QUALITY METRICS
        if (hasExperimentalSeg) {
            val rowsCount = 7 + (if (imageQuality != null) 4 else 0)
            val boxTop = y
            val estHeight = 28f + rowsCount * 12f + 44f
            canvas.drawRect(margin, boxTop, 595f - margin, boxTop + estHeight, demoBgPaint)
            canvas.drawRect(margin, boxTop, 595f - margin, boxTop + estHeight, demoBorderPaint)

            var sy = boxTop + 14f
            canvas.drawText("EXPERIMENTAL AI SEGMENTATION", margin + 8f, sy, sectionPaint)
            val tagPaint = Paint(labelPaint).apply { textAlign = Paint.Align.RIGHT }
            canvas.drawText("Research Output Only", 595f - margin - 8f, sy, tagPaint)
            sy += 6f
            canvas.drawLine(margin + 8f, sy, 595f - margin - 8f, sy, linePaint)
            sy += 11f

            val pipelineText = when {
                assessment.isFailed -> "Analysis Failed"
                hasCompletedExpSeg -> "AI Analysis Complete (Experimental)"
                else -> assessment.analysisStatus
            }
            val metricRows = mutableListOf(
                "AI Pipeline Status:" to pipelineText,
                "Segmentation Model:" to (expSeg?.model ?: if (hasCompletedExpSeg) "UNet (Experimental)" else "Not Available"),
                "Segmentation Target:" to (expSeg?.target ?: "Not Available"),
                "Max Pixel Prediction Probability:" to (assessment.maxProbabilityPct ?: "Not Available"),
                "Segmented Mask Pixel Count:" to (expSeg?.maskPixels?.let { "$it pixels" } ?: "Not Available"),
                "Model Input Resolution:" to (expSeg?.inputSize?.let { "$it × $it" } ?: "Not Available")
            )
            if (imageQuality != null) {
                metricRows.add("Image Quality Rating:" to "${imageQuality.rating} (${imageQuality.exposureStatus})")
                metricRows.add("Original Resolution:" to imageQuality.resolution)
                metricRows.add(
                    "Sharpness / Brightness / Contrast:" to String.format(
                        Locale.US,
                        "Laplacian %.1f • Mean %.1f • Std %.1f",
                        imageQuality.laplacianVariance,
                        imageQuality.brightnessMean,
                        imageQuality.contrastStd
                    )
                )
                metricRows.add(
                    "Exposure Clipping:" to String.format(
                        Locale.US,
                        "Dark (<15): %.1f%% • Bright (>240): %.1f%%",
                        imageQuality.underexposedPercent,
                        imageQuality.overexposedPercent
                    )
                )
            }
            metricRows.forEach { (lbl, v) ->
                canvas.drawText(lbl, margin + 8f, sy, valuePaint)
                canvas.drawText(v, margin + 175f, sy, bodyPaint)
                sy += 12f
            }

            sy += 2f
            val overallTone = if (assessment.isFailed || assessment.overallRisk == null) AssessmentTone.DANGER else assessment.overallRisk.tone
            val overallPaint = Paint(valuePaint).apply { color = getAssessmentToneColors(overallTone).content.toArgb() }
            canvas.drawText("Overall Risk Status:", margin + 8f, sy, valuePaint)
            canvas.drawText(if (assessment.isFailed || assessment.overallRisk == null) "Analysis Failed" else assessment.overallRisk.status, margin + 175f, sy, overallPaint)
            sy += 13f

            canvas.drawText("Identified Finding:", margin + 8f, sy, valuePaint)
            val findingStr = if (assessment.isFailed || assessment.overallRisk == null) {
                "Unavailable — Inference failed"
            } else {
                "${assessment.overallRisk.suspectedFinding ?: assessment.overallRisk.status} — ${assessment.overallRisk.recommendedAction}"
            }
            drawWrappedText(canvas, findingStr, margin + 175f, sy, contentWidth - 183f, 10f, bodyPaint)
            y = boxTop + estHeight + 12f
        }

        // 6. CONFIRMED CLINICAL FINDINGS (IF ANY & FITS)
        if (clinicalFindings.isNotEmpty() && y < 740f) {
            canvas.drawText("DETAILED ENDODONTIC FINDINGS", margin, y, sectionPaint)
            y += 5f
            canvas.drawLine(margin, y, 595f - margin, y, linePaint)
            y += 11f
            clinicalFindings.forEach { d ->
                if (y > 765f) return@forEach
                canvas.drawText("${d.finding} (${d.status}):", margin, y, valuePaint)
                y = drawWrappedText(canvas, d.details, margin + 165f, y, contentWidth - 165f, 10f, bodyPaint) + 3f
            }
        }

        // 7. FOOTER (concise experimental line + clinician signature)
        val footerY = maxOf(y + 18f, 804f)
        canvas.drawLine(margin, footerY - 14f, 595f - margin, footerY - 14f, linePaint)
        canvas.drawText(EXPERIMENTAL_FOOTER_LINE, margin, footerY, labelPaint)
        val sigPaint = Paint(valuePaint).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("Attending Clinician Signature: ______________________ ($doctorName)", 595f - margin, footerY, sigPaint)

        pdfDocument.finishPage(page)
        pdfDocument
    }
}

private suspend fun printReportPdf(
    context: Context,
    record: AnalysisRecord,
    userProfile: UserProfile? = null
) {
    val fileUri = withContext(Dispatchers.IO) {
        try {
            val pdfDocument = generatePdfDocument(context, record, userProfile)
            val file = File(context.cacheDir, "EndoVision_Print_${record.id}.pdf")
            FileOutputStream(file).use { pdfDocument.writeTo(it) }
            pdfDocument.close()
            file
        } catch (_: Exception) {
            null
        }
    }
    if (fileUri == null) {
        Toast.makeText(context, "Failed to prepare report for printing", Toast.LENGTH_SHORT).show()
        return
    }
    val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
    if (printManager == null) {
        Toast.makeText(context, "Print service unavailable", Toast.LENGTH_SHORT).show()
        return
    }
    val adapter = object : PrintDocumentAdapter() {
        override fun onLayout(
            oldAttributes: PrintAttributes?,
            newAttributes: PrintAttributes?,
            cancellationSignal: CancellationSignal?,
            callback: LayoutResultCallback?,
            extras: Bundle?
        ) {
            if (cancellationSignal?.isCanceled == true) {
                callback?.onLayoutCancelled()
                return
            }
            val info = PrintDocumentInfo.Builder("EndoVision_AI_Report_${record.patientId}_${record.id}.pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(1)
                .build()
            callback?.onLayoutFinished(info, true)
        }

        override fun onWrite(
            pages: Array<out PageRange>?,
            destination: ParcelFileDescriptor?,
            cancellationSignal: CancellationSignal?,
            callback: WriteResultCallback?
        ) {
            try {
                FileInputStream(fileUri).use { input ->
                    FileOutputStream(destination?.fileDescriptor).use { output ->
                        input.copyTo(output)
                    }
                }
                callback?.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
            } catch (e: Exception) {
                callback?.onWriteFailed(e.message)
            }
        }
    }
    printManager.print("EndoVision_AI_Report_${record.id}", adapter, null)
}

internal suspend fun generateReportPdf(
    context: Context,
    record: AnalysisRecord,
    userProfile: UserProfile? = null
): Uri? {
    return withContext(Dispatchers.IO) {
        try {
            val pdfDocument = generatePdfDocument(context, record, userProfile)
            val safePatientId = record.patientId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
            val fileName = "EndoVision_AI_Report_${safePatientId}_${record.id}.pdf"
            val file = File(context.cacheDir, fileName)

            FileOutputStream(file).use { outputStream ->
                pdfDocument.writeTo(outputStream)
            }
            pdfDocument.close()

            FileProvider.getUriForFile(
                context,
                "${context.packageName}.provider",
                file
            )
        } catch (e: Exception) {
            e.printStackTrace()
            null
        }
    }
}

internal fun sharePdf(context: Context, uri: Uri, record: AnalysisRecord? = null) {
    val subject = if (record != null) {
        "EndoVision AI Diagnostic Report - Patient #${record.patientId}"
    } else {
        "EndoVision AI Diagnostic Report"
    }
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "application/pdf"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_SUBJECT, subject)
        clipData = ClipData.newRawUri(subject, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val chooser = Intent.createChooser(intent, "Share Clinical Report PDF").apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(chooser)
}

internal suspend fun downloadReportPdf(
    context: Context,
    record: AnalysisRecord,
    userProfile: UserProfile? = null
): Boolean {
    return withContext(Dispatchers.IO) {
        try {
            val pdfDocument = generatePdfDocument(context, record, userProfile)
            val safePatientId = record.patientId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
            val fileName = "EndoVision_AI_Report_${safePatientId}_${record.id}.pdf"

            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                val resolver = context.contentResolver
                val contentValues = android.content.ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }

                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                if (uri != null) {
                    resolver.openOutputStream(uri)?.use { outputStream ->
                        pdfDocument.writeTo(outputStream)
                    }
                }
            } else {
                val target = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    fileName
                )
                FileOutputStream(target).use { outputStream ->
                    pdfDocument.writeTo(outputStream)
                }
            }

            pdfDocument.close()
            true
        } catch (e: Exception) {
            e.printStackTrace()
            false
        }
    }
}
