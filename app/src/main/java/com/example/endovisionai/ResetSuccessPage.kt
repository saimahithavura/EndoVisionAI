package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.delay

@Composable
fun ResetSuccessScreen(onTimeout: () -> Unit) {
    // 2 Second Timer logic
    LaunchedEffect(Unit) {
        delay(2000)
        onTimeout()
    }

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(backgroundGradient),
        contentAlignment = Alignment.TopCenter
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(modifier = Modifier.height(160.dp))
            Icon(
                imageVector = Icons.Default.CheckCircle,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(100.dp)
            )
            Spacer(modifier = Modifier.height(24.dp))
            Text(
                text = "Password Reset!",
                fontSize = 28.sp,
                fontWeight = FontWeight.ExtraBold,
                color = MaterialTheme.colorScheme.secondary
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Redirecting to Login...",
                fontSize = 15.sp,
                color = AppTheme.colors.textSecondary
            )
        }
    }
}
@Preview(showBackground = true, showSystemUi = true)
@Composable
fun ResetSuccessPreview() {
    ResetSuccessScreen(onTimeout = {})
}