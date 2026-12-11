package com.example.endovisionai

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyProfilePage(
    name: String,
    age: String,
    gender: String,
    phone: String,
    email: String, // NEW: Added email parameter
    hospital: String,
    specialization: String,
    experience: String,
    avatar: String?,
    onBackClick: () -> Unit,
    onEditProfileClick: () -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(t("Profile"), fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary, fontSize = 20.sp) },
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
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Profile Image (Matching Web Style)
            Surface(
                modifier = Modifier.size(120.dp),
                shape = CircleShape,
                color = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                border = BorderStroke(2.dp, MaterialTheme.colorScheme.surface),
                shadowElevation = 4.dp
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (!avatar.isNullOrEmpty()) {
                        coil.compose.AsyncImage(
                            model = if (avatar.startsWith("http")) avatar else "http://localhost:5000$avatar",
                            contentDescription = "Profile Picture",
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                            modifier = Modifier.fillMaxSize()
                        )
                    } else {
                        Icon(Icons.Default.Person, null, modifier = Modifier.size(60.dp), tint = AppTheme.colors.textSecondary)
                    }
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // Main Info Card
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    ProfileInfoRow(t("FULL NAME"), name)

                    Row(modifier = Modifier.fillMaxWidth()) {
                        Box(modifier = Modifier.weight(1f)) { ProfileInfoRow(t("AGE"), age) }
                        Box(modifier = Modifier.weight(1f)) { ProfileInfoRow(t("GENDER"), t(gender)) }
                    }

                    ProfileInfoRow(t("PHONE NUMBER"), phone)

                    ProfileInfoRow(t("EMAIL ID"), email)

                    ProfileInfoRow(t("INSTITUTION / HOSPITAL"), hospital.ifBlank { t("Not Added") })
                    ProfileInfoRow(t("SPECIALIZATION"), specialization.ifBlank { t("Not Added") })
                    ProfileInfoRow(t("EXPERIENCE (YEARS)"), if(experience.isBlank()) t("Not Added") else "$experience Years")

                    Text(t("CERTIFICATIONS"), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary, letterSpacing = 1.sp)
                    Text(t("Not Added"), fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AppTheme.colors.textSecondary.copy(alpha=0.5f))
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // Edit Button
            Button(
                onClick = onEditProfileClick,
                modifier = Modifier.fillMaxWidth().height(56.dp),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                shape = RoundedCornerShape(16.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
            ) {
                Icon(Icons.Default.Edit, null, tint = MaterialTheme.colorScheme.onPrimary)
                Spacer(Modifier.width(8.dp))
                Text(t("Edit Profile"), fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
            }
            Spacer(modifier = Modifier.height(20.dp))
        }
    }
}

@Composable
fun ProfileInfoRow(label: String, value: String) {
    Column(modifier = Modifier.padding(bottom = 16.dp)) {
        Text(text = label, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = AppTheme.colors.textSecondary, letterSpacing = 1.sp)
        Text(text = value, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary)
        HorizontalDivider(modifier = Modifier.padding(top = 8.dp), thickness = 1.dp, color = AppTheme.colors.textSecondary.copy(alpha=0.1f))
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun MyProfilePreview() {
    MyProfilePage(
        "Julian Reed",
        "38",
        "Male",
        "+1 (555) 000-0000",
        "julian.reed@dental.com", // Dummy email for preview
        "City Dental",
        "Surgery",
        "12",
        null,
        {}, {}
    )
}