package com.example.endovisionai

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.AppTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsInboxScreen(
    notifications: List<NotificationItem>,
    historyList: List<AnalysisRecord>,
    onMarkRead: (Int) -> Unit,
    onMarkAllRead: () -> Unit,
    onViewReport: (AnalysisRecord) -> Unit,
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

    var activeTab by remember { mutableStateOf("all") } // all, unread, read
    var searchQuery by remember { mutableStateOf("") }

    val unreadCount = notifications.count { !it.read }
    val readCount = notifications.count { it.read }

    val filteredBySearch = notifications.filter { item ->
        searchQuery.isBlank() ||
            item.text.contains(searchQuery, ignoreCase = true) ||
            item.type.contains(searchQuery, ignoreCase = true)
    }

    val displayList = when (activeTab) {
        "unread" -> filteredBySearch.filter { !it.read }
        "read" -> filteredBySearch.filter { it.read }
        else -> filteredBySearch
    }

    fun findMatchingScan(text: String): AnalysisRecord? {
        val regex = Regex("Patient #([A-Za-z0-9_-]+)", RegexOption.IGNORE_CASE)
        val pid = regex.find(text)?.groupValues?.getOrNull(1) ?: return null
        return historyList.find { it.patientId == pid }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            t("Clinical Alerts"),
                            fontWeight = FontWeight.ExtraBold,
                            color = MaterialTheme.colorScheme.secondary,
                            fontSize = 20.sp
                        )
                        if (unreadCount > 0) {
                            Spacer(modifier = Modifier.width(8.dp))
                            Surface(
                                color = AppTheme.colors.danger,
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text(
                                    "$unreadCount",
                                    color = Color.White,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }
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
                actions = {
                    if (unreadCount > 0) {
                        TextButton(onClick = onMarkAllRead) {
                            Icon(
                                Icons.Default.DoneAll,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                t("Mark All"),
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp
                            )
                        }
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
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Search Input
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text(t("Search notifications..."), color = AppTheme.colors.textSecondary) },
                leadingIcon = { Icon(Icons.Default.Search, null, tint = AppTheme.colors.textSecondary) },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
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

            // Filter Tabs
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                listOf(
                    Triple("all", "${t("All")} (${notifications.size})", activeTab == "all"),
                    Triple("unread", "${t("Unread")} ($unreadCount)", activeTab == "unread"),
                    Triple("read", "${t("Read")} ($readCount)", activeTab == "read")
                ).forEach { (key, label, selected) ->
                    Surface(
                        modifier = Modifier
                            .weight(1f)
                            .clickable { activeTab = key },
                        shape = RoundedCornerShape(12.dp),
                        color = if (selected) MaterialTheme.colorScheme.primary else AppTheme.colors.glassBg,
                        border = BorderStroke(
                            1.dp,
                            if (selected) MaterialTheme.colorScheme.primary else AppTheme.colors.textSecondary.copy(alpha = 0.2f)
                        )
                    ) {
                        Text(
                            text = label,
                            color = if (selected) MaterialTheme.colorScheme.onPrimary else AppTheme.colors.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            modifier = Modifier.padding(vertical = 10.dp, horizontal = 8.dp)
                        )
                    }
                }
            }

            if (displayList.isEmpty()) {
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
                        Icon(
                            Icons.Default.Notifications,
                            contentDescription = null,
                            tint = AppTheme.colors.textSecondary,
                            modifier = Modifier.size(48.dp)
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = when (activeTab) {
                                "unread" -> t("You're all caught up! No unread clinical alerts.")
                                "read" -> t("No read notifications yet.")
                                else -> t("No notifications found.")
                            },
                            color = AppTheme.colors.textSecondary,
                            fontSize = 14.sp,
                            textAlign = TextAlign.Center
                        )
                    }
                }
            } else {
                displayList.forEach { item ->
                    val isWarning = item.type == "warning"
                    val isSuccess = item.type == "success"
                    val accentColor = when {
                        isWarning -> AppTheme.colors.danger
                        isSuccess -> AppTheme.colors.success
                        else -> MaterialTheme.colorScheme.primary
                    }
                    val icon = when {
                        isWarning -> Icons.Default.Warning
                        isSuccess -> Icons.Default.CheckCircle
                        else -> Icons.Default.Info
                    }
                    val matchingScan = findMatchingScan(item.text)

                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = if (!item.read) BorderStroke(1.5.dp, accentColor.copy(alpha = 0.5f)) else null,
                        elevation = CardDefaults.cardElevation(defaultElevation = if (!item.read) 2.dp else 0.dp)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Top
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .background(accentColor.copy(alpha = 0.12f), RoundedCornerShape(10.dp)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(icon, null, tint = accentColor, modifier = Modifier.size(20.dp))
                                }
                                Spacer(modifier = Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Surface(
                                            color = accentColor.copy(alpha = 0.12f),
                                            shape = RoundedCornerShape(6.dp)
                                        ) {
                                            Text(
                                                text = if (isWarning) t("RISK ALERT") else if (isSuccess) t("VALIDATED") else t("INFO"),
                                                color = accentColor,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.ExtraBold,
                                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                            )
                                        }
                                        if (!item.read) {
                                            Text(
                                                "● ${t("Unread")}",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = accentColor
                                            )
                                        }
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = item.text,
                                        fontSize = 14.sp,
                                        fontWeight = if (item.read) FontWeight.Normal else FontWeight.SemiBold,
                                        color = AppTheme.colors.textPrimary,
                                        lineHeight = 20.sp
                                    )
                                    if (item.createdAt.isNotBlank()) {
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = item.createdAt.replace("T", " ").take(19),
                                            fontSize = 11.sp,
                                            color = AppTheme.colors.textSecondary
                                        )
                                    }
                                }
                            }

                            if (!item.read || matchingScan != null) {
                                Spacer(modifier = Modifier.height(12.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.End,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (!item.read) {
                                        OutlinedButton(
                                            onClick = { onMarkRead(item.id) },
                                            shape = RoundedCornerShape(10.dp),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                        ) {
                                            Icon(Icons.Default.Check, null, modifier = Modifier.size(14.dp))
                                            Spacer(modifier = Modifier.width(4.dp))
                                            Text(t("Mark as Read"), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                    if (matchingScan != null) {
                                        Spacer(modifier = Modifier.width(8.dp))
                                        Button(
                                            onClick = {
                                                if (!item.read) onMarkRead(item.id)
                                                onViewReport(matchingScan)
                                            },
                                            shape = RoundedCornerShape(10.dp),
                                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                                        ) {
                                            Text(t("View Report"), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}
