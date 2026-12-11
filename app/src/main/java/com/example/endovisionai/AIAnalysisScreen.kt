package com.example.endovisionai

import androidx.compose.animation.core.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.FileDownload
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AIAnalysisScreen(
    imageUri: android.net.Uri?,
    record: AnalysisRecord?,
    userProfile: UserProfile? = null,
    onBackClick: () -> Unit,
    onViewFullReport: (AnalysisRecord) -> Unit = {},
    onNavigateHome: () -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    var isScanning by remember { mutableStateOf(true) }
    var scanProgressText by remember { mutableStateOf("Compiling radiographic metrics...") }
    var showDownloadDialog by remember { mutableStateOf(false) }
    var resultRecord by remember { mutableStateOf<AnalysisRecord?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    var isDownloading by remember { mutableStateOf(false) }

    LaunchedEffect(record) {
        isScanning = true
        errorMessage = null
        try {
            if (record != null) {
                val stages = listOf(
                    "Evaluating radiographic quality & resolution...",
                    "Compiling U-Net segmentation overlay...",
                    "Extracting PCA tooth-axis orientation...",
                    "Preparing clinical risk summary..."
                )
                for (stage in stages) {
                    scanProgressText = stage
                    delay(220)
                }
                resultRecord = record
            } else {
                errorMessage = "No analysis record provided."
            }
        } catch (e: Exception) {
            errorMessage = e.message ?: "Analysis failed"
        } finally {
            isScanning = false
        }
    }

    val infiniteTransition = rememberInfiniteTransition(label = "laser")
    val laserOffsetPercent by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(1800, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "laserPercent"
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(t("AI Scan Result"), fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary, fontSize = 18.sp) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = MaterialTheme.colorScheme.primary)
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
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (isScanning) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(240.dp),
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    val primaryColor = MaterialTheme.colorScheme.primary
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(16.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0xFF0F172A))
                            .drawBehind {
                                val y = size.height * laserOffsetPercent
                                drawLine(
                                    color = primaryColor,
                                    start = Offset(0f, y),
                                    end = Offset(size.width, y),
                                    strokeWidth = 5f
                                )
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("AUDITING X-RAY", color = Color.White, fontWeight = FontWeight.Bold, letterSpacing = 2.sp, fontSize = 13.sp)
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(record?.toothInfo ?: "Dental Radiograph", color = Color(0xFF94A3B8), fontSize = 11.5.sp)
                        }
                    }
                }

                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                Text(
                    text = scanProgressText,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = AppTheme.colors.textPrimary,
                    textAlign = TextAlign.Center
                )
            } else if (errorMessage != null || resultRecord == null) {
                Surface(
                    color = Color(0xFFFEE2E2),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.dp, Color(0xFFFECACA)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(Icons.Default.Warning, contentDescription = "Error", modifier = Modifier.size(44.dp), tint = Color(0xFFB91C1C))
                        Text(errorMessage ?: "Analysis record unavailable", color = Color(0xFFB91C1C), fontSize = 14.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                        Button(
                            onClick = onBackClick,
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                        ) {
                            Icon(Icons.Default.Refresh, null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(t("Retry Analysis"), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            } else {
                val activeRecord = resultRecord!!
                val assessment = remember(activeRecord) { deriveClinicalAssessmentSummary(activeRecord) }
                val expSeg = activeRecord.experimentalSegmentation
                val imageQuality = activeRecord.imageQuality ?: expSeg?.imageQuality
                val overlaySrc = activeRecord.overlayUrl ?: expSeg?.overlayUrl
                val hasExperimentalSeg = !overlaySrc.isNullOrBlank() || assessment.maxProbabilityPct != null || expSeg != null
                val clinicalFindings = remember(activeRecord) { filterClinicalFindings(activeRecord.diagnoses) }

                // 1. SIDE-BY-SIDE RADIOGRAPHS (ORIGINAL + RED OVERLAY)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Card(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                        elevation = CardDefaults.cardElevation(0.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(t("Original X-Ray"), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                            Spacer(modifier = Modifier.height(6.dp))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(145.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF0F172A)),
                                contentAlignment = Alignment.Center
                            ) {
                                RadiographImage(
                                    imageUrl = activeRecord.imageUrl,
                                    contentDescription = "Original Dental X-Ray",
                                    modifier = Modifier.fillMaxSize(),
                                    contentScale = ContentScale.Fit
                                )
                            }
                        }
                    }

                    Card(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                        elevation = CardDefaults.cardElevation(0.dp)
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(t("AI Predicted Region"), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                            Spacer(modifier = Modifier.height(6.dp))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(145.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF0F172A)),
                                contentAlignment = Alignment.Center
                            ) {
                                if (!overlaySrc.isNullOrBlank()) {
                                    RadiographImage(
                                        imageUrl = overlaySrc,
                                        contentDescription = "Experimental Red Segmentation Overlay",
                                        modifier = Modifier.fillMaxSize(),
                                        contentScale = ContentScale.Fit
                                    )
                                } else {
                                    Text(
                                        text = "Overlay Unavailable",
                                        color = Color(0xFF94A3B8),
                                        fontSize = 11.sp,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.padding(8.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                // 2. MAIN RESULT SUMMARY
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        val overallTone = if (assessment.isFailed || assessment.overallRisk == null) {
                            AssessmentTone.DANGER
                        } else {
                            assessment.overallRisk.tone
                        }
                        val toneColors = getAssessmentToneColors(overallTone)

                        Box(
                            modifier = Modifier
                                .size(66.dp)
                                .background(toneColors.background, CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            if (overallTone == AssessmentTone.SUCCESS) {
                                Icon(Icons.Default.CheckCircle, null, modifier = Modifier.size(36.dp), tint = toneColors.content)
                            } else {
                                Icon(Icons.Default.Warning, null, modifier = Modifier.size(36.dp), tint = toneColors.content)
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        Text(
                            text = if (assessment.isFailed || assessment.overallRisk == null) {
                                t("Analysis Failed")
                            } else {
                                t(assessment.overallRisk.status)
                            },
                            fontSize = 18.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = toneColors.content,
                            textAlign = TextAlign.Center
                        )

                        if (!assessment.isFailed && assessment.overallRisk?.suspectedFinding != null) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = if (assessment.overallRisk.status == "Potential Risk Detected") {
                                    t("Suspected Finding: ${assessment.overallRisk.suspectedFinding}")
                                } else {
                                    t(assessment.overallRisk.suspectedFinding)
                                },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (assessment.overallRisk.tone == AssessmentTone.WARNING || assessment.overallRisk.tone == AssessmentTone.DANGER) {
                                    toneColors.content
                                } else {
                                    AppTheme.colors.textPrimary
                                },
                                textAlign = TextAlign.Center
                            )
                        } else if (assessment.isFailed) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = t("Automated inference could not be completed"),
                                fontSize = 12.sp,
                                color = toneColors.content,
                                textAlign = TextAlign.Center
                            )
                        }

                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "${t("Patient Reference ID:")} #${activeRecord.patientId}",
                            fontSize = 12.sp,
                            color = AppTheme.colors.textSecondary
                        )

                        Spacer(modifier = Modifier.height(12.dp))

                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.15f))
                        ) {
                            if (!assessment.isPending && !assessment.isFailed && activeRecord.confidence != null) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column {
                                        Text(t("Confidence"), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                                        Text("${t(assessment.analysisStatus)} • ${t("Risk:")} ${activeRecord.riskLevel}", fontSize = 11.sp, color = AppTheme.colors.textSecondary)
                                    }
                                    Text(
                                        text = "${activeRecord.confidence.toInt()}%",
                                        fontSize = 18.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = toneColors.content
                                    )
                                }
                            } else {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            t("Maximum Pixel Prediction Probability"),
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = AppTheme.colors.textPrimary
                                        )
                                        Text(
                                            "${t("Not diagnostic confidence")} • ${t(assessment.analysisStatus)}",
                                            fontSize = 10.5.sp,
                                            color = AppTheme.colors.textSecondary
                                        )
                                    }
                                    Text(
                                        text = assessment.maxProbabilityPct ?: t("Not Available"),
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = toneColors.content
                                    )
                                }
                            }
                        }
                    }
                }

                // 3. RADIOGRAPHIC EVALUATION METRICS
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            t("Radiographic Evaluation Metrics"),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.secondary
                        )

                        val pipelineStatus = when {
                            assessment.isFailed -> t("Analysis Failed")
                            expSeg?.status == "Experimental" || hasExperimentalSeg -> t("AI Analysis Complete (Experimental)")
                            else -> t("Analysis Complete")
                        }
                        val pipelineColors = if (assessment.isFailed) {
                            getAssessmentToneColors(AssessmentTone.DANGER)
                        } else if (hasExperimentalSeg) {
                            getAssessmentToneColors(AssessmentTone.INFO)
                        } else {
                            getAssessmentToneColors(AssessmentTone.NEUTRAL)
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(t("AI Pipeline Status"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                            Surface(color = pipelineColors.background, shape = RoundedCornerShape(8.dp), border = BorderStroke(1.dp, pipelineColors.border)) {
                                Text(pipelineStatus, color = pipelineColors.content, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                            }
                        }

                        HorizontalDivider(color = AppTheme.colors.textSecondary.copy(alpha = 0.12f))

                        MetricRowCompact(t("Segmentation Model"), expSeg?.model ?: t("Not Available"))
                        MetricRowCompact(t("Segmentation Target"), expSeg?.target ?: t("Not Available"))
                        MetricRowCompact(t("Maximum Pixel Prediction Probability"), assessment.maxProbabilityPct ?: t("Not Available"), boldValue = true)
                        MetricRowCompact(
                            t("Segmented Mask Pixel Count"),
                            expSeg?.maskPixels?.let { "$it pixels" } ?: t("Not Available")
                        )
                        MetricRowCompact(
                            t("Model Input Resolution"),
                            expSeg?.inputSize?.let { "$it × $it" } ?: t("Not Available")
                        )

                        if (imageQuality != null) {
                            MetricRowCompact(t("Image Quality"), "${imageQuality.rating} (${imageQuality.exposureStatus})")
                            MetricRowCompact(t("Original Resolution"), imageQuality.resolution)
                            MetricRowCompact(
                                t("Sharpness / Brightness / Contrast"),
                                String.format(
                                    Locale.US,
                                    "Laplacian %.1f • Mean %.1f • Std %.1f",
                                    imageQuality.laplacianVariance,
                                    imageQuality.brightnessMean,
                                    imageQuality.contrastStd
                                )
                            )
                            MetricRowCompact(
                                t("Exposure Clipping"),
                                String.format(
                                    Locale.US,
                                    "Dark (<15): %.1f%% • Bright (>240): %.1f%%",
                                    imageQuality.underexposedPercent,
                                    imageQuality.overexposedPercent
                                )
                            )
                        }

                        HorizontalDivider(color = AppTheme.colors.textSecondary.copy(alpha = 0.12f))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(t("Overall Risk Status"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                            val riskBadgeTone = if (assessment.isFailed || assessment.overallRisk == null) {
                                AssessmentTone.DANGER
                            } else {
                                assessment.overallRisk.tone
                            }
                            val riskBadgeColors = getAssessmentToneColors(riskBadgeTone)
                            Surface(color = riskBadgeColors.background, shape = RoundedCornerShape(999.dp), border = BorderStroke(1.dp, riskBadgeColors.border)) {
                                Text(
                                    text = if (assessment.isFailed || assessment.overallRisk == null) t("Analysis Failed") else t(assessment.overallRisk.status),
                                    color = riskBadgeColors.content,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                        }

                        // Identified Finding & Recommended Action box
                        val findingBoxTone = if (assessment.isFailed || assessment.overallRisk == null) {
                            AssessmentTone.DANGER
                        } else {
                            assessment.overallRisk.tone
                        }
                        val findingBoxColors = getAssessmentToneColors(findingBoxTone)
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.2f), RoundedCornerShape(8.dp)),
                            shape = RoundedCornerShape(8.dp),
                            color = MaterialTheme.colorScheme.surface
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(t("Identified Finding"), fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textSecondary)
                                if (assessment.isFailed || assessment.overallRisk == null) {
                                    Text(
                                        t("Unavailable — Automated inference failed. Use Retry Analysis below or perform manual radiographic evaluation."),
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = findingBoxColors.content,
                                        lineHeight = 16.sp
                                    )
                                } else {
                                    Text(
                                        t(assessment.overallRisk.suspectedFinding ?: assessment.overallRisk.status),
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = findingBoxColors.content
                                    )
                                    Text(
                                        t(assessment.overallRisk.recommendedAction),
                                        fontSize = 11.5.sp,
                                        color = AppTheme.colors.textSecondary,
                                        lineHeight = 16.sp
                                    )
                                }
                            }
                        }
                    }
                }

                // 4. FOUR CLINICAL RISK ASSESSMENT CARDS (OR FAILURE RETRY NOTICE)
                if (assessment.isFailed || assessment.overallRisk == null) {
                    Surface(
                        color = Color(0xFFFEE2E2),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, Color(0xFFFECACA)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Warning, null, tint = Color(0xFFB91C1C), modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(t("Inference Failed After Automatic Retry"), color = Color(0xFFB91C1C), fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
                            }
                            Text(
                                text = clinicalFindings.firstOrNull()?.details ?: t("Automated AI inference could not be completed for this radiograph. No overall risk assessment was generated."),
                                fontSize = 12.sp,
                                color = Color(0xFF7F1D1D),
                                lineHeight = 16.sp
                            )
                            Button(
                                onClick = onBackClick,
                                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Icon(Icons.Default.Refresh, null, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(t("Retry Analysis"), fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                } else {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(18.dp),
                        colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                        elevation = CardDefaults.cardElevation(0.dp)
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(t("CLINICAL RISK ASSESSMENT"), fontSize = 13.5.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary)

                            AssessmentCardView(
                                title = t("Overall Risk Assessment"),
                                status = t(assessment.overallRisk.status),
                                description = t(assessment.overallRisk.description),
                                tone = assessment.overallRisk.tone
                            )
                            AssessmentCardView(
                                title = t("Tooth Alignment Risk"),
                                status = t(assessment.toothAlignment.status),
                                description = t(assessment.toothAlignment.description),
                                tone = assessment.toothAlignment.tone
                            )
                            AssessmentCardView(
                                title = t("Clinical Diagnosis"),
                                status = t(assessment.clinicalDiagnosis.status),
                                description = t(assessment.clinicalDiagnosis.description),
                                tone = assessment.clinicalDiagnosis.tone
                            )
                            AssessmentCardView(
                                title = t("Procedural Risk Status"),
                                status = t(assessment.proceduralRisk.status),
                                description = t(assessment.proceduralRisk.description),
                                tone = assessment.proceduralRisk.tone
                            )
                        }
                    }
                }

                // Single concise experimental footer line (no heavy disclaimer box)
                Text(
                    text = t(EXPERIMENTAL_FOOTER_LINE),
                    fontSize = 11.5.sp,
                    color = AppTheme.colors.textSecondary,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp)
                )

                // Actions
                Button(
                    onClick = { onViewFullReport(activeRecord) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text(t("View Diagnostic Report"), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = MaterialTheme.colorScheme.onPrimary)
                }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = {
                            if (!isDownloading) {
                                isDownloading = true
                                coroutineScope.launch {
                                    val ok = downloadReportPdf(context, activeRecord, userProfile)
                                    isDownloading = false
                                    if (ok) {
                                        showDownloadDialog = true
                                    } else {
                                        android.widget.Toast.makeText(context, "Failed to download PDF", android.widget.Toast.LENGTH_SHORT).show()
                                    }
                                }
                            }
                        },
                        enabled = !isDownloading,
                        modifier = Modifier.weight(1f).height(44.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Icon(Icons.Default.FileDownload, null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(if (isDownloading) "Saving..." else t("Download PDF"), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                    }

                    OutlinedButton(
                        onClick = onNavigateHome,
                        modifier = Modifier.weight(1f).height(44.dp),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(t("Back to Dashboard"), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                    }
                }
            }
        }
    }

    if (showDownloadDialog) {
        AlertDialog(
            onDismissRequest = { showDownloadDialog = false },
            title = { Text("Report Downloaded", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.secondary) },
            text = { Text("The diagnostic report PDF has been saved to Downloads.", color = AppTheme.colors.textPrimary) },
            confirmButton = {
                TextButton(onClick = { showDownloadDialog = false }) {
                    Text("OK", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                }
            },
            containerColor = MaterialTheme.colorScheme.surface
        )
    }
}

@Composable
private fun MetricRowCompact(label: String, value: String, boldValue: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.Top
    ) {
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = AppTheme.colors.textSecondary,
            modifier = Modifier.weight(0.46f).padding(end = 6.dp)
        )
        Text(
            text = value,
            fontSize = 11.5.sp,
            fontWeight = if (boldValue) FontWeight.Bold else FontWeight.SemiBold,
            color = AppTheme.colors.textPrimary,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(0.54f)
        )
    }
}

@Composable
private fun AssessmentCardView(
    title: String,
    status: String,
    description: String,
    tone: AssessmentTone
) {
    val colors = getAssessmentToneColors(tone)
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.15f))
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(title, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
            Surface(
                color = colors.background,
                shape = RoundedCornerShape(999.dp),
                border = BorderStroke(1.dp, colors.border)
            ) {
                Text(
                    text = status,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = colors.content,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                )
            }
            Text(
                text = description,
                fontSize = 11.5.sp,
                color = AppTheme.colors.textSecondary,
                lineHeight = 16.sp
            )
        }
    }
}
