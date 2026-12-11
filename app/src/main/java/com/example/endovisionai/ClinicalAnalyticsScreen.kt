package com.example.endovisionai

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.AppTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClinicalAnalyticsScreen(
    historyList: List<AnalysisRecord>,
    onViewReport: (AnalysisRecord) -> Unit,
    onBackClick: () -> Unit,
    onHomeClick: () -> Unit,
    onUploadClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onSettingsClick: () -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(
            AppTheme.colors.gradientStart,
            AppTheme.colors.gradientMid1,
            AppTheme.colors.gradientMid2,
            AppTheme.colors.gradientEnd
        )
    )

    var searchQuery by rememberSaveable { mutableStateOf("") }
    var activeSearch by rememberSaveable { mutableStateOf("") }
    var selectedScanId by rememberSaveable { mutableStateOf<Int?>(null) }

    var viewerTab by rememberSaveable { mutableStateOf("raw") } // raw, contrast, overlay
    var zoomLevel by rememberSaveable { mutableFloatStateOf(1f) }
    var contrastLevel by rememberSaveable { mutableFloatStateOf(1f) }

    val uniquePatientIds = remember(historyList) {
        historyList.map { it.patientId }.distinct().take(6)
    }

    fun runSearch(raw: String) {
        val normalized = raw.trim().replace(Regex("^#?(PT-)?", RegexOption.IGNORE_CASE), "")
        if (normalized.isBlank()) return
        activeSearch = normalized
        val matches = historyList.filter {
            it.patientId.equals(normalized, ignoreCase = true) ||
                it.patientId.replace(Regex("^#?(PT-)?", RegexOption.IGNORE_CASE), "")
                    .equals(normalized, ignoreCase = true)
        }
        selectedScanId = matches.firstOrNull()?.id
    }

    val matchingScans = remember(activeSearch, historyList) {
        if (activeSearch.isBlank()) emptyList()
        else historyList.filter {
            it.patientId.equals(activeSearch, ignoreCase = true) ||
                it.patientId.replace(Regex("^#?(PT-)?", RegexOption.IGNORE_CASE), "")
                    .equals(activeSearch, ignoreCase = true)
        }
    }

    val selectedScan = remember(matchingScans, selectedScanId) {
        matchingScans.find { it.id == selectedScanId } ?: matchingScans.firstOrNull()
    }

    fun extractToothNum(info: String): Int? {
        val num = Regex("\\d+").find(info)?.value?.toIntOrNull() ?: return null
        if (num in 1..32) return num
        val fdiToUniversal = mapOf(
            18 to 1, 17 to 2, 16 to 3, 15 to 4, 14 to 5, 13 to 6, 12 to 7, 11 to 8,
            21 to 9, 22 to 10, 23 to 11, 24 to 12, 25 to 13, 26 to 14, 27 to 15, 28 to 16,
            38 to 17, 37 to 18, 36 to 19, 35 to 20, 34 to 21, 33 to 22, 32 to 23, 31 to 24,
            41 to 25, 42 to 26, 43 to 27, 44 to 28, 45 to 29, 46 to 30, 47 to 31, 48 to 32
        )
        return fdiToUniversal[num]
    }

    val selectedToothNum = selectedScan?.let { extractToothNum(it.toothInfo) }

    val upperTeeth = (1..16).toList()
    val upperLabels = listOf("U8", "U7", "U6", "U5", "U4", "U3", "U2", "U1", "U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8")
    val lowerTeeth = (32 downTo 17).toList()
    val lowerLabels = listOf("L8", "L7", "L6", "L5", "L4", "L3", "L2", "L1", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8")

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        t("Clinical Analytics"),
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.secondary,
                        fontSize = 20.sp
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
        bottomBar = {
            SharedBottomNavigation(
                currentRoute = "clinical_analytics",
                onHomeClick = onHomeClick,
                onUploadClick = onUploadClick,
                onHistoryClick = onHistoryClick,
                onAnalyticsClick = { },
                onSettingsClick = onSettingsClick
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
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Search Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(0.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            placeholder = { Text(t("Enter Patient ID (e.g., 8210)..."), color = AppTheme.colors.textSecondary, fontSize = 13.sp) },
                            leadingIcon = { Icon(Icons.Default.Search, null, tint = AppTheme.colors.textSecondary) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(14.dp),
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedContainerColor = MaterialTheme.colorScheme.surface,
                                unfocusedContainerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.6f),
                                focusedBorderColor = MaterialTheme.colorScheme.primary,
                                unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.2f),
                                focusedTextColor = AppTheme.colors.textPrimary,
                                unfocusedTextColor = AppTheme.colors.textPrimary
                            )
                        )
                        Button(
                            onClick = { runSearch(searchQuery) },
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp)
                        ) {
                            Text(t("Search"), fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
                        }
                        if (activeSearch.isNotBlank()) {
                            IconButton(
                                onClick = {
                                    searchQuery = ""
                                    activeSearch = ""
                                    selectedScanId = null
                                }
                            ) {
                                Icon(Icons.Default.Close, contentDescription = "Clear", tint = AppTheme.colors.danger)
                            }
                        }
                    }

                    if (uniquePatientIds.isNotEmpty()) {
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(t("Recent:"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textSecondary)
                            uniquePatientIds.forEach { pid ->
                                val isSel = activeSearch.equals(pid, ignoreCase = true)
                                Surface(
                                    modifier = Modifier.clickable {
                                        searchQuery = pid
                                        runSearch(pid)
                                    },
                                    shape = RoundedCornerShape(16.dp),
                                    color = if (isSel) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.2f))
                                ) {
                                    Text(
                                        "#$pid",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSel) MaterialTheme.colorScheme.onPrimary else AppTheme.colors.textPrimary,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (activeSearch.isBlank()) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(36.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Default.Search, null, tint = AppTheme.colors.textSecondary.copy(alpha = 0.4f), modifier = Modifier.size(48.dp))
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            t("Enter a Patient ID above to load longitudinal dental charts, historical scans, and radiographic analysis from your account records."),
                            color = AppTheme.colors.textSecondary,
                            fontSize = 14.sp,
                            textAlign = TextAlign.Center,
                            lineHeight = 20.sp
                        )
                    }
                }
            } else if (matchingScans.isEmpty()) {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(36.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(Icons.Default.Warning, null, tint = AppTheme.colors.danger, modifier = Modifier.size(48.dp))
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(t("Patient ID Not Found"), fontSize = 18.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.danger)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("${t("No records match the ID:")} #$activeSearch", color = AppTheme.colors.textSecondary, fontSize = 13.sp)
                    }
                }
            } else if (selectedScan != null) {
                val activeRecord = selectedScan!!

                // Patient Header + View Report
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    activeRecord.patientName.ifBlank { t("Patient") },
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                                Text(
                                    "ID: #${activeRecord.patientId}",
                                    fontSize = 12.sp,
                                    color = AppTheme.colors.textSecondary,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                            Button(
                                onClick = { onViewReport(activeRecord) },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                            ) {
                                Text(t("Full Report"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
                            }
                        }

                        // Interactive Dental Chart
                        Text(t("INTERACTIVE DENTAL CHART"), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Text(t("Upper Jaw"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.SemiBold)
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                upperTeeth.forEachIndexed { idx, toothNum ->
                                    val match = matchingScans.find { extractToothNum(it.toothInfo) == toothNum }
                                    val isSel = selectedToothNum == toothNum
                                    val bg = when {
                                        match == null -> MaterialTheme.colorScheme.surface
                                        match.riskLevel == "High" || !match.isCorrect -> Color(0xFFEF4444)
                                        match.riskLevel == "Medium" || match.riskLevel == "Moderate" -> Color(0xFFF97316)
                                        else -> Color(0xFF22C55E)
                                    }
                                    val fg = if (match != null) Color.White else AppTheme.colors.textSecondary
                                    Box(
                                        modifier = Modifier
                                            .size(width = 28.dp, height = 34.dp)
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(bg)
                                            .border(
                                                width = if (isSel) 2.dp else 1.dp,
                                                color = if (isSel) MaterialTheme.colorScheme.primary else AppTheme.colors.textSecondary.copy(alpha = 0.25f),
                                                shape = RoundedCornerShape(6.dp)
                                            )
                                            .clickable(enabled = match != null) {
                                                if (match != null) selectedScanId = match.id
                                            },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(upperLabels[idx], fontSize = 10.sp, fontWeight = FontWeight.Bold, color = fg)
                                    }
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                lowerTeeth.forEachIndexed { idx, toothNum ->
                                    val match = matchingScans.find { extractToothNum(it.toothInfo) == toothNum }
                                    val isSel = selectedToothNum == toothNum
                                    val bg = when {
                                        match == null -> MaterialTheme.colorScheme.surface
                                        match.riskLevel == "High" || !match.isCorrect -> Color(0xFFEF4444)
                                        match.riskLevel == "Medium" || match.riskLevel == "Moderate" -> Color(0xFFF97316)
                                        else -> Color(0xFF22C55E)
                                    }
                                    val fg = if (match != null) Color.White else AppTheme.colors.textSecondary
                                    Box(
                                        modifier = Modifier
                                            .size(width = 28.dp, height = 34.dp)
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(bg)
                                            .border(
                                                width = if (isSel) 2.dp else 1.dp,
                                                color = if (isSel) MaterialTheme.colorScheme.primary else AppTheme.colors.textSecondary.copy(alpha = 0.25f),
                                                shape = RoundedCornerShape(6.dp)
                                            )
                                            .clickable(enabled = match != null) {
                                                if (match != null) selectedScanId = match.id
                                            },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(lowerLabels[idx], fontSize = 10.sp, fontWeight = FontWeight.Bold, color = fg)
                                    }
                                }
                            }
                            Text(t("Lower Jaw"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.SemiBold)
                        }

                        // Historical Scans Log
                        Text(t("HISTORICAL SCANS LOG"), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary)
                        matchingScans.forEach { scan ->
                            val isSel = scan.id == activeRecord.id
                            val dateStr = scan.createdAt.split("T").firstOrNull() ?: scan.createdAt
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { selectedScanId = scan.id },
                                shape = RoundedCornerShape(14.dp),
                                color = if (isSel) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.15f))
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        val sRow = deriveClinicalAssessmentSummary(scan).historyRow
                                        Text(
                                            "$dateStr • ${sRow.identifiedFinding}",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (isSel) MaterialTheme.colorScheme.onPrimary else AppTheme.colors.textPrimary
                                        )
                                        Text(
                                            "${sRow.overallRiskStatus} • Max Prob: ${sRow.maxProbabilityText}",
                                            fontSize = 12.sp,
                                            color = if (isSel) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f) else AppTheme.colors.textSecondary
                                        )
                                    }
                                    Text(
                                        if (isSel) t("Selected") else t("View"),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSel) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                        }
                    }
                }

                // Radiograph Image Viewer
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        val overlaySrc = activeRecord.overlayUrl ?: activeRecord.experimentalSegmentation?.overlayUrl
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.Center
                        ) {
                            val tabs = buildList {
                                add("raw" to t("Raw X-Ray"))
                                add("contrast" to t("High-Contrast"))
                                if (!overlaySrc.isNullOrBlank()) {
                                    add("overlay" to t("Experimental Overlay"))
                                }
                            }
                            tabs.forEach { (key, label) ->
                                Surface(
                                    modifier = Modifier
                                        .padding(horizontal = 4.dp)
                                        .clickable { viewerTab = key },
                                    shape = RoundedCornerShape(20.dp),
                                    color = if (viewerTab == key) MaterialTheme.colorScheme.primary else Color.Transparent,
                                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.25f))
                                ) {
                                    Text(
                                        label,
                                        color = Color.White,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)
                                    )
                                }
                            }
                        }

                        val effectiveContrast = if (viewerTab == "contrast") contrastLevel * 1.5f else contrastLevel
                        val contrastMatrix = remember(effectiveContrast, viewerTab) {
                            val matrix = ColorMatrix()
                            if (viewerTab == "contrast") {
                                matrix.setToSaturation(0f)
                            }
                            val scale = effectiveContrast
                            val translate = (-0.5f * scale + 0.5f) * 255f
                            val contrastArr = floatArrayOf(
                                scale, 0f, 0f, 0f, translate,
                                0f, scale, 0f, 0f, translate,
                                0f, 0f, scale, 0f, translate,
                                0f, 0f, 0f, 1f, 0f
                            )
                            matrix.timesAssign(ColorMatrix(contrastArr))
                            ColorFilter.colorMatrix(matrix)
                        }

                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(220.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color.Black),
                            contentAlignment = Alignment.Center
                        ) {
                            val viewerImgUrl = if (viewerTab == "overlay" && !overlaySrc.isNullOrBlank()) {
                                overlaySrc
                            } else {
                                activeRecord.imageUrl
                            }
                            RadiographImage(
                                imageUrl = viewerImgUrl,
                                contentDescription = "Radiograph",
                                modifier = Modifier
                                    .fillMaxSize()
                                    .graphicsLayer(
                                        scaleX = zoomLevel,
                                        scaleY = zoomLevel
                                    ),
                                contentScale = ContentScale.Fit,
                                colorFilter = contrastMatrix
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceEvenly
                        ) {
                            TextButton(onClick = { zoomLevel = if (zoomLevel >= 2f) 1f else zoomLevel + 0.5f }) {
                                Icon(Icons.Default.ZoomIn, null, tint = Color(0xFFCBD5E1), modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("${t("Zoom")} (${zoomLevel}x)", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                            }
                            TextButton(onClick = { contrastLevel = if (contrastLevel >= 2f) 1f else contrastLevel + 0.5f }) {
                                Icon(Icons.Default.Contrast, null, tint = Color(0xFFCBD5E1), modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("${t("Contrast")} (${contrastLevel}x)", color = Color(0xFFCBD5E1), fontSize = 12.sp)
                            }
                            TextButton(onClick = { zoomLevel = 1f; contrastLevel = 1f }) {
                                Icon(Icons.Default.Refresh, null, tint = Color(0xFFCBD5E1), modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(t("Reset"), color = Color(0xFFCBD5E1), fontSize = 12.sp)
                            }
                        }

                        Text(
                            if (!overlaySrc.isNullOrBlank()) {
                                t("Experimental U-Net red segmentation overlay available (non-diagnostic).")
                            } else {
                                t("Segmentation overlay unavailable for this record.")
                            },
                            fontSize = 11.sp,
                            color = Color(0xFF94A3B8),
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                val analyticsAssessment = remember(activeRecord) { deriveClinicalAssessmentSummary(activeRecord) }
                val expSeg = activeRecord.experimentalSegmentation
                val quality = activeRecord.imageQuality ?: expSeg?.imageQuality

                // Risk Analytics Summary Card
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(t("RISK ANALYTICS"), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary)
                        Spacer(modifier = Modifier.height(6.dp))
                        val riskTone = if (analyticsAssessment.isFailed || analyticsAssessment.overallRisk == null) {
                            AssessmentTone.DANGER
                        } else {
                            analyticsAssessment.overallRisk.tone
                        }
                        val riskColors = getAssessmentToneColors(riskTone)
                        Text(
                            text = if (analyticsAssessment.isFailed || analyticsAssessment.overallRisk == null) "ANALYSIS FAILED" else analyticsAssessment.overallRisk.status.uppercase(),
                            fontSize = 17.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = riskColors.content,
                            textAlign = TextAlign.Center
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = if (!analyticsAssessment.isPending && !analyticsAssessment.isFailed && activeRecord.confidence != null) {
                                "${t("Confidence")}: ${activeRecord.confidence}%"
                            } else {
                                "${t("Max Pixel Probability")}: ${analyticsAssessment.maxProbabilityPct ?: "N/A"} (${t("not diagnostic confidence")})"
                            },
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = AppTheme.colors.textPrimary,
                            textAlign = TextAlign.Center
                        )
                        if (analyticsAssessment.overallRisk?.suspectedFinding != null) {
                            Spacer(modifier = Modifier.height(3.dp))
                            Text(analyticsAssessment.overallRisk.suspectedFinding, fontSize = 12.sp, color = riskColors.content, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                // Quantitative PCA, Mask & Quality Metrics Card
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(t("EXPERIMENTAL METRICS & QUALITY"), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "${t("Tooth Alignment")}: ${analyticsAssessment.toothAlignment.status}",
                            fontSize = 12.5.sp,
                            color = AppTheme.colors.textPrimary,
                            fontWeight = FontWeight.SemiBold
                        )
                        if (expSeg?.maskPixels != null) {
                            Text(
                                text = "Segmented Mask: ${expSeg.maskPixels} px • Regions: ${expSeg.regionCount ?: 0} • Largest: ${expSeg.largestRegionPixels ?: 0} px",
                                fontSize = 12.sp,
                                color = AppTheme.colors.textSecondary
                            )
                        }
                        if (quality != null) {
                            Text(
                                text = "Image Quality: ${quality.summary} (${quality.resolution})",
                                fontSize = 12.sp,
                                color = AppTheme.colors.textSecondary
                            )
                        } else {
                            Text(
                                text = t("Canal curvature & working length require dedicated root-canal segmentation models."),
                                fontSize = 12.sp,
                                color = AppTheme.colors.textSecondary
                            )
                        }
                    }
                }

                // Clinical Insights Card
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.danger.copy(alpha = 0.06f)),
                    border = BorderStroke(1.dp, AppTheme.colors.danger.copy(alpha = 0.25f)),
                    elevation = CardDefaults.cardElevation(0.dp)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(t("CLINICAL INSIGHTS"), fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.danger)
                        val cleanClinical = remember(activeRecord) { filterClinicalFindings(activeRecord.diagnoses) }
                        if (cleanClinical.isNotEmpty()) {
                            cleanClinical.forEach { diag ->
                                Text(
                                    "${diag.finding}: ${diag.details}",
                                    fontSize = 12.5.sp,
                                    color = AppTheme.colors.textPrimary,
                                    lineHeight = 18.sp
                                )
                            }
                        } else {
                            Text(
                                text = analyticsAssessment.overallRisk?.recommendedAction ?: t("No validated clinical findings recorded for this scan."),
                                fontSize = 12.5.sp,
                                color = AppTheme.colors.textSecondary
                            )
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}
