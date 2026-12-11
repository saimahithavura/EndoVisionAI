package com.example.endovisionai

import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.LocalHospital
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Translate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

// Common layout wrapper
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsSubpageContainer(
    title: String,
    onBackClick: () -> Unit,
    content: @Composable ColumnScope.() -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(title, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary, fontSize = 20.sp) },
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
                .padding(24.dp)
        ) {
            content()
        }
    }
}

// 1. Notifications Page
@Composable
fun NotificationsSettingsScreen(
    email: String? = null,
    settings: UserSettings? = null,
    onUpdateSettings: (UserSettings) -> Unit = {},
    onBackClick: () -> Unit
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var check1 by remember(settings) { mutableStateOf(settings?.notificationsEnabled ?: true) }
    var check2 by remember(email) { mutableStateOf(NetworkService.getLocalFlag(context, email, "daily_audit", true)) }
    var check3 by remember(email) { mutableStateOf(NetworkService.getLocalFlag(context, email, "sys_updates", false)) }

    SettingsSubpageContainer(t("Notifications"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(t("MANAGE CLINICAL ALERTS"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(t("Procedural Error Alarms"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                            Text(t("Trigger alert when scans show potential underfilling or separations."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                        }
                        Switch(
                            checked = check1,
                            onCheckedChange = { enabled ->
                                check1 = enabled
                                val current = settings ?: UserSettings(true, "default", "English", "FDI", 75)
                                onUpdateSettings(current.copy(notificationsEnabled = enabled))
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = MaterialTheme.colorScheme.primary, checkedTrackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(t("Daily Audit Summaries"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                            Text(t("Receive summary metrics of all radiographs scanned."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                        }
                        Switch(
                            checked = check2,
                            onCheckedChange = { enabled ->
                                check2 = enabled
                                NetworkService.setLocalFlag(context, email, "daily_audit", enabled)
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = MaterialTheme.colorScheme.primary, checkedTrackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(t("System Updates & News"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                            Text(t("Notify when updated deep learning models are available."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                        }
                        Switch(
                            checked = check3,
                            onCheckedChange = { enabled ->
                                check3 = enabled
                                NetworkService.setLocalFlag(context, email, "sys_updates", enabled)
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = MaterialTheme.colorScheme.primary, checkedTrackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
                        )
                    }
                }
            }
        }
    }
}

// 2. Search History Screen
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchHistoryScreen(onBackClick: () -> Unit) {
    var searchQuery by remember { mutableStateOf("") }
    var mockHistory = remember {
        mutableStateListOf(
            "Patient #8210 - FDI Tooth 14",
            "Patient #7942 - FDI Tooth 03",
            "Patient #8103 - FDI Tooth 31",
            "Patient #7520 - FDI Tooth 22",
            "Patient #6402 - FDI Tooth 11"
        )
    }

    SettingsSubpageContainer(t("Clinical History"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(t("Clinical History").uppercase(), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)
                Text(t("Clear History").uppercase(), fontSize = 12.sp, color = AppTheme.colors.danger, fontWeight = FontWeight.Bold, modifier = Modifier.clickable { mockHistory.clear() })
            }

            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(t("Search patient ID or target tooth..."), color = AppTheme.colors.textSecondary) },
                leadingIcon = { Icon(Icons.Outlined.Search, null, tint = AppTheme.colors.textSecondary) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                    unfocusedContainerColor = AppTheme.colors.glassBg,
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                    focusedTextColor = AppTheme.colors.textPrimary,
                    unfocusedTextColor = AppTheme.colors.textPrimary
                ),
                singleLine = true
            )

            Card(
                modifier = Modifier.fillMaxWidth().weight(1f),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                val filteredList = mockHistory.filter { it.contains(searchQuery, ignoreCase = true) }
                if (filteredList.isEmpty()) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text(t("No recent diagnostic records found."), color = AppTheme.colors.textSecondary)
                    }
                } else {
                    Column(modifier = Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        filteredList.forEach { item ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.History, null, tint = AppTheme.colors.textSecondary, modifier = Modifier.size(20.dp))
                                    Spacer(modifier = Modifier.width(12.dp))
                                    Text(item, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = AppTheme.colors.textPrimary)
                                }
                                Icon(
                                    Icons.Default.Clear,
                                    null,
                                    tint = AppTheme.colors.textSecondary,
                                    modifier = Modifier.size(16.dp).clickable { mockHistory.remove(item) }
                                )
                            }
                            HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                        }
                    }
                }
            }
        }
    }
}

// 3. Reports Logs Screen
@Composable
fun ReportsSettingsScreen(onBackClick: () -> Unit) {
    val reports = listOf(
        "Report_Patient_8210_Obturation.pdf" to "2 hours ago",
        "Report_Patient_7942_RiskAnalysis.pdf" to "5 hours ago",
        "Report_Patient_8103_Validation.pdf" to "Yesterday"
    )

    SettingsSubpageContainer(t("View Diagnostic Report"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(t("View Diagnostic Report").uppercase(), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    reports.forEach { (fileName, time) ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(fileName, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = AppTheme.colors.textPrimary)
                                Text("Saved: $time", fontSize = 11.sp, color = AppTheme.colors.textSecondary)
                            }
                            IconButton(onClick = { /* Simulated PDF share */ }) {
                                Icon(Icons.Default.Share, "Share PDF", tint = MaterialTheme.colorScheme.primary)
                            }
                        }
                        HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    }
                }
            }
        }
    }
}

// 4. Preferences Screen
@Composable
fun PreferencesSettingsScreen(
    settings: UserSettings? = null,
    onUpdateSettings: (UserSettings) -> Unit = {},
    onBackClick: () -> Unit
) {
    var isFDI by remember(settings) { mutableStateOf((settings?.toothSystem ?: "FDI") == "FDI") }
    var threshold by remember(settings) { mutableFloatStateOf((settings?.aiThreshold ?: 75).toFloat()) }
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    var serverOriginInput by remember { mutableStateOf(NetworkService.getServerOrigin(context)) }
    var healthStatusText by remember { mutableStateOf<String?>(null) }
    var healthOk by remember { mutableStateOf<Boolean?>(null) }
    var testingHealth by remember { mutableStateOf(false) }

    SettingsSubpageContainer(t("Preferences"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(24.dp)) {
            Text(t("NOMENCLATURE & METRICS"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(t("FDI Tooth Notation System"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                            Text(t("Toggle to use FDI system labels instead of Universal Notation."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                        }
                        Switch(
                            checked = isFDI,
                            onCheckedChange = { checked ->
                                isFDI = checked
                                val current = settings ?: UserSettings(true, "default", "English", "FDI", 75)
                                onUpdateSettings(current.copy(toothSystem = if (checked) "FDI" else "Universal"))
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = MaterialTheme.colorScheme.primary, checkedTrackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
                        )
                    }

                    Spacer(modifier = Modifier.height(24.dp))

                    Text(t("AI ALARM THRESHOLD CONFIDENCE"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                    Text(t("Trigger clinical validation notification when AI evaluation confidence drops below set value."), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                    
                    Spacer(modifier = Modifier.height(16.dp))
                    
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Slider(
                            value = threshold,
                            onValueChange = { threshold = it },
                            onValueChangeFinished = {
                                val current = settings ?: UserSettings(true, "default", "English", "FDI", 75)
                                onUpdateSettings(current.copy(aiThreshold = threshold.toInt()))
                            },
                            valueRange = 50f..95f,
                            modifier = Modifier.weight(1f),
                            colors = SliderDefaults.colors(thumbColor = MaterialTheme.colorScheme.primary, activeTrackColor = MaterialTheme.colorScheme.primary)
                        )
                        Spacer(modifier = Modifier.width(16.dp))
                        Text("${threshold.toInt()}%", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = MaterialTheme.colorScheme.primary)
                    }
                }
            }

            Text(t("BACKEND SERVER CONNECTION"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        t("Emulator defaults to http://10.0.2.2:5000. For physical devices, use adb reverse (localhost:5000) or enter your workstation IP."),
                        fontSize = 11.5.sp,
                        color = AppTheme.colors.textSecondary,
                        lineHeight = 16.sp
                    )
                    OutlinedTextField(
                        value = serverOriginInput,
                        onValueChange = { serverOriginInput = it },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        placeholder = { Text("http://10.0.2.2:5000") }
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                NetworkService.setServerOrigin(context, serverOriginInput)
                                testingHealth = true
                                healthStatusText = null
                                coroutineScope.launch {
                                    val (ok, msg) = NetworkService.checkBackendHealth()
                                    healthOk = ok
                                    healthStatusText = msg
                                    testingHealth = false
                                }
                            },
                            enabled = !testingHealth,
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
                        ) {
                            Text(if (testingHealth) "Testing..." else t("Save & Test"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = {
                                NetworkService.setServerOrigin(context, null)
                                serverOriginInput = NetworkService.getServerOrigin(context)
                                healthStatusText = null
                                healthOk = null
                            },
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text(t("Reset Default"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                    if (healthStatusText != null) {
                        Text(
                            text = healthStatusText!!,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (healthOk == true) AppTheme.colors.success else AppTheme.colors.danger
                        )
                    }
                }
            }
        }
    }
}

// 5. Appearance Screen
@Composable
fun AppearanceSettingsScreen(
    settings: UserSettings?,
    onUpdateSettings: (UserSettings) -> Unit,
    onBackClick: () -> Unit
) {
    var selectedTheme by remember(settings) { mutableStateOf(NetworkService.normalizeTheme(settings?.theme)) }
    val themeOptions = listOf("light" to t("Light"), "dark" to t("Dark"), "default" to t("System Default"))

    SettingsSubpageContainer(t("Appearance"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(t("THEME SETTINGS"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    themeOptions.forEachIndexed { idx, (key, label) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { 
                                    selectedTheme = key
                                    val current = settings ?: UserSettings(true, "default", "English", "FDI", 75)
                                    onUpdateSettings(current.copy(theme = key))
                                }
                                .padding(vertical = 12.dp, horizontal = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(label, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = AppTheme.colors.textPrimary)
                            if (selectedTheme == key) {
                                Icon(Icons.Default.Check, null, tint = MaterialTheme.colorScheme.primary)
                            }
                        }
                        if (idx < themeOptions.size - 1) {
                            HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                        }
                    }
                }
            }
        }
    }
}

// 6. Language Screen
@Composable
fun LanguageSettingsScreen(
    settings: UserSettings?,
    onUpdateSettings: (UserSettings) -> Unit,
    onBackClick: () -> Unit
) {
    var selectedLanguage by remember(settings) { mutableStateOf(NetworkService.normalizeLanguage(settings?.language)) }
    val languages = listOf("English" to t("English"), "Telugu" to t("Telugu"), "Hindi" to t("Hindi"), "Spanish" to t("Spanish"), "Tamil" to t("Tamil"))

    SettingsSubpageContainer(t("Language"), onBackClick) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(t("REPORT TRANSLATION LOCALES"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    languages.forEachIndexed { idx, (key, label) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { 
                                    selectedLanguage = key
                                    val current = settings ?: UserSettings(true, "default", "English", "FDI", 75)
                                    onUpdateSettings(current.copy(language = key))
                                }
                                .padding(vertical = 12.dp, horizontal = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(label, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = AppTheme.colors.textPrimary)
                            if (selectedLanguage == key) {
                                Icon(Icons.Default.Check, null, tint = MaterialTheme.colorScheme.primary)
                            }
                        }
                        if (idx < languages.size - 1) {
                            HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                        }
                    }
                }
            }
        }
    }
}

// 7. Help & Support Screen
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HelpSupportScreen(onBackClick: () -> Unit) {
    var feedbackText by remember { mutableStateOf("") }
    var ticketSubmitted by remember { mutableStateOf(false) }
    
    val faqs = listOf(
        t("Is this app compliant with FDI numbering?") to t("Yes! Both FDI and Universal numbering systems are supported. Toggle FDI mode under Preferences."),
        t("How is risk index formulated?") to t("Apical risk indexes evaluate relative gap distance from obturation root fills to anatomical radiographic apices. Gaps exceeding 2.0mm trigger alarm status.")
    )

    SettingsSubpageContainer(t("Help & Support"), onBackClick) {
        Column(
            modifier = Modifier.verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(20.dp)
        ) {
            Text(t("FREQUENT CLINICAL QUESTIONS"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            faqs.forEach { (q, a) ->
                var expanded by remember { mutableStateOf(false) }
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
                ) {
                    Column(modifier = Modifier.clickable { expanded = !expanded }.padding(20.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(q, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.weight(1f), color = AppTheme.colors.textPrimary)
                            Icon(Icons.Outlined.ExpandMore, null, tint = AppTheme.colors.textSecondary)
                        }
                        AnimatedVisibility(visible = expanded) {
                            Text(a, fontSize = 13.sp, color = AppTheme.colors.textSecondary, modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            Text(t("SUBMIT A SUPPORT CASE"), fontSize = 11.sp, color = AppTheme.colors.textSecondary, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp)

            if (ticketSubmitted) {
                Surface(
                    color = AppTheme.colors.success.copy(alpha = 0.12f),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        t("Support note recorded locally. Please contact clinic IT support for urgent workstation assistance."),
                        color = AppTheme.colors.success,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }

            OutlinedTextField(
                value = feedbackText,
                onValueChange = { feedbackText = it },
                placeholder = { Text(t("Outline details of connection queries or radiographic analysis glitches here..."), color = AppTheme.colors.textSecondary) },
                modifier = Modifier.fillMaxWidth().height(120.dp),
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                    unfocusedContainerColor = AppTheme.colors.glassBg,
                    focusedTextColor = AppTheme.colors.textPrimary,
                    unfocusedTextColor = AppTheme.colors.textPrimary
                )
            )

            Button(
                onClick = {
                    if (feedbackText.isNotBlank()) {
                        feedbackText = ""
                        ticketSubmitted = true
                    }
                },
                enabled = feedbackText.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(56.dp),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                shape = RoundedCornerShape(16.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
            ) {
                Text(t("Submit Ticket"), fontWeight = FontWeight.Bold, fontSize = 16.sp, color = MaterialTheme.colorScheme.onPrimary)
            }
        }
    }
}

// 8. About Screen
@Composable
fun AboutScreen(onBackClick: () -> Unit) {
    var dialogInfo by remember { mutableStateOf<Pair<String, String>?>(null) }
    val termsLabel = t("Terms of Service")
    val privacyLabel = t("Privacy Policy")
    val fdaLabel = t("FDA Regulatory Info")

    SettingsSubpageContainer(t("About"), onBackClick) {
        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Spacer(modifier = Modifier.height(32.dp))
            Text("🦷", fontSize = 64.sp)
            Text("EndoVision AI", fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary)
            Text("Mobile Diagnostic Station v1.0.0", fontSize = 13.sp, color = AppTheme.colors.textSecondary)

            Card(
                modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(t("Clinical Statement"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AppTheme.colors.textPrimary)
                    Text(
                        t("EndoVision AI uses advanced machine learning patterns to audit rotary dental obturations. Output scores provide secondary reference recommendations and do not replace physical verification standard policies."),
                        fontSize = 13.sp,
                        color = AppTheme.colors.textSecondary,
                        textAlign = TextAlign.Justify,
                        lineHeight = 20.sp
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                termsLabel,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clickable {
                    dialogInfo = termsLabel to "EndoVision AI is an assistive radiographic review platform intended for licensed dental professionals. Clinicians remain solely responsible for diagnostic and treatment decisions."
                }
            )
            Text(
                privacyLabel,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clickable {
                    dialogInfo = privacyLabel to "Patient radiographs and clinician profile records are stored in your workstation database and authenticated with JWT tokens."
                }
            )
            Text(
                fdaLabel,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clickable {
                    dialogInfo = fdaLabel to "Investigational assistive software. Automated segmentation and morphological metrics are pending clinical dataset training and validation."
                }
            )
        }
    }

    dialogInfo?.let { (title, body) ->
        AlertDialog(
            onDismissRequest = { dialogInfo = null },
            title = { Text(title, fontWeight = FontWeight.Bold) },
            text = { Text(body) },
            confirmButton = {
                TextButton(onClick = { dialogInfo = null }) {
                    Text("OK", fontWeight = FontWeight.Bold)
                }
            }
        )
    }
}
