package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.AppTheme

@Composable
fun SharedOnboardingLayout(
    onSkipClick: (() -> Unit)? = null,
    title: String,
    description: String,
    pageIndex: Int,
    buttonText: String,
    onButtonClick: () -> Unit,
    imageContent: @Composable ColumnScope.() -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(backgroundGradient)
            .systemBarsPadding()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // --- TOP BAR ---
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                AppLogo(modifier = Modifier.size(32.dp), color = MaterialTheme.colorScheme.secondary)
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "EndoVision AI", 
                    fontWeight = FontWeight.Bold, 
                    fontSize = 18.sp, 
                    color = MaterialTheme.colorScheme.secondary
                )
            }

            if (onSkipClick != null) {
                TextButton(onClick = onSkipClick) {
                    Text(text = "SKIP", color = AppTheme.colors.textSecondary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
            } else {
                Spacer(modifier = Modifier.width(48.dp)) // Placeholder to maintain space if needed, though SpaceBetween helps
            }
        }

        Spacer(modifier = Modifier.weight(0.5f))

        // --- IMAGE CONTENT ---
        imageContent()

        Spacer(modifier = Modifier.weight(0.5f))

        // --- TEXT CONTENT ---
        Text(
            text = title,
            fontSize = 28.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.secondary,
            textAlign = TextAlign.Center,
            lineHeight = 34.sp
        )

        Spacer(modifier = Modifier.height(16.dp))

        Text(
            text = description,
            fontSize = 16.sp,
            color = AppTheme.colors.textSecondary,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 20.dp)
        )

        Spacer(modifier = Modifier.weight(1f))

        // --- PAGER DOTS ---
        Row(horizontalArrangement = Arrangement.Center) {
            for (i in 0..2) {
                if (i == pageIndex) {
                    Box(modifier = Modifier
                        .size(width = 28.dp, height = 8.dp)
                        .background(MaterialTheme.colorScheme.primary, CircleShape))
                } else {
                    Box(modifier = Modifier
                        .size(8.dp)
                        .background(AppTheme.colors.textSecondary.copy(alpha=0.2f), CircleShape))
                }
                if (i < 2) Spacer(modifier = Modifier.width(6.dp))
            }
        }

        Spacer(modifier = Modifier.height(32.dp))

        // --- BUTTON ---
        Button(
            onClick = onButtonClick,
            modifier = Modifier
                .fillMaxWidth(0.9f)
                .height(56.dp),
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
            shape = RoundedCornerShape(16.dp),
            elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(buttonText, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
                Spacer(modifier = Modifier.width(8.dp))
                Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimary)
            }
        }
    }
}
