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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditProfilePage(
    initialName: String,
    initialAge: String,
    initialGender: String,
    initialPhone: String,
    userEmail: String, // Taken from signup, read-only
    initialHospital: String,
    initialSpecialization: String,
    initialExperience: String,
    initialAvatar: String?,
    onBackClick: () -> Unit,
    onSaveClick: (String, String, String, String, String, String, String) -> Unit,
    onProfilePicSelected: (android.net.Uri) -> Unit,
    onProfilePicRemoved: () -> Unit
) {
    var name by remember { mutableStateOf(initialName) }
    var age by remember { mutableStateOf(initialAge) }
    var gender by remember { mutableStateOf(initialGender) }
    var phone by remember { mutableStateOf(initialPhone) }
    var hospital by remember { mutableStateOf(initialHospital) }
    var specialization by remember { mutableStateOf(initialSpecialization) }
    var experience by remember { mutableStateOf(initialExperience) }

    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    var profilePicChanged by remember { mutableStateOf(false) }

    val hasChanges = name != initialName || age != initialAge || gender != initialGender ||
            phone != initialPhone || hospital != initialHospital ||
            specialization != initialSpecialization || experience != initialExperience || profilePicChanged

    var genderExpanded by remember { mutableStateOf(false) }
    val genderOptions = listOf("Male", "Female", "Other")

    var showImageSheet by remember { mutableStateOf(false) }
    val sheetState = rememberModalBottomSheetState()
    
    var profilePicUri by remember { mutableStateOf<android.net.Uri?>(null) }
    
    val galleryLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri: android.net.Uri? ->
        if (uri != null) {
            profilePicChanged = true
            onProfilePicSelected(uri)
        }
    }

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(t("Edit Profile"), fontWeight = FontWeight.Bold, fontSize = 20.sp, color = MaterialTheme.colorScheme.secondary)
                        Text(t("Update your profile information"), fontSize = 12.sp, color = AppTheme.colors.textSecondary)
                    }
                },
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
            // --- PROFILE PHOTO SECTION ---
            Box(
                modifier = Modifier.padding(bottom = 16.dp),
                contentAlignment = Alignment.BottomEnd
            ) {
                Surface(
                    modifier = Modifier.size(100.dp),
                    shape = CircleShape,
                    color = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                    border = BorderStroke(2.dp, MaterialTheme.colorScheme.surface),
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
                    border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha=0.2f)),
                    shadowElevation = 2.dp
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.Edit, null, tint = AppTheme.colors.textSecondary, modifier = Modifier.size(16.dp))
                    }
                }
            }
            TextButton(onClick = { showImageSheet = true }) {
                Text(t("Change Photo"), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
            }

            Spacer(modifier = Modifier.height(24.dp))

            // --- FORM CARD ---
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                Column(modifier = Modifier.padding(24.dp)) {

                    ProfileLabel(t("Full Name *"))
                    ProfileTextField(name, { name = it }, t("Name"))

                    Spacer(modifier = Modifier.height(16.dp))

                    Row(Modifier.fillMaxWidth()) {
                        Column(Modifier.weight(1f)) {
                            ProfileLabel(t("Age *"))
                            ProfileTextField(age, { if(it.length <= 3) age = it }, "32", KeyboardType.Number)
                        }
                        Spacer(Modifier.width(16.dp))
                        Column(Modifier.weight(1f)) {
                            ProfileLabel(t("Gender *"))
                            Box {
                                OutlinedTextField(
                                    value = t(gender), onValueChange = {}, readOnly = true,
                                    placeholder = { Text(t("Select"), color = AppTheme.colors.textSecondary) },
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(16.dp),
                                    trailingIcon = { Icon(Icons.Default.KeyboardArrowDown, null, Modifier.clickable { genderExpanded = true }) },
                                    colors = OutlinedTextFieldDefaults.colors(
                                        unfocusedContainerColor = MaterialTheme.colorScheme.surface, 
                                        focusedContainerColor = MaterialTheme.colorScheme.surface, 
                                        unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f), 
                                        focusedBorderColor = MaterialTheme.colorScheme.primary,
                                        unfocusedTextColor = AppTheme.colors.textPrimary,
                                        focusedTextColor = AppTheme.colors.textPrimary
                                    )
                                )
                                DropdownMenu(expanded = genderExpanded, onDismissRequest = { genderExpanded = false }) {
                                    genderOptions.forEach { option ->
                                        DropdownMenuItem(text = { Text(t(option)) }, onClick = { gender = option; genderExpanded = false })
                                    }
                                }
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    ProfileLabel(t("Phone Number *"))
                    ProfileTextField(phone, { if(it.length <= 10) phone = it }, "10-digit number", KeyboardType.Phone)

                    Spacer(modifier = Modifier.height(16.dp))

                    // --- EMAIL ID (READ ONLY) ---
                    ProfileLabel(t("Email ID (Permanent)"))
                    OutlinedTextField(
                        value = userEmail,
                        onValueChange = {},
                        readOnly = true, // User cannot change this
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        leadingIcon = { Icon(Icons.Default.Email, null, tint = AppTheme.colors.textSecondary) },
                        colors = OutlinedTextFieldDefaults.colors(
                            unfocusedContainerColor = AppTheme.colors.textSecondary.copy(alpha=0.05f),
                            focusedContainerColor = AppTheme.colors.textSecondary.copy(alpha=0.05f),
                            unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                            focusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                            unfocusedTextColor = AppTheme.colors.textSecondary,
                            focusedTextColor = AppTheme.colors.textSecondary
                        )
                    )

                    Spacer(modifier = Modifier.height(16.dp))

                    ProfileLabel(t("Institution / Hospital"))
                    ProfileTextField(hospital, { hospital = it }, t("Enter details"))

                    Spacer(modifier = Modifier.height(16.dp))

                    ProfileLabel(t("Specialization"))
                    ProfileTextField(specialization, { specialization = it }, "e.g. Endodontics")

                    Spacer(modifier = Modifier.height(16.dp))

                    ProfileLabel(t("Experience (Years)"))
                    ProfileTextField(experience, { experience = it }, "8", KeyboardType.Number)
                }
            }

            Spacer(modifier = Modifier.height(32.dp))

            // --- BUTTONS ---
            Button(
                onClick = {
                    if (name.isBlank() || age.isBlank() || gender.isBlank() || phone.length < 10) {
                        scope.launch { snackbarHostState.showSnackbar("Please fill all mandatory (*) fields correctly") }
                    } else {
                        onSaveClick(name, age, gender, phone, hospital, specialization, experience)
                    }
                },
                modifier = Modifier.fillMaxWidth().height(56.dp),
                enabled = true, // Always clickable so we can show validation error
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (hasChanges) MaterialTheme.colorScheme.primary else AppTheme.colors.textSecondary.copy(alpha=0.5f)
                ),
                shape = RoundedCornerShape(16.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = if (hasChanges) 4.dp else 0.dp)
            ) {
                Text(t("Save Changes"), fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
            }

            Spacer(modifier = Modifier.height(12.dp))

            OutlinedButton(
                onClick = onBackClick,
                modifier = Modifier.fillMaxWidth().height(56.dp),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary)
            ) {
                Text(t("Cancel"), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
            }

            Spacer(modifier = Modifier.height(40.dp))
        }

        // Image Sheet
        if (showImageSheet) {
            ModalBottomSheet(onDismissRequest = { showImageSheet = false }, sheetState = sheetState) {
                Column(modifier = Modifier.fillMaxWidth().padding(bottom = 40.dp, start = 24.dp, end = 24.dp, top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(t("Change Profile Picture"), fontWeight = FontWeight.Bold, fontSize = 20.sp, color = MaterialTheme.colorScheme.secondary)
                    Spacer(modifier = Modifier.height(24.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                        UploadOptionItem(icon = Icons.Outlined.PhotoLibrary, label = t("Gallery"), onClick = { showImageSheet = false; galleryLauncher.launch("image/*") })
                        if (!initialAvatar.isNullOrEmpty()) {
                            UploadOptionItem(icon = Icons.Default.Close, label = t("Remove"), onClick = { 
                                showImageSheet = false; 
                                profilePicChanged = true;
                                onProfilePicRemoved() 
                            })
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileLabel(text: String) {
    Text(text = text, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AppTheme.colors.textPrimary, modifier = Modifier.padding(bottom = 8.dp, start = 4.dp))
}

@Composable
fun ProfileTextField(value: String, onValueChange: (String) -> Unit, placeholder: String, keyboardType: KeyboardType = KeyboardType.Text) {
    OutlinedTextField(
        value = value, onValueChange = onValueChange,
        placeholder = { Text(placeholder, fontSize = 14.sp, color = AppTheme.colors.textSecondary) },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
        colors = OutlinedTextFieldDefaults.colors(
            unfocusedContainerColor = MaterialTheme.colorScheme.surface, 
            focusedContainerColor = MaterialTheme.colorScheme.surface, 
            unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f), 
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            unfocusedTextColor = AppTheme.colors.textPrimary,
            focusedTextColor = AppTheme.colors.textPrimary
        ),
        singleLine = true
    )
}

@Composable
fun UploadOptionItem(icon: ImageVector, label: String, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.clickable { onClick() }.padding(16.dp)) {
        Surface(modifier = Modifier.size(60.dp), shape = CircleShape, color = AppTheme.colors.glassBg, border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha=0.2f))) {
            Icon(icon, null, modifier = Modifier.padding(16.dp), tint = MaterialTheme.colorScheme.primary)
        }
        Spacer(modifier = Modifier.height(8.dp))
        Text(label, fontSize = 14.sp, color = AppTheme.colors.textPrimary, fontWeight = FontWeight.Medium)
    }
}

@Preview(showBackground = true, showSystemUi = true)
@Composable
fun EditProfilePreview() {
    EditProfilePage(
        "Dr. Julian Reed", "38", "Male", "1234567890", "julian@dental.com",
        "Metropolitan Dental", "Surgery", "12", null, {}, {_,_,_,_,_,_,_ ->}, {}, {}
    )
}