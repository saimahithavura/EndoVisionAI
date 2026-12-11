package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    onHomeClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onUploadClick: () -> Unit,
    onAnalyticsClick: () -> Unit,
    onNavigateToSubpage: (String) -> Unit,
    onLogoutClick: () -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    var showLogoutDialog by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { 
                    Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Text(t("Settings"), fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary, fontSize = 20.sp) 
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent)
            )
        },
        bottomBar = {
            SharedBottomNavigation(
                currentRoute = "settings",
                onHomeClick = onHomeClick,
                onUploadClick = onUploadClick,
                onHistoryClick = onHistoryClick,
                onAnalyticsClick = onAnalyticsClick,
                onSettingsClick = { }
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
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text(
                t("SYSTEM CONFIGURATIONS"),
                fontSize = 11.sp,
                fontWeight = FontWeight.ExtraBold,
                color = AppTheme.colors.textSecondary,
                letterSpacing = 1.sp,
                modifier = Modifier.padding(bottom = 4.dp)
            )

            // Settings Items Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column {
                    SettingsRow(
                        icon = Icons.Outlined.Person,
                        title = t("Profile"),
                        onClick = { onNavigateToSubpage("profile") }
                    )
                    HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    SettingsRow(
                        icon = Icons.Outlined.Notifications,
                        title = t("Notifications"),
                        onClick = { onNavigateToSubpage("notifications") }
                    )
                    HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    SettingsRow(
                        icon = Icons.Outlined.Tune,
                        title = t("Preferences"),
                        onClick = { onNavigateToSubpage("preferences") }
                    )
                    HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    SettingsRow(
                        icon = Icons.Outlined.Palette,
                        title = t("Appearance"),
                        onClick = { onNavigateToSubpage("appearance") }
                    )
                    HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    SettingsRow(
                        icon = Icons.Outlined.Translate,
                        title = t("Language"),
                        onClick = { onNavigateToSubpage("language") }
                    )
                }
            }

            Text(
                t("SUPPORT & DETAILS"),
                fontSize = 11.sp,
                fontWeight = FontWeight.ExtraBold,
                color = AppTheme.colors.textSecondary,
                letterSpacing = 1.sp,
                modifier = Modifier.padding(top = 16.dp, bottom = 4.dp)
            )

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column {
                    SettingsRow(
                        icon = Icons.Outlined.HelpOutline,
                        title = t("Help & Support"),
                        onClick = { onNavigateToSubpage("help") }
                    )
                    HorizontalDivider(thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
                    SettingsRow(
                        icon = Icons.Outlined.Info,
                        title = t("About"),
                        onClick = { onNavigateToSubpage("about") }
                    )
                }
            }

            Spacer(modifier = Modifier.height(24.dp))

            // Logout row
            Button(
                onClick = { showLogoutDialog = true },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp),
                colors = ButtonDefaults.buttonColors(containerColor = AppTheme.colors.danger.copy(alpha = 0.1f)),
                shape = RoundedCornerShape(16.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp)
            ) {
                Icon(Icons.Default.ExitToApp, contentDescription = null, tint = AppTheme.colors.danger)
                Spacer(modifier = Modifier.width(8.dp))
                Text(t("Log Out"), fontSize = 16.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.danger)
            }
        }
    }

    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            title = { Text("Log Out?", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.secondary) },
            text = { Text("Are you sure you want to end your current diagnostic session?", color = AppTheme.colors.textPrimary) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLogoutDialog = false
                        onLogoutClick()
                    }
                ) {
                    Text("LOGOUT", color = AppTheme.colors.danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }) {
                    Text("CANCEL", color = AppTheme.colors.textSecondary, fontWeight = FontWeight.Bold)
                }
            },
            containerColor = MaterialTheme.colorScheme.surface
        )
    }
}

@Composable
fun SettingsRow(
    icon: ImageVector,
    title: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(vertical = 20.dp, horizontal = 20.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(24.dp))
            Spacer(modifier = Modifier.width(16.dp))
            Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AppTheme.colors.textPrimary)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = AppTheme.colors.textSecondary.copy(alpha=0.5f))
    }
}
