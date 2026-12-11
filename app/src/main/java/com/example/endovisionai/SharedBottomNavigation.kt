package com.example.endovisionai

import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.endovisionai.ui.theme.AppTheme

@Composable
fun SharedBottomNavigation(
    currentRoute: String,
    onHomeClick: () -> Unit,
    onUploadClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onAnalyticsClick: () -> Unit,
    onSettingsClick: () -> Unit
) {
    NavigationBar(
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 8.dp,
        modifier = Modifier
            .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
            .height(90.dp)
    ) {
        NavigationBarItem(
            selected = currentRoute == "home",
            onClick = onHomeClick,
            icon = { Icon(if (currentRoute == "home") Icons.Filled.Home else Icons.Outlined.Home, null) },
            label = { Text(t("Home"), fontWeight = if (currentRoute == "home") FontWeight.Bold else null) },
            colors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                indicatorColor = AppTheme.colors.glassBg,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                unselectedIconColor = AppTheme.colors.textSecondary,
                unselectedTextColor = AppTheme.colors.textSecondary
            )
        )
        NavigationBarItem(
            selected = currentRoute == "upload",
            onClick = onUploadClick,
            icon = { Icon(if (currentRoute == "upload") Icons.Filled.PhotoCamera else Icons.Outlined.PhotoCamera, null) },
            label = { Text(t("Upload")) },
            colors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                indicatorColor = AppTheme.colors.glassBg,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                unselectedIconColor = AppTheme.colors.textSecondary,
                unselectedTextColor = AppTheme.colors.textSecondary
            )
        )
        NavigationBarItem(
            selected = currentRoute == "history",
            onClick = onHistoryClick,
            icon = { Icon(if (currentRoute == "history") Icons.Filled.History else Icons.Outlined.History, null) },
            label = { Text(t("Records")) },
            colors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                indicatorColor = AppTheme.colors.glassBg,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                unselectedIconColor = AppTheme.colors.textSecondary,
                unselectedTextColor = AppTheme.colors.textSecondary
            )
        )
        NavigationBarItem(
            selected = currentRoute == "clinical_analytics",
            onClick = onAnalyticsClick,
            icon = { Icon(if (currentRoute == "clinical_analytics") Icons.Filled.BarChart else Icons.Outlined.BarChart, null) },
            label = { Text(t("Analytics"), maxLines = 1) },
            colors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                indicatorColor = AppTheme.colors.glassBg,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                unselectedIconColor = AppTheme.colors.textSecondary,
                unselectedTextColor = AppTheme.colors.textSecondary
            )
        )
        NavigationBarItem(
            selected = currentRoute == "settings",
            onClick = onSettingsClick,
            icon = { Icon(if (currentRoute == "settings") Icons.Filled.Settings else Icons.Outlined.Settings, null) },
            label = { Text(t("Settings")) },
            colors = NavigationBarItemDefaults.colors(
                selectedIconColor = MaterialTheme.colorScheme.primary,
                indicatorColor = AppTheme.colors.glassBg,
                selectedTextColor = MaterialTheme.colorScheme.primary,
                unselectedIconColor = AppTheme.colors.textSecondary,
                unselectedTextColor = AppTheme.colors.textSecondary
            )
        )
    }
}
