package com.example.endovisionai

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompleteProfilePage(
    onBackClick: () -> Unit,
    onCompleteClick: (String, String, String, String, String, String, String) -> Unit,
    onProfilePicSelected: (android.net.Uri) -> Unit,
    onProfilePicRemoved: () -> Unit,
    initialAvatar: String?
) {
    var name by remember { mutableStateOf("") }
    var age by remember { mutableStateOf("") }
    var gender by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var institution by remember { mutableStateOf("") }
    var specialization by remember { mutableStateOf("") }
    var experience by remember { mutableStateOf("") }

    var genderExpanded by remember { mutableStateOf(false) }
    val genderOptions = listOf("Male", "Female", "Other")
    var showImageSheet by remember { mutableStateOf(false) }
    val sheetState = rememberModalBottomSheetState()

    var profilePicUri by remember { mutableStateOf<android.net.Uri?>(null) }

    val galleryLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri: android.net.Uri? ->
        if (uri != null) {
            onProfilePicSelected(uri)
        }
    }

    val scope = rememberCoroutineScope()
    var errorMsg by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }

    val isFormValid = name.isNotBlank() && age.isNotBlank() && gender.isNotBlank() && phone.length == 10

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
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
                .padding(24.dp)
        ) {
            Spacer(modifier = Modifier.height(24.dp))
            Text(text = "Complete Your Profile", fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary)
            Text(text = "Please fill in your details to continue", fontSize = 15.sp, color = AppTheme.colors.textSecondary)

            if (errorMsg.isNotBlank()) {
                Spacer(modifier = Modifier.height(16.dp))
                Surface(
                    color = AppTheme.colors.danger.copy(alpha = 0.1f),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = errorMsg,
                        color = AppTheme.colors.danger,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(12.dp),
                        textAlign = TextAlign.Center
                    )
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // PROFILE IMAGE PICKER (Matching Web App UI)
            Box(
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
                    .padding(bottom = 16.dp),
                contentAlignment = Alignment.BottomEnd
            ) {
                Surface(
                    modifier = Modifier.size(100.dp),
                    shape = CircleShape,
                    color = Color(0xFFE2E8F0),
                    border = BorderStroke(2.dp, Color.White),
                    shadowElevation = 4.dp
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        if (!initialAvatar.isNullOrEmpty()) {
                            coil.compose.AsyncImage(
                                model = if (initialAvatar.startsWith("http")) initialAvatar else "http://localhost:5000$initialAvatar",
                                contentDescription = "Profile Picture",
                                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            Icon(Icons.Default.Person, null, modifier = Modifier.size(50.dp), tint = AppTheme.colors.textSecondary)
                        }
                    }
                }
                Surface(
                    modifier = Modifier
                        .size(32.dp)
                        .clickable { showImageSheet = true },
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.25f)),
                    shadowElevation = 2.dp
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.Edit, null, tint = AppTheme.colors.textSecondary, modifier = Modifier.size(16.dp))
                    }
                }
            }

            Spacer(modifier = Modifier.height(24.dp))

            ProfileLabel("Full Name *")
            ProfileTextField(value = name, onValueChange = { name = it }, placeholder = "Name")

            Spacer(modifier = Modifier.height(16.dp))

            Row(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.weight(1f)) {
                    ProfileLabel("Age *")
                    ProfileTextField(value = age, onValueChange = { if (it.length <= 3) age = it }, placeholder = "32", keyboardType = KeyboardType.Number)
                }
                Spacer(modifier = Modifier.width(16.dp))
                Column(modifier = Modifier.weight(1f)) {
                    ProfileLabel("Gender *")
                    Box {
                        OutlinedTextField(
                            value = gender, onValueChange = {}, readOnly = true,
                            placeholder = { Text("Select", fontSize = 14.sp, color = AppTheme.colors.textSecondary) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(16.dp),
                            trailingIcon = { Icon(Icons.Default.KeyboardArrowDown, null, Modifier.clickable { genderExpanded = true }) },
                            colors = OutlinedTextFieldDefaults.colors(
                                unfocusedContainerColor = AppTheme.colors.glassBg, 
                                focusedContainerColor = MaterialTheme.colorScheme.surface, 
                                unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f), 
                                focusedBorderColor = MaterialTheme.colorScheme.primary,
                                unfocusedTextColor = AppTheme.colors.textPrimary,
                                focusedTextColor = AppTheme.colors.textPrimary
                            )
                        )
                        DropdownMenu(expanded = genderExpanded, onDismissRequest = { genderExpanded = false }) {
                            genderOptions.forEach { option ->
                                DropdownMenuItem(text = { Text(option) }, onClick = { gender = option; genderExpanded = false })
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            ProfileLabel("Phone Number *")
            ProfileTextField(value = phone, onValueChange = { if (it.length <= 10) phone = it }, placeholder = "10-digit number", keyboardType = KeyboardType.Phone)

            Spacer(modifier = Modifier.height(16.dp))

            ProfileLabel("Institution / Hospital")
            ProfileTextField(value = institution, onValueChange = { institution = it }, placeholder = "Enter details")

            Spacer(modifier = Modifier.height(16.dp))

            ProfileLabel("Specialization")
            ProfileTextField(value = specialization, onValueChange = { specialization = it }, placeholder = "e.g. Endodontist")

            Spacer(modifier = Modifier.height(16.dp))

            ProfileLabel("Experience (Years)")
            ProfileTextField(value = experience, onValueChange = { experience = it }, placeholder = "5", keyboardType = KeyboardType.Number)

            Spacer(modifier = Modifier.height(48.dp))

            Button(
                onClick = {
                    loading = true
                    errorMsg = ""
                    scope.launch {
                        try {
                            NetworkService.updateProfile(
                                UserProfile(
                                    email = "",
                                    name = name,
                                    age = age,
                                    gender = gender,
                                    phone = phone,
                                    hospital = institution,
                                    specialization = specialization,
                                    experience = experience,
                                    avatar = initialAvatar
                                )
                            )
                            onCompleteClick(name, age, gender, phone, institution, specialization, experience)
                        } catch (e: Exception) {
                            errorMsg = e.message ?: "Failed to update profile"
                        } finally {
                            loading = false
                        }
                    }
                },
                enabled = isFormValid && !loading,
                modifier = Modifier.fillMaxWidth().height(56.dp),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary, disabledContainerColor = AppTheme.colors.textSecondary.copy(alpha=0.5f)),
                shape = RoundedCornerShape(16.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
            ) {
                if (loading) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(24.dp))
                } else {
                    Text("Complete Profile", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
                }
            }
            Spacer(modifier = Modifier.height(20.dp))
        }

        if (showImageSheet) {
            ModalBottomSheet(onDismissRequest = { showImageSheet = false }, sheetState = sheetState) {
                Column(modifier = Modifier.fillMaxWidth().padding(bottom = 40.dp, start = 24.dp, end = 24.dp, top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Select Profile Picture", fontWeight = FontWeight.Bold, fontSize = 20.sp, color = MaterialTheme.colorScheme.secondary)
                    Spacer(modifier = Modifier.height(24.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                        UploadOptionItem(icon = Icons.Outlined.PhotoLibrary, label = "Gallery", onClick = { showImageSheet = false; galleryLauncher.launch("image/*") })
                        if (!initialAvatar.isNullOrEmpty()) {
                            UploadOptionItem(icon = Icons.Default.Close, label = "Remove", onClick = { showImageSheet = false; onProfilePicRemoved() })
                        }
                    }
                }
            }
        }
    }
}