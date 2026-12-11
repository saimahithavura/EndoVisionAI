package com.example.endovisionai

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.example.endovisionai.ui.theme.AppTheme

@Composable
fun OnboardingScreen1(
    onNextClick: () -> Unit,
    onSkipClick: () -> Unit // This will be used to redirect to Login
) {
    SharedOnboardingLayout(
        onSkipClick = onSkipClick,
        title = "AI-Powered Dental\nAnalysis",
        description = "Leverage advanced machine learning to detect dental issues with high accuracy.",
        pageIndex = 0,
        buttonText = "Next",
        onButtonClick = onNextClick
    ) {
        Card(
            shape = RoundedCornerShape(40.dp),
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
        ) {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                androidx.compose.foundation.Image(
                    painter = androidx.compose.ui.res.painterResource(id = R.drawable.onboarding_1_radiography),
                    contentDescription = "AI Dental Diagnostics",
                    modifier = Modifier.fillMaxSize(),
                    contentScale = androidx.compose.ui.layout.ContentScale.Fit
                )
            }
        }
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun Onboarding1Preview() {
    OnboardingScreen1(
        onNextClick = {},
        onSkipClick = {}
    )
}
