package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.AppTheme

@Composable
fun OnboardingScreen3(
    onLoginClick: () -> Unit // This redirects to the LoginPage
) {
    SharedOnboardingLayout(
        onSkipClick = null, // No SKIP button on the last screen
        title = "Improve Clinical\nAccuracy",
        description = "Reduce diagnostic errors and provide better patient care with AI insights.",
        pageIndex = 2,
        buttonText = "Login",
        onButtonClick = onLoginClick
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.weight(1f)) {
            Card(
                shape = RoundedCornerShape(40.dp),
                modifier = Modifier.fillMaxSize(),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.fillMaxSize()
                ) {
                    androidx.compose.foundation.Image(
                        painter = androidx.compose.ui.res.painterResource(id = R.drawable.onboarding_3_ai_risk),
                        contentDescription = "Accuracy",
                        modifier = Modifier.fillMaxSize(),
                        contentScale = androidx.compose.ui.layout.ContentScale.Fit
                    )
                }
            }

            // Badge 1: 99.8% Accuracy
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(start = 10.dp, bottom = 40.dp), // Adjusted padding to fit inside dynamic size
                shadowElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("🪄 99.8% Accuracy", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                }
            }

            // Badge 2: Precision Match
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(end = 10.dp, top = 20.dp), // Adjusted padding to fit inside dynamic size
                shadowElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(modifier = Modifier.size(6.dp).background(MaterialTheme.colorScheme.primary, CircleShape))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Precision Match", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                }
            }
        }
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun OnboardingScreen3Preview() {
    OnboardingScreen3(
        onLoginClick = {}
    )
}