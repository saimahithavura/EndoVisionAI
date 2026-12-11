package com.example.endovisionai

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UploadPage(
    onHomeClick: () -> Unit,
    onProfileClick: () -> Unit,
    onHistoryClick: () -> Unit,
    onAnalyticsClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onAnalyzeSuccess: (AnalysisRecord) -> Unit
) {
    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )
    val textColor = AppTheme.colors.textPrimary
    val labelColor = AppTheme.colors.textSecondary
    val headingColor = MaterialTheme.colorScheme.secondary

    val context = LocalContext.current
    var patientNameInput by remember { mutableStateOf("") }
    var patientIdInput by remember { mutableStateOf("") }
    var ageInput by remember { mutableStateOf("") }
    var genderInput by remember { mutableStateOf("") }
    var previousTreatmentsInput by remember { mutableStateOf("") }
    var expandedGenderMenu by remember { mutableStateOf(false) }
    var selectedImageUri by remember { mutableStateOf<android.net.Uri?>(null) }
    var pendingCameraUri by remember { mutableStateOf<android.net.Uri?>(null) }
    var isUploading by remember { mutableStateOf(false) }
    var uploadError by remember { mutableStateOf<String?>(null) }
    val coroutineScope = rememberCoroutineScope()

    val galleryLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.GetContent()
    ) { uri: android.net.Uri? ->
        if (uri != null) {
            selectedImageUri = uri
        }
    }

    val cameraLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.TakePicture()
    ) { success: Boolean ->
        if (success && pendingCameraUri != null) {
            selectedImageUri = pendingCameraUri
        }
    }

    Scaffold(
        bottomBar = {
            SharedBottomNavigation(
                currentRoute = "upload",
                onHomeClick = onHomeClick,
                onUploadClick = { },
                onHistoryClick = onHistoryClick,
                onAnalyticsClick = onAnalyticsClick,
                onSettingsClick = onSettingsClick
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
                .padding(horizontal = 16.dp, vertical = 16.dp)
        ) {
            // Header
            Text(
                text = t("Upload X-ray"),
                fontSize = 24.sp,
                fontWeight = FontWeight.ExtraBold,
                color = headingColor
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = t("Upload a dental radiograph for AI-powered risk assessment"),
                fontSize = 13.sp,
                color = labelColor,
                lineHeight = 18.sp
            )

            Spacer(modifier = Modifier.height(16.dp))

            // Patient Details Section
            Text(
                text = t("Patient Details"),
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = headingColor,
                modifier = Modifier.padding(bottom = 10.dp)
            )

            // Patient Name Input
            Text(
                text = t("Patient Name"),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = textColor,
                modifier = Modifier.padding(bottom = 8.dp)
            )
            OutlinedTextField(
                value = patientNameInput,
                onValueChange = { patientNameInput = it },
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = textColor, fontSize = 16.sp),
                placeholder = { Text(t("Enter patient name"), fontSize = 15.sp) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = textColor, unfocusedTextColor = textColor, disabledTextColor = textColor,
                    focusedPlaceholderColor = labelColor, unfocusedPlaceholderColor = labelColor, disabledPlaceholderColor = labelColor,
                    focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.3f),
                    focusedContainerColor = AppTheme.colors.glassBg, unfocusedContainerColor = AppTheme.colors.glassBg
                ),
                modifier = Modifier.fillMaxWidth().height(60.dp)
            )
            Spacer(modifier = Modifier.height(16.dp))

            // Patient ID Input
            Text(
                text = t("Patient ID"),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = textColor,
                modifier = Modifier.padding(bottom = 8.dp)
            )
            OutlinedTextField(
                value = patientIdInput,
                onValueChange = { patientIdInput = it },
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(color = textColor, fontSize = 16.sp),
                placeholder = { Text(t("Enter patient ID"), fontSize = 15.sp) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = textColor, unfocusedTextColor = textColor, disabledTextColor = textColor,
                    focusedPlaceholderColor = labelColor, unfocusedPlaceholderColor = labelColor, disabledPlaceholderColor = labelColor,
                    focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.3f),
                    focusedContainerColor = AppTheme.colors.glassBg, unfocusedContainerColor = AppTheme.colors.glassBg
                ),
                modifier = Modifier.fillMaxWidth().height(60.dp)
            )
            Spacer(modifier = Modifier.height(16.dp))

            // Age Input
            Text(
                text = t("Age"),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = textColor,
                modifier = Modifier.padding(bottom = 8.dp)
            )
            OutlinedTextField(
                value = ageInput,
                onValueChange = { if (it.isEmpty() || it.all { char -> char.isDigit() }) ageInput = it },
                singleLine = true,
                keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number),
                textStyle = androidx.compose.ui.text.TextStyle(color = textColor, fontSize = 16.sp),
                placeholder = { Text(t("Enter age"), fontSize = 15.sp) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = textColor, unfocusedTextColor = textColor, disabledTextColor = textColor,
                    focusedPlaceholderColor = labelColor, unfocusedPlaceholderColor = labelColor, disabledPlaceholderColor = labelColor,
                    focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.3f),
                    focusedContainerColor = AppTheme.colors.glassBg, unfocusedContainerColor = AppTheme.colors.glassBg
                ),
                modifier = Modifier.fillMaxWidth().height(60.dp)
            )
            Spacer(modifier = Modifier.height(16.dp))

            // Gender Input
            Text(
                text = t("Gender"),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = textColor,
                modifier = Modifier.padding(bottom = 8.dp)
            )
            ExposedDropdownMenuBox(
                expanded = expandedGenderMenu,
                onExpandedChange = { expandedGenderMenu = it },
            ) {
                OutlinedTextField(
                    value = genderInput,
                    onValueChange = {},
                    readOnly = true,
                    placeholder = { Text(t("Select Gender"), fontSize = 15.sp) },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expandedGenderMenu) },
                    shape = RoundedCornerShape(16.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = textColor, unfocusedTextColor = textColor, disabledTextColor = textColor,
                        focusedPlaceholderColor = labelColor, unfocusedPlaceholderColor = labelColor, disabledPlaceholderColor = labelColor,
                        focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.3f),
                        focusedContainerColor = AppTheme.colors.glassBg, unfocusedContainerColor = AppTheme.colors.glassBg
                    ),
                    modifier = Modifier.fillMaxWidth().height(60.dp).menuAnchor()
                )
                ExposedDropdownMenu(
                    expanded = expandedGenderMenu,
                    onDismissRequest = { expandedGenderMenu = false },
                    modifier = Modifier.background(AppTheme.colors.glassBg)
                ) {
                    listOf("Male", "Female", "Other").forEach { selectionOption ->
                        DropdownMenuItem(
                            text = { Text(selectionOption, color = textColor) },
                            onClick = {
                                genderInput = selectionOption
                                expandedGenderMenu = false
                            }
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.height(16.dp))

            // Previous Treatments Input
            Text(
                text = t("Previous Treatments"),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = textColor,
                modifier = Modifier.padding(bottom = 8.dp)
            )
            OutlinedTextField(
                value = previousTreatmentsInput,
                onValueChange = { previousTreatmentsInput = it },
                singleLine = false,
                minLines = 3,
                textStyle = androidx.compose.ui.text.TextStyle(color = textColor, fontSize = 16.sp),
                placeholder = { Text(t("Enter previous treatments, if any"), fontSize = 15.sp) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = textColor, unfocusedTextColor = textColor, disabledTextColor = textColor,
                    focusedPlaceholderColor = labelColor, unfocusedPlaceholderColor = labelColor, disabledPlaceholderColor = labelColor,
                    focusedBorderColor = MaterialTheme.colorScheme.primary, unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha = 0.3f),
                    focusedContainerColor = AppTheme.colors.glassBg, unfocusedContainerColor = AppTheme.colors.glassBg
                ),
                modifier = Modifier.fillMaxWidth()
            )
            
            Spacer(modifier = Modifier.height(32.dp))

            // Upload Area Card
            Card(
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = AppTheme.colors.glassBg),
                modifier = if (selectedImageUri != null) {
                    Modifier
                        .fillMaxWidth()
                        .height(240.dp)
                } else {
                    Modifier
                        .fillMaxWidth()
                        .wrapContentHeight()
                        .defaultMinSize(minHeight = 230.dp)
                },
                border = BorderStroke(1.dp, AppTheme.colors.textSecondary.copy(alpha = 0.2f)),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.dp)
            ) {
                if (selectedImageUri == null) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 20.dp, vertical = 20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Box(
                            modifier = Modifier
                                .size(64.dp)
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.1f), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.CloudUpload,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(32.dp)
                            )
                        }
                        Spacer(modifier = Modifier.height(14.dp))
                        Text(
                            text = t("Upload Dental X-ray"),
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = textColor
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = t("JPG, PNG or JPEG"),
                            fontSize = 13.sp,
                            color = labelColor
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally)
                        ) {
                            Button(
                                onClick = { galleryLauncher.launch("image/*") },
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 46.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.primary,
                                    contentColor = MaterialTheme.colorScheme.onPrimary
                                ),
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.Folder,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onPrimary,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = t("Files"),
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = MaterialTheme.colorScheme.onPrimary,
                                    maxLines = 1
                                )
                            }
                            OutlinedButton(
                                onClick = {
                                    try {
                                        val photoFile = java.io.File(context.cacheDir, "xray_capture_${System.currentTimeMillis()}.jpg")
                                        val uri = androidx.core.content.FileProvider.getUriForFile(
                                            context,
                                            "${context.packageName}.provider",
                                            photoFile
                                        )
                                        pendingCameraUri = uri
                                        cameraLauncher.launch(uri)
                                    } catch (e: Exception) {
                                        uploadError = e.message ?: "Camera unavailable"
                                    }
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 46.dp),
                                colors = ButtonDefaults.outlinedButtonColors(
                                    contentColor = MaterialTheme.colorScheme.primary
                                ),
                                border = BorderStroke(1.2.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.65f)),
                                shape = RoundedCornerShape(12.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Outlined.PhotoCamera,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = t("Camera"),
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = MaterialTheme.colorScheme.primary,
                                    maxLines = 1
                                )
                            }
                        }
                    }
                } else {
                    Box(modifier = Modifier.fillMaxSize()) {
                        coil.compose.AsyncImage(
                            model = selectedImageUri,
                            contentDescription = t("Selected X-ray"),
                            modifier = Modifier.fillMaxSize(),
                            contentScale = ContentScale.Crop
                        )
                        // Dark overlay gradient for action button visibility
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(80.dp)
                                .align(Alignment.TopCenter)
                                .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.6f), Color.Transparent)))
                        )
                        
                        Button(
                            onClick = { selectedImageUri = null },
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(16.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = AppTheme.colors.danger.copy(alpha = 0.9f)),
                            shape = RoundedCornerShape(50),
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)
                        ) {
                            Icon(Icons.Default.Close, contentDescription = null, modifier = Modifier.size(16.dp), tint = Color.White)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(t("Remove Image"), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color.White)
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(18.dp))

            fun submitUpload() {
                isUploading = true
                uploadError = null
                coroutineScope.launch {
                    try {
                        val patientId = if (patientIdInput.isNotBlank()) patientIdInput else (1000..9999).random().toString()
                        val record = NetworkService.uploadXray(
                            context = context,
                            patientName = patientNameInput,
                            patientId = patientId,
                            age = ageInput,
                            gender = genderInput,
                            previousTreatments = previousTreatmentsInput,
                            toothInfo = "Auto-identified from X-ray",
                            imageUri = selectedImageUri
                        )
                        isUploading = false
                        onAnalyzeSuccess(record)
                    } catch (e: Exception) {
                        isUploading = false
                        uploadError = e.message ?: "Failed to upload after automatic retry"
                    }
                }
            }

            // Error Notification with Retry Analysis Button
            if (uploadError != null) {
                Surface(
                    color = Color(0xFFFEE2E2),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, Color(0xFFFECACA)),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Warning, null, tint = Color(0xFFB91C1C), modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(t("Analysis Failed"), color = Color(0xFFB91C1C), fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                        Text(
                            text = uploadError!!,
                            color = Color(0xFF7F1D1D),
                            fontSize = 12.5.sp,
                            lineHeight = 17.sp
                        )
                        Button(
                            onClick = { submitUpload() },
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                        ) {
                            Icon(Icons.Default.Refresh, null, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(t("Retry Analysis"), fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Analyze Button
            val isFormValid = patientNameInput.isNotBlank() &&
                              patientIdInput.isNotBlank() &&
                              ageInput.isNotBlank() && ageInput.toIntOrNull() != null &&
                              genderInput.isNotBlank() &&
                              selectedImageUri != null

            Button(
                onClick = { submitUpload() },
                enabled = !isUploading && isFormValid,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    disabledContainerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.5f),
                    disabledContentColor = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.7f)
                ),
                shape = RoundedCornerShape(14.dp),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = if (selectedImageUri != null) 3.dp else 0.dp)
            ) {
                if (isUploading) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(20.dp), strokeWidth = 2.5.dp)
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(t("Running AI Inference..."), fontWeight = FontWeight.Bold, fontSize = 14.sp, color = MaterialTheme.colorScheme.onPrimary)
                } else {
                    Text(t("Analyze X-ray"), fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onPrimary)
                }
            }
            
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

