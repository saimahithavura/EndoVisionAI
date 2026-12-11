package com.example.endovisionai

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.endovisionai.ui.theme.*
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VerifyCodePage(
    email: String,
    onVerifySuccess: (String) -> Unit,
    onLoginClick: () -> Unit
) {
    var code by remember { mutableStateOf("") }
    var isLoading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf("") }
    val coroutineScope = rememberCoroutineScope()

    val backgroundGradient = Brush.linearGradient(
        colors = listOf(AppTheme.colors.gradientStart, AppTheme.colors.gradientMid1, AppTheme.colors.gradientMid2, AppTheme.colors.gradientEnd)
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(backgroundGradient)
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Spacer(modifier = Modifier.height(100.dp))

        // --- TOP ICON ---
        Text("🔐", fontSize = 64.sp)

        Spacer(modifier = Modifier.height(40.dp))

        // --- TITLE ---
        Text(
            text = "Verify Code",
            fontSize = 28.sp,
            fontWeight = FontWeight.ExtraBold,
            color = MaterialTheme.colorScheme.secondary
        )

        Spacer(modifier = Modifier.height(16.dp))

        // --- SUBTITLE ---
        Text(
            text = "Enter the 6-digit code sent to\n$email",
            fontSize = 15.sp,
            color = AppTheme.colors.textSecondary,
            textAlign = TextAlign.Center,
            lineHeight = 22.sp
        )

        Spacer(modifier = Modifier.height(24.dp))

        if (errorMsg.isNotEmpty()) {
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
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(12.dp)
                )
            }
            Spacer(modifier = Modifier.height(16.dp))
        } else {
            Spacer(modifier = Modifier.height(32.dp))
        }

        // --- CODE FIELD ---
        OutlinedTextField(
            value = code,
            onValueChange = { if (it.length <= 6) code = it },
            placeholder = { Text("123456", color = AppTheme.colors.textSecondary, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth()) },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                unfocusedBorderColor = AppTheme.colors.textSecondary.copy(alpha=0.2f),
                unfocusedContainerColor = AppTheme.colors.glassBg,
                focusedContainerColor = MaterialTheme.colorScheme.surface,
                focusedTextColor = AppTheme.colors.textPrimary,
                unfocusedTextColor = AppTheme.colors.textPrimary
            ),
            singleLine = true,
            textStyle = androidx.compose.ui.text.TextStyle(textAlign = TextAlign.Center, letterSpacing = 4.sp, fontSize = 20.sp, fontWeight = FontWeight.Bold)
        )

        Spacer(modifier = Modifier.height(56.dp))

        // --- VERIFY BUTTON ---
        Button(
            onClick = {
                if (code.isBlank() || code.length < 6) {
                    errorMsg = "Verification code is required"
                    return@Button
                }
                errorMsg = ""
                isLoading = true
                coroutineScope.launch {
                    try {
                        NetworkService.verifyCode(email, code)
                        isLoading = false
                        onVerifySuccess(code)
                    } catch (e: Exception) {
                        isLoading = false
                        errorMsg = e.message ?: "Invalid or expired verification code"
                    }
                }
            },
            enabled = !isLoading,
            modifier = Modifier
                .fillMaxWidth(0.9f)
                .height(56.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary
            ),
            shape = RoundedCornerShape(16.dp),
            elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp)
        ) {
            Text(
                text = if (isLoading) "Verifying..." else "Verify Code",
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimary
            )
        }

        Spacer(modifier = Modifier.height(40.dp))

        // --- RESEND LINK ---
        Row {
            Text(
                text = "Resend Code",
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                modifier = Modifier.clickable {
                    if (!isLoading) {
                        isLoading = true
                        coroutineScope.launch {
                            try {
                                NetworkService.forgotPassword(email)
                                isLoading = false
                                errorMsg = "Code resent successfully"
                            } catch (e: Exception) {
                                isLoading = false
                                errorMsg = e.message ?: "Failed to resend code"
                            }
                        }
                    }
                }
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        // --- LOGIN LINK ---
        Row {
            Text("Return to ", color = AppTheme.colors.textSecondary, fontSize = 14.sp)
            Text(
                text = "Login",
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                modifier = Modifier.clickable { onLoginClick() }
            )
        }
    }
}
