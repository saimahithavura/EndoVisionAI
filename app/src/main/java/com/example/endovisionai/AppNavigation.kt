package com.example.endovisionai

import androidx.compose.runtime.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.example.endovisionai.ui.theme.EndoVisionAITheme
import kotlinx.coroutines.launch

@Composable
fun AppNavigation() {
    val navController = rememberNavController()
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()

    // Initialize token & settings synchronously to prevent first-frame theme flash
    remember(context) {
        NetworkService.initialize(context)
    }

    // Central App State
    var token by remember { mutableStateOf<String?>(NetworkService.getToken()) }
    var userProfile by remember { mutableStateOf<UserProfile?>(null) }
    var historyList by remember { mutableStateOf<List<AnalysisRecord>>(emptyList()) }
    var notificationsList by remember { mutableStateOf<List<NotificationItem>>(emptyList()) }
    var settingsState by remember {
        mutableStateOf<UserSettings?>(
            NetworkService.getCachedSettings(context, NetworkService.getCurrentEmail(context))
        )
    }
    
    // Password Reset Flow State
    var resetEmail by remember { mutableStateOf("") }
    var resetCode by remember { mutableStateOf("") }
    
    // AI Analysis State
    var analysisResult by remember { mutableStateOf<AnalysisRecord?>(null) }
    var analysisImageUri by remember { mutableStateOf<android.net.Uri?>(null) }

    // Init state on start
    LaunchedEffect(Unit) {
        NetworkService.initialize(context)
        token = NetworkService.getToken()
        val cachedEmail = NetworkService.getCurrentEmail(context)
        settingsState = NetworkService.getCachedSettings(context, cachedEmail)
        if (token != null) {
            try {
                val prof = NetworkService.getProfile()
                userProfile = prof
                NetworkService.setCurrentEmail(context, prof.email)
                historyList = NetworkService.getHistory()
                notificationsList = NetworkService.getNotifications()
                val fetchedSettings = NetworkService.getSettings()
                // Preserve device/app theme preference so login/startup never unexpectedly switches themes
                val mergedSettings = fetchedSettings.copy(theme = NetworkService.getPersistedTheme(context))
                settingsState = mergedSettings
                NetworkService.cacheSettings(context, prof.email, mergedSettings)
            } catch (e: Exception) {
                NetworkService.clearToken(context)
                token = null
            }
        }
    }

    // Refresh helper
    val refreshData: suspend () -> Unit = {
        try {
            val prof = NetworkService.getProfile()
            userProfile = prof
            NetworkService.setCurrentEmail(context, prof.email)
            historyList = NetworkService.getHistory()
            notificationsList = NetworkService.getNotifications()
            val fetchedSettings = NetworkService.getSettings()
            val mergedSettings = fetchedSettings.copy(theme = NetworkService.getPersistedTheme(context))
            settingsState = mergedSettings
            NetworkService.cacheSettings(context, prof.email, mergedSettings)
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    val updateSettingsHandler: (UserSettings) -> Unit = { newSettings ->
        val normalizedTheme = NetworkService.normalizeTheme(newSettings.theme)
        val normalized = newSettings.copy(
            theme = normalizedTheme,
            language = NetworkService.normalizeLanguage(newSettings.language)
        )
        NetworkService.savePersistedTheme(context, normalizedTheme)
        settingsState = normalized
        val email = userProfile?.email ?: NetworkService.getCurrentEmail(context)
        NetworkService.cacheSettings(context, email, normalized)
        coroutineScope.launch {
            try {
                NetworkService.updateSettings(normalized)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    val systemDark = androidx.compose.foundation.isSystemInDarkTheme()
    val isDarkTheme = NetworkService.resolveIsDarkTheme(settingsState?.theme, systemDark)

    val langCode = when (NetworkService.normalizeLanguage(settingsState?.language)) {
        "Telugu" -> "te"
        "Hindi" -> "hi"
        "Spanish" -> "es"
        "Tamil" -> "ta"
        else -> "en"
    }

    CompositionLocalProvider(LocalLanguage provides langCode) {
        EndoVisionAITheme(darkTheme = isDarkTheme) {
        NavHost(
            navController = navController,
            startDestination = "splash" // Start with Splash Screen
        ) {
        // 1. Splash Screen
        composable("splash") {
            SplashScreen(onLoadingFinished = {
                if (NetworkService.getToken() != null) {
                    navController.navigate("home") {
                        popUpTo("splash") { inclusive = true }
                    }
                } else {
                    navController.navigate("welcome") {
                        popUpTo("splash") { inclusive = true }
                    }
                }
            })
        }

        // 2. Welcome Screen
        composable("welcome") {
            WelcomeScreen(onGetStartedClick = {
                navController.navigate("onboarding1")
            })
        }

        // 3. Onboarding Screen 1
        composable("onboarding1") {
            OnboardingScreen1(
                onNextClick = { navController.navigate("onboarding2") },
                onSkipClick = { 
                    navController.navigate("login") {
                        popUpTo("onboarding1") { inclusive = true }
                    }
                }
            )
        }

        // 4. Onboarding Screen 2
        composable("onboarding2") {
            OnboardingScreen2(
                onNextClick = { navController.navigate("onboarding3") },
                onSkipClick = { 
                    navController.navigate("login") {
                        popUpTo("onboarding1") { inclusive = true }
                    }
                }
            )
        }

        // 5. Onboarding Screen 3
        composable("onboarding3") {
            OnboardingScreen3(
                onLoginClick = { 
                    navController.navigate("login") {
                        popUpTo("onboarding1") { inclusive = true }
                    }
                }
            )
        }

        // 6. Login Page
        composable("login") {
            LoginPage(
                onLoginSuccess = { newToken, email ->
                    NetworkService.setToken(context, newToken)
                    NetworkService.setCurrentEmail(context, email)
                    token = newToken
                    settingsState = NetworkService.getCachedSettings(context, email)
                    coroutineScope.launch {
                        refreshData()
                        navController.navigate("home") {
                            popUpTo("login") { inclusive = true }
                        }
                    }
                },
                onForgotPasswordClick = {
                    navController.navigate("forgot_password")
                },
                onSignUpClick = {
                    navController.navigate("signup")
                }
            )
        }

        // 7. Signup Page
        composable("signup") {
            SignUpPage(
                onSignUpSuccess = { newToken, email ->
                    NetworkService.setToken(context, newToken)
                    NetworkService.setCurrentEmail(context, email)
                    token = newToken
                    settingsState = NetworkService.getCachedSettings(context, email)
                    coroutineScope.launch {
                        refreshData()
                        navController.navigate("complete_profile")
                    }
                },
                onLoginClick = {
                    navController.navigate("login")
                }
            )
        }

        // 8. Complete Profile Page
        composable("complete_profile") {
            CompleteProfilePage(
                onBackClick = { navController.popBackStack() },
                onCompleteClick = { _, _, _, _, _, _, _ ->
                    coroutineScope.launch {
                        refreshData()
                        navController.navigate("home") {
                            popUpTo("signup") { inclusive = true }
                        }
                    }
                },
                onProfilePicSelected = { uri -> 
                    coroutineScope.launch {
                        try {
                            NetworkService.uploadProfilePicture(context, uri)
                            refreshData()
                        } catch (e: Exception) { e.printStackTrace() }
                    }
                },
                onProfilePicRemoved = {
                    coroutineScope.launch {
                        try {
                            NetworkService.removeProfilePicture()
                            refreshData()
                        } catch (e: Exception) { e.printStackTrace() }
                    }
                },
                initialAvatar = userProfile?.avatar
            )
        }

        // 9. Home Screen
        composable("home") {
            HomeScreen(
                userName = userProfile?.name ?: "Doctor",
                historyList = historyList,
                unreadNotificationsCount = notificationsList.count { !it.read },
                onProfileClick = { navController.navigate("profile") },
                onSettingsClick = { navController.navigate("settings") },
                onHistoryClick = { navController.navigate("history") },
                onCameraLaunch = { navController.navigate("upload") },
                onUploadClick = { navController.navigate("upload") },
                onNotificationsClick = { navController.navigate("notifications_inbox") },
                onClinicalAnalyticsClick = { navController.navigate("clinical_analytics") },
                onAnalyzeSuccess = { record -> 
                    analysisResult = record
                    coroutineScope.launch { refreshData() }
                    navController.navigate("ai_analysis") 
                },
                onViewReport = { record ->
                    analysisResult = record
                    navController.navigate("full_report")
                }
            )
        }

        // Upload Page
        composable("upload") {
            UploadPage(
                onHomeClick = { 
                    navController.navigate("home") { popUpTo("home") { inclusive = true } } 
                },
                onProfileClick = { navController.navigate("profile") },
                onHistoryClick = { navController.navigate("history") },
                onAnalyticsClick = { navController.navigate("clinical_analytics") },
                onSettingsClick = { navController.navigate("settings") },
                onAnalyzeSuccess = { record -> 
                    analysisResult = record
                    coroutineScope.launch { refreshData() }
                    navController.navigate("ai_analysis") 
                }
            )
        }

        // 10. History Page
        composable("history") {
            HistoryPage(
                historyList = historyList,
                unreadNotificationsCount = notificationsList.count { !it.read },
                onClearHistory = {
                    coroutineScope.launch {
                        try {
                            NetworkService.clearHistory()
                            historyList = emptyList()
                        } catch (e: Exception) {
                            e.printStackTrace()
                        }
                    }
                },
                onHomeClick = {
                    navController.navigate("home") {
                        popUpTo("home") { inclusive = true }
                    }
                },
                onProfileClick = { navController.navigate("profile") },
                onNotificationsClick = { navController.navigate("notifications_inbox") },
                onSettingsClick = { navController.navigate("settings") },
                onAnalyticsClick = { navController.navigate("clinical_analytics") },
                onUploadClick = { navController.navigate("upload") },
                onCameraLaunch = { navController.navigate("upload") },
                onGalleryLaunch = { _ -> 
                    navController.navigate("upload") 
                },
                onViewReport = { record ->
                    analysisResult = record
                    navController.navigate("full_report")
                }
            )
        }

        // 11. Profile Page
        composable("profile") {
            MyProfilePage(
                name = userProfile?.name ?: "Dr. Julian Reed",
                age = userProfile?.age ?: "38",
                gender = userProfile?.gender ?: "Male",
                phone = userProfile?.phone ?: "+1 (555) 000-0000",
                email = userProfile?.email ?: "doctor@endovision.ai",
                hospital = userProfile?.hospital ?: "City Dental Hospital",
                specialization = userProfile?.specialization ?: "Rotary Endodontics",
                experience = userProfile?.experience ?: "12",
                avatar = userProfile?.avatar,
                onBackClick = { navController.popBackStack() },
                onEditProfileClick = {
                    navController.navigate("edit_profile")
                }
            )
        }

        // 12. Edit Profile Page
        composable("edit_profile") {
            EditProfilePage(
                initialName = userProfile?.name ?: "Dr. Julian Reed",
                initialAge = userProfile?.age ?: "38",
                initialGender = userProfile?.gender ?: "Male",
                initialPhone = userProfile?.phone ?: "+1 (555) 000-0000",
                userEmail = userProfile?.email ?: "doctor@endovision.ai",
                initialHospital = userProfile?.hospital ?: "City Dental Hospital",
                initialSpecialization = userProfile?.specialization ?: "Rotary Endodontics",
                initialExperience = userProfile?.experience ?: "12",
                initialAvatar = userProfile?.avatar,
                onBackClick = { navController.popBackStack() },
                onSaveClick = { name, age, gender, phone, hospital, specialization, experience ->
                    coroutineScope.launch {
                        try {
                            NetworkService.updateProfile(
                                UserProfile(
                                    email = userProfile?.email ?: "",
                                    name = name,
                                    age = age,
                                    gender = gender,
                                    phone = phone,
                                    hospital = hospital,
                                    specialization = specialization,
                                    experience = experience,
                                    avatar = userProfile?.avatar
                                )
                            )
                            refreshData()
                            navController.popBackStack()
                        } catch (e: Exception) {
                            e.printStackTrace()
                        }
                    }
                },
                onProfilePicSelected = { uri -> 
                    coroutineScope.launch {
                        try {
                            NetworkService.uploadProfilePicture(context, uri)
                            refreshData()
                        } catch (e: Exception) { e.printStackTrace() }
                    }
                },
                onProfilePicRemoved = {
                    coroutineScope.launch {
                        try {
                            NetworkService.removeProfilePicture()
                            refreshData()
                        } catch (e: Exception) { e.printStackTrace() }
                    }
                }
            )
        }

        // Settings Main Page
        composable("settings") {
            SettingsScreen(
                onHomeClick = { 
                    navController.navigate("home") { popUpTo("home") { inclusive = true } } 
                },
                onHistoryClick = { navController.navigate("history") },
                onUploadClick = { navController.navigate("upload") },
                onAnalyticsClick = { navController.navigate("clinical_analytics") },
                onNavigateToSubpage = { sub -> navController.navigate(sub) },
                onLogoutClick = {
                    NetworkService.clearToken(context)
                    token = null
                    userProfile = null
                    historyList = emptyList()
                    notificationsList = emptyList()
                    settingsState = NetworkService.getCachedSettings(context, null)
                    navController.navigate("welcome") {
                        popUpTo("home") { inclusive = true }
                    }
                }
            )
        }

        // Notifications Inbox
        composable("notifications_inbox") {
            NotificationsInboxScreen(
                notifications = notificationsList,
                historyList = historyList,
                onMarkRead = { id ->
                    notificationsList = notificationsList.map { if (it.id == id) it.copy(read = true) else it }
                    coroutineScope.launch {
                        try { NetworkService.markNotificationsRead(id) } catch (e: Exception) { e.printStackTrace() }
                    }
                },
                onMarkAllRead = {
                    notificationsList = notificationsList.map { it.copy(read = true) }
                    coroutineScope.launch {
                        try { NetworkService.markNotificationsRead(null) } catch (e: Exception) { e.printStackTrace() }
                    }
                },
                onViewReport = { record ->
                    analysisResult = record
                    navController.navigate("full_report")
                },
                onBackClick = { navController.popBackStack() }
            )
        }

        // Settings Sub-configurations Screens
        composable("notifications") {
            NotificationsSettingsScreen(
                email = userProfile?.email,
                settings = settingsState,
                onUpdateSettings = updateSettingsHandler,
                onBackClick = { navController.popBackStack() }
            )
        }
        composable("clinical_analytics") {
            ClinicalAnalyticsScreen(
                historyList = historyList,
                onViewReport = { record ->
                    analysisResult = record
                    navController.navigate("full_report")
                },
                onBackClick = { navController.popBackStack() },
                onHomeClick = { navController.navigate("home") { popUpTo("home") { inclusive = true } } },
                onUploadClick = { navController.navigate("upload") },
                onHistoryClick = { navController.navigate("history") },
                onSettingsClick = { navController.navigate("settings") }
            )
        }
        composable("search_history") { SearchHistoryScreen(onBackClick = { navController.popBackStack() }) }
        composable("reports") { ReportsSettingsScreen(onBackClick = { navController.popBackStack() }) }
        composable("preferences") {
            PreferencesSettingsScreen(
                settings = settingsState,
                onUpdateSettings = updateSettingsHandler,
                onBackClick = { navController.popBackStack() }
            )
        }
        composable("appearance") { 
            AppearanceSettingsScreen(
                settings = settingsState,
                onUpdateSettings = updateSettingsHandler,
                onBackClick = { navController.popBackStack() }
            ) 
        }
        composable("language") { 
            LanguageSettingsScreen(
                settings = settingsState,
                onUpdateSettings = updateSettingsHandler,
                onBackClick = { navController.popBackStack() }
            ) 
        }
        composable("help") { HelpSupportScreen(onBackClick = { navController.popBackStack() }) }
        composable("about") { AboutScreen(onBackClick = { navController.popBackStack() }) }

        // AI Analysis Workflows
        composable("ai_analysis") {
            AIAnalysisScreen(
                imageUri = analysisImageUri,
                record = analysisResult,
                userProfile = userProfile,
                onBackClick = { navController.popBackStack() },
                onViewFullReport = { rec ->
                    analysisResult = rec
                    navController.navigate("full_report")
                },
                onNavigateHome = {
                    coroutineScope.launch {
                        refreshData()
                        navController.navigate("home") {
                            popUpTo("home") { inclusive = true }
                        }
                    }
                }
            )
        }

        // Full Report Workflow
        composable("full_report") {
            FullReportScreen(
                record = analysisResult,
                userProfile = userProfile,
                onBackClick = { navController.popBackStack() }
            )
        }

        // Auth related extra pages
        composable("forgot_password") {
            ForgotPasswordPage(
                onSendCodeSuccess = { email -> 
                    resetEmail = email
                    navController.navigate("verify_code") 
                },
                onLoginClick = { navController.navigate("login") }
            )
        }

        composable("verify_code") {
            VerifyCodePage(
                email = resetEmail,
                onVerifySuccess = { code ->
                    resetCode = code
                    navController.navigate("create_new_password")
                },
                onLoginClick = { navController.navigate("login") }
            )
        }

        composable("create_new_password") {
            CreateNewPasswordPage(
                email = resetEmail,
                code = resetCode,
                onResetSuccess = {
                    navController.navigate("reset_success")
                },
                onLoginClick = { navController.navigate("login") }
            )
        }

        composable("reset_success") {
            ResetSuccessScreen(onTimeout = {
                navController.navigate("login") {
                    popUpTo("forgot_password") { inclusive = true }
                }
            })
        }
    }
    }
}
}

