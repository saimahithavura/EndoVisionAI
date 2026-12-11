package com.example.endovisionai

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HistoryPage(
    historyList: List<AnalysisRecord>,
    unreadNotificationsCount: Int = 0,
    onClearHistory: () -> Unit,
    onHomeClick: () -> Unit,
    onProfileClick: () -> Unit,
    onNotificationsClick: () -> Unit = {},
    onSettingsClick: () -> Unit,
    onAnalyticsClick: () -> Unit,
    onUploadClick: () -> Unit,
    onCameraLaunch: () -> Unit,
    onGalleryLaunch: (android.net.Uri) -> Unit,
    onViewReport: (AnalysisRecord) -> Unit = {}
) {
    var searchQuery by remember { mutableStateOf("") }
    var showClearDialog by remember { mutableStateOf(false) }

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    val filteredList = remember(historyList, searchQuery) {
        val q = searchQuery.trim().lowercase(Locale.US)
        if (q.isEmpty()) {
            historyList
        } else {
            historyList.filter { record ->
                val summary = deriveClinicalAssessmentSummary(record)
                record.patientId.lowercase(Locale.US).contains(q) ||
                    record.patientName.lowercase(Locale.US).contains(q) ||
                    record.toothInfo.lowercase(Locale.US).contains(q) ||
                    record.badgeText.lowercase(Locale.US).contains(q) ||
                    record.riskLevel.lowercase(Locale.US).contains(q) ||
                    summary.historyRow.searchableText.contains(q)
            }
        }
    }

    if (showClearDialog) {
        AlertDialog(
            onDismissRequest = { showClearDialog = false },
            title = { Text(t("Clear Records")) },
            text = { Text(t("Are you sure you want to permanently delete all clinical records? This action cannot be undone.")) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showClearDialog = false
                        onClearHistory()
                    }
                ) {
                    Text(t("Delete"), color = AppTheme.colors.danger)
                }
            },
            dismissButton = {
                TextButton(onClick = { showClearDialog = false }) {
                    Text(t("Cancel"), color = AppTheme.colors.textSecondary)
                }
            }
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AppLogo(modifier = Modifier.size(24.dp), color = MaterialTheme.colorScheme.primary)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("EndoVision AI", fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary, fontSize = 17.sp)
                    }
                },
                actions = {
                    IconButton(onClick = onNotificationsClick) {
                        BadgedBox(
                            badge = {
                                if (unreadNotificationsCount > 0) {
                                    Badge(containerColor = AppTheme.colors.danger) {
                                        Text("$unreadNotificationsCount", color = Color.White, fontSize = 9.sp)
                                    }
                                }
                            }
                        ) {
                            Icon(Icons.Default.Notifications, contentDescription = "Notifications", tint = AppTheme.colors.textSecondary)
                        }
                    }
                    IconButton(onClick = onProfileClick) {
                        Icon(Icons.Outlined.Person, contentDescription = "Profile", tint = AppTheme.colors.textSecondary)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent)
            )
        },
        bottomBar = {
            SharedBottomNavigation(
                currentRoute = "history",
                onHomeClick = onHomeClick,
                onUploadClick = onUploadClick,
                onHistoryClick = { },
                onAnalyticsClick = onAnalyticsClick,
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
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Text(
                text = t("Radiographic Logs"),
                fontSize = 24.sp,
                fontWeight = FontWeight.ExtraBold,
                color = MaterialTheme.colorScheme.secondary
            )
            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    t("Clinical History"),
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.secondary
                )
                if (historyList.isNotEmpty()) {
                    TextButton(onClick = { showClearDialog = true }) {
                        Text(
                            t("Clear History"),
                            color = AppTheme.colors.danger,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.5.sp
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text(t("Search patient name, ID, or finding..."), color = AppTheme.colors.textSecondary, fontSize = 12.5.sp) },
                leadingIcon = { Icon(Icons.Default.Search, null, tint = AppTheme.colors.textSecondary, modifier = Modifier.size(18.dp)) },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                    unfocusedContainerColor = AppTheme.colors.glassBg,
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.2f),
                    focusedTextColor = AppTheme.colors.textPrimary,
                    unfocusedTextColor = AppTheme.colors.textPrimary
                ),
                singleLine = true
            )

            Spacer(modifier = Modifier.height(14.dp))

            if (filteredList.isEmpty()) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Box(
                        modifier = Modifier
                            .size(120.dp)
                            .clip(RoundedCornerShape(28.dp))
                            .background(AppTheme.colors.glassBg),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.FolderOpen,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(46.dp)
                        )
                    }
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = t("No recent diagnostic records found."),
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        textAlign = TextAlign.Center,
                        color = MaterialTheme.colorScheme.secondary
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = t("Processed radiographic scans matching your search will appear here."),
                        fontSize = 13.sp,
                        color = AppTheme.colors.textSecondary,
                        textAlign = TextAlign.Center,
                        lineHeight = 18.sp,
                        modifier = Modifier.padding(horizontal = 16.dp)
                    )
                }
            } else {
                filteredList.forEach { record ->
                    HistoryCard(record, onReportClick = { onViewReport(record) })
                    Spacer(modifier = Modifier.height(10.dp))
                }
            }

            Spacer(modifier = Modifier.height(20.dp))
        }
    }
}

@Composable
fun HistoryCard(record: AnalysisRecord, onReportClick: () -> Unit) {
    val row = remember(record) { deriveClinicalAssessmentSummary(record).historyRow }
    val findingColors = getAssessmentToneColors(row.findingTone)
    val riskColors = getAssessmentToneColors(row.overallRiskTone)
    val statusColors = getAssessmentToneColors(row.analysisStatusTone)
    val dateStr = try {
        record.createdAt.split("T")[0]
    } catch (_: Exception) {
        "N/A"
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val displayName = if (record.patientName.isNotEmpty()) {
                    "${record.patientName} (#${record.patientId})"
                } else {
                    "Patient #${record.patientId}"
                }
                Text(
                    text = displayName,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 14.5.sp,
                    color = AppTheme.colors.textPrimary,
                    modifier = Modifier.weight(1f).padding(end = 8.dp)
                )
                Text(
                    text = dateStr,
                    fontSize = 11.5.sp,
                    color = AppTheme.colors.textSecondary
                )
            }

            Spacer(modifier = Modifier.height(8.dp))
            HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha = 0.1f))
            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                    Text(
                        text = t("Identified Finding"),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppTheme.colors.textSecondary
                    )
                    Text(
                        text = t(row.identifiedFinding),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (row.findingTone == AssessmentTone.NEUTRAL) AppTheme.colors.textSecondary else findingColors.content
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = t("Max Pixel Probability"),
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = AppTheme.colors.textSecondary
                    )
                    Text(
                        text = row.maxProbabilityText,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = AppTheme.colors.textPrimary
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Surface(
                        color = riskColors.background,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, riskColors.border)
                    ) {
                        Text(
                            text = t(row.overallRiskStatus),
                            color = riskColors.content,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                    Surface(
                        color = statusColors.background,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, statusColors.border)
                    ) {
                        Text(
                            text = t(row.analysisStatus),
                            color = statusColors.content,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }

                Button(
                    onClick = onReportClick,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.1f),
                        contentColor = MaterialTheme.colorScheme.primary
                    ),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    elevation = ButtonDefaults.buttonElevation(0.dp)
                ) {
                    Text(t("View"), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                }
            }
        }
    }
}
