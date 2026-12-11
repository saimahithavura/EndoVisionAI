package com.example.endovisionai

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    userName: String,
    historyList: List<AnalysisRecord> = emptyList(),
    unreadNotificationsCount: Int = 0,
    onProfileClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onCameraLaunch: () -> Unit,
    onUploadClick: () -> Unit,
    onNotificationsClick: () -> Unit,
    onClinicalAnalyticsClick: () -> Unit,
    onAnalyzeSuccess: (AnalysisRecord) -> Unit,
    onViewReport: (AnalysisRecord) -> Unit = {}
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    var nameState by remember(userName) { mutableStateOf(userName) }
    var recentAnalyses by remember(historyList) { mutableStateOf(historyList) }
    var backendHealthy by remember { mutableStateOf<Boolean?>(null) }

    LaunchedEffect(historyList) {
        recentAnalyses = historyList
    }

    LaunchedEffect(Unit) {
        try {
            val profile = NetworkService.getProfile()
            nameState = profile.name
        } catch (e: Exception) {
            e.printStackTrace()
        }
        try {
            recentAnalyses = NetworkService.getHistory()
        } catch (e: Exception) {
            e.printStackTrace()
        }
        try {
            val (ok, _) = NetworkService.checkBackendHealth()
            backendHealthy = ok
        } catch (_: Exception) {
            backendHealthy = false
        }
    }

    val stats = remember(recentAnalyses) { calculateDashboardStats(recentAnalyses) }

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
                    val badgeColor = if (backendHealthy == false) AppTheme.colors.warning else AppTheme.colors.success
                    val badgeLabel = if (backendHealthy == false) "● Offline" else "● Online"
                    Surface(color = badgeColor.copy(alpha = 0.15f), shape = RoundedCornerShape(10.dp), modifier = Modifier.padding(end = 4.dp)) {
                        Text(badgeLabel, color = badgeColor, fontSize = 10.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 7.dp, vertical = 4.dp))
                    }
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
                currentRoute = "home",
                onHomeClick = { },
                onUploadClick = onUploadClick,
                onHistoryClick = onHistoryClick,
                onAnalyticsClick = onClinicalAnalyticsClick,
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
                text = "${t("Hello, ")}${nameState.ifBlank { "Doctor" }}",
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                color = AppTheme.colors.textSecondary,
                modifier = Modifier.padding(bottom = 10.dp)
            )

            // Dashboard Statistics (matches Web counters & exclusions)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = t("Patients Scanned"),
                    value = "${stats.patientsScanned}",
                    subtitle = null,
                    icon = Icons.Default.People,
                    iconTint = MaterialTheme.colorScheme.primary,
                    iconBg = MaterialTheme.colorScheme.primary.copy(alpha = 0.1f)
                )
                StatCard(
                    title = t("Risk Cases"),
                    value = "${stats.riskCases}",
                    subtitle = null,
                    icon = Icons.Default.Warning,
                    iconTint = AppTheme.colors.danger,
                    iconBg = AppTheme.colors.danger.copy(alpha = 0.1f)
                )
                StatCard(
                    title = t("Standard / Routine"),
                    value = "${stats.routineCases}",
                    subtitle = null,
                    icon = Icons.Default.CheckCircle,
                    iconTint = AppTheme.colors.success,
                    iconBg = AppTheme.colors.success.copy(alpha = 0.1f)
                )
            }

            Spacer(modifier = Modifier.height(14.dp))

            // New Patient Scan Upload (full-width compact card, no unused Risk Alerts Breakdown slot)
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(0.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        t("NEW PATIENT SCAN UPLOAD"),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = MaterialTheme.colorScheme.secondary,
                        letterSpacing = 0.5.sp
                    )
                    Spacer(modifier = Modifier.height(10.dp))

                    val stroke = Stroke(width = 3f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 12f)))
                    val uploadStrokeColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .drawBehind {
                                drawRoundRect(
                                    color = uploadStrokeColor,
                                    style = stroke,
                                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(12.dp.toPx())
                                )
                            }
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.03f), RoundedCornerShape(12.dp))
                            .clickable { onUploadClick() }
                            .padding(18.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Box(
                                modifier = Modifier
                                    .size(48.dp)
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.1f), CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.CloudUpload, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(24.dp))
                            }
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(t("Upload Dental Radiograph"), fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary, fontSize = 14.sp)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(t("Drag & drop radiograph or click to browse (JPG, JPEG, PNG)"), color = AppTheme.colors.textSecondary, fontSize = 11.5.sp, textAlign = TextAlign.Center)
                            Spacer(modifier = Modifier.height(12.dp))
                            Button(
                                onClick = onUploadClick,
                                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp)
                            ) {
                                Text(t("Choose X-ray"), fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            // Recent Patient Diagnostics & Queue
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(0.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            t("RECENT DIAGNOSTICS & QUEUE"),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.secondary,
                            letterSpacing = 0.5.sp
                        )
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { onHistoryClick() }) {
                            Text(t("View All"), fontSize = 12.sp, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(4.dp))
                            Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(13.dp))
                        }
                    }
                    Spacer(modifier = Modifier.height(10.dp))

                    if (recentAnalyses.isEmpty()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 22.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(t("No patient scans yet"), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = AppTheme.colors.textPrimary)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(t("Upload a dental radiograph to begin analysis."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                        }
                    } else {
                        recentAnalyses.take(5).forEachIndexed { idx, record ->
                            val row = deriveClinicalAssessmentSummary(record).historyRow
                            val riskColors = getAssessmentToneColors(row.overallRiskTone)
                            val findingColors = getAssessmentToneColors(row.findingTone)

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onViewReport(record) }
                                    .padding(vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .background(Color(0xFF1E293B), RoundedCornerShape(7.dp)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text("XRAY", color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                }
                                Spacer(modifier = Modifier.width(12.dp))

                                Column(modifier = Modifier.weight(1f)) {
                                    val displayName = if (record.patientName.isNotEmpty()) "${record.patientName} (#${record.patientId})" else "${t("Patient")} #${record.patientId}"
                                    Text(
                                        displayName,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                        color = AppTheme.colors.textPrimary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        "${record.createdAt.split("T").firstOrNull() ?: ""} • Max Prob: ${row.maxProbabilityText}",
                                        fontSize = 11.sp,
                                        color = AppTheme.colors.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        row.identifiedFinding,
                                        fontSize = 11.5.sp,
                                        color = if (row.findingTone == AssessmentTone.NEUTRAL) AppTheme.colors.textSecondary else findingColors.content,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }

                                Spacer(modifier = Modifier.width(8.dp))

                                val compactBadgeLabel = when {
                                    row.analysisStatus == "Failed" -> "FAILED"
                                    row.overallRiskStatus == "Potential Risk Detected" -> "POTENTIAL RISK"
                                    else -> "NO RISK SIGNAL"
                                }
                                Surface(
                                    color = riskColors.background,
                                    shape = RoundedCornerShape(16.dp),
                                    border = BorderStroke(1.dp, riskColors.border)
                                ) {
                                    Text(
                                        compactBadgeLabel,
                                        color = riskColors.content,
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                            if (idx < recentAnalyses.take(5).lastIndex) {
                                HorizontalDivider(color = AppTheme.colors.textSecondary.copy(alpha = 0.1f))
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
fun StatCard(
    title: String,
    value: String,
    subtitle: String? = null,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    iconTint: Color,
    iconBg: Color
) {
    Card(
        modifier = Modifier.width(if (subtitle != null) 186.dp else 148.dp),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
        elevation = CardDefaults.cardElevation(0.dp)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .background(iconBg, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(19.dp))
            }
            Spacer(modifier = Modifier.height(10.dp))
            Text(title, fontSize = 11.5.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.Medium)
            Spacer(modifier = Modifier.height(2.dp))
            Text(value, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textPrimary)
            if (!subtitle.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(3.dp))
                Text(subtitle, fontSize = 9.5.sp, color = AppTheme.colors.textSecondary, lineHeight = 12.sp)
            }
        }
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun HomeScreenPreview() {
    HomeScreen("Julian", emptyList(), 0, {}, {}, {}, {}, {}, {}, {}, {})
}
