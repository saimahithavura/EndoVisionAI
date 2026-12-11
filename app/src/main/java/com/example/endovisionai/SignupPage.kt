package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun SignUpPage(
    onSignUpSuccess: (String, String) -> Unit,
    onLoginClick: () -> Unit
) {
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var confirmPasswordVisible by remember { mutableStateOf(false) }
    var isAgreed by remember { mutableStateOf(false) }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var errorMsg by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(backgroundGradient)
            .padding(24.dp)
            .verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(modifier = Modifier.height(80.dp))
        AppLogo(modifier = Modifier.size(64.dp), color = MaterialTheme.colorScheme.primary)

        Spacer(modifier = Modifier.height(16.dp))
        Text("Create Account", fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.secondary)
        Text("Join us to detect dental diseases", fontSize = 15.sp, color = AppTheme.colors.textSecondary)
        Spacer(modifier = Modifier.height(24.dp))

        // Error message banner
        if (errorMsg.isNotBlank()) {
            Surface(
                color = AppTheme.colors.danger.copy(alpha = 0.1f),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)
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

        val textFieldColors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
            unfocusedContainerColor = AppTheme.colors.glassBg,
            focusedContainerColor = MaterialTheme.colorScheme.surface,
            focusedTextColor = AppTheme.colors.textPrimary,
            unfocusedTextColor = AppTheme.colors.textPrimary
        )

        OutlinedTextField(
            value = fullName, 
            onValueChange = { fullName = it }, 
            label = { Text("Name") },
            placeholder = { Text("Enter your name", color = AppTheme.colors.textSecondary) },
            leadingIcon = { Icon(Icons.Default.Person, null, tint = MaterialTheme.colorScheme.primary) }, 
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp), 
            colors = textFieldColors, 
            singleLine = true
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = email, 
            onValueChange = { email = it }, 
            placeholder = { Text("Enter your email", color = AppTheme.colors.textSecondary) },
            leadingIcon = { Icon(Icons.Default.Email, null, tint = MaterialTheme.colorScheme.primary) }, 
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp), 
            colors = textFieldColors, 
            singleLine = true
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = password, 
            onValueChange = { password = it }, 
            placeholder = { Text("Create password", color = AppTheme.colors.textSecondary) },
            leadingIcon = { Icon(Icons.Default.Lock, null, tint = MaterialTheme.colorScheme.primary) },
            trailingIcon = {
                val image = if (passwordVisible) Icons.Default.Visibility else Icons.Default.VisibilityOff
                IconButton(onClick = { passwordVisible = !passwordVisible }) {
                    Icon(image, "Toggle Password Visibility", tint = AppTheme.colors.textSecondary)
                }
            },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp), 
            visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(), 
            colors = textFieldColors, 
            singleLine = true
        )

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedTextField(
            value = confirmPassword, 
            onValueChange = { confirmPassword = it }, 
            label = { Text("Confirm password") },
            placeholder = { Text("Confirm your password", color = AppTheme.colors.textSecondary) },
            leadingIcon = { Icon(Icons.Default.Lock, null, tint = MaterialTheme.colorScheme.primary) }, 
            trailingIcon = {
                val image = if (confirmPasswordVisible) Icons.Default.Visibility else Icons.Default.VisibilityOff
                IconButton(onClick = { confirmPasswordVisible = !confirmPasswordVisible }) {
                    Icon(image, "Toggle Confirm Password Visibility", tint = AppTheme.colors.textSecondary)
                }
            },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp), 
            visualTransformation = if (confirmPasswordVisible) VisualTransformation.None else PasswordVisualTransformation(), 
            colors = textFieldColors, 
            singleLine = true
        )

        Spacer(modifier = Modifier.height(16.dp))

        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = isAgreed, onCheckedChange = { isAgreed = it }, colors = CheckboxDefaults.colors(checkedColor = MaterialTheme.colorScheme.primary))
            Text(text = buildAnnotatedString {
                append("I agree to the ")
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)) { append("Terms of Service") }
                append(" and ")
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)) { append("Privacy Policy.") }
            }, fontSize = 13.sp, color = AppTheme.colors.textSecondary)
        }

        Spacer(modifier = Modifier.height(24.dp))

        Button(
            onClick = {
                if (fullName.isBlank() || email.isBlank() || password.isBlank() || confirmPassword.isBlank()) {
                    errorMsg = "All fields are required"
                    return@Button
                }
                if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
                    errorMsg = "Invalid email address format"
                    return@Button
                }
                if (password.length < 8) {
                    errorMsg = "Password must be at least 8 characters long"
                    return@Button
                }
                if (password != confirmPassword) {
                    errorMsg = "Passwords do not match"
                    return@Button
                }
                loading = true
                errorMsg = ""
                scope.launch {
                    try {
                        val response = NetworkService.register(email, password, fullName)
                        val token = response.getString("token")
                        val resEmail = response.getString("email")
                        
                        try {
                            NetworkService.setToken(context, token)
                            NetworkService.setCurrentEmail(context, resEmail)
                            val activeTheme = NetworkService.getPersistedTheme(context)
                            val defaultSettings = UserSettings(
                                notificationsEnabled = true,
                                theme = activeTheme,
                                language = "English",
                                toothSystem = "FDI",
                                aiThreshold = 75
                            )
                            NetworkService.updateSettings(defaultSettings)
                            NetworkService.cacheSettings(context, resEmail, defaultSettings)
                        } catch (pe: Exception) {
                            pe.printStackTrace()
                        }
                        
                        onSignUpSuccess(token, resEmail)
                    } catch (e: Exception) {
                        errorMsg = e.message ?: "Sign up failed"
                    } finally {
                        loading = false
                    }
                }
            },
            enabled = isAgreed && !loading,
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary, disabledContainerColor = AppTheme.colors.textSecondary.copy(alpha=0.5f)),
            shape = RoundedCornerShape(16.dp),
            elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
        ) {
            if (loading) {
                CircularProgressIndicator(color = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(24.dp))
            } else {
                Text("Sign up", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimary)
            }
        }

        Spacer(modifier = Modifier.height(24.dp))
        Row {
            Text("Already have an account? ", color = AppTheme.colors.textSecondary)
            Text("Login", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold, modifier = Modifier.clickable { onLoginClick() })
        }
    }
}
@Preview(showBackground = true, showSystemUi = true)
@Composable
fun SignUpPreview() {
    SignUpPage(
        onSignUpSuccess = { _, _ -> },
        onLoginClick = {}
    )
}