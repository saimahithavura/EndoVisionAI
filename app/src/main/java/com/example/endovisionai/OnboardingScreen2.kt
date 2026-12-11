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
fun OnboardingScreen2(
    onNextClick: () -> Unit,   // Will redirect to OnboardingScreen3
    onSkipClick: () -> Unit    // Will redirect to LoginPage
) {
    SharedOnboardingLayout(
        onSkipClick = onSkipClick,
        title = "Smart X-ray\nEvaluation",
        description = "Instantly process and evaluate X-rays to identify cavities and root canal needs.",
        pageIndex = 1,
        buttonText = "Next",
        onButtonClick = onNextClick
    ) {
        Column(modifier = Modifier.weight(1f)) {
            // Scanning Status Badge (as seen in image)
            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                Surface(
                    color = MaterialTheme.colorScheme.surface.copy(alpha = 0.8f),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.padding(bottom = 8.dp)
                ) {
                    Row(modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(modifier = Modifier
                            .size(6.dp)
                            .background(MaterialTheme.colorScheme.primary, CircleShape))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("SCANNING...", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                    }
                }
            }

            Box(contentAlignment = Alignment.BottomStart, modifier = Modifier.weight(1f)) {
                Card(
                    shape = RoundedCornerShape(40.dp),
                    modifier = Modifier.fillMaxSize(),
                    colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                        androidx.compose.foundation.Image(
                            painter = androidx.compose.ui.res.painterResource(id = R.drawable.onboarding_2_root_canal),
                            contentDescription = "X-Ray Analysis",
                            modifier = Modifier.fillMaxSize(),
                            contentScale = androidx.compose.ui.layout.ContentScale.Fit
                        )
                    }
                }

                // AI READY Badge
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shape = RoundedCornerShape(20.dp),
                    modifier = Modifier.padding(start = 16.dp, bottom = 16.dp),
                    shadowElevation = 2.dp
                ) {
                    Row(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("🛡️ AI READY", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
                    }
                }
            }
        }
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun OnboardingScreen2Preview() {
    OnboardingScreen2(
        onNextClick = {},
        onSkipClick = {}
    )
}
