package com.example.endovisionai.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

private val DarkColorScheme = darkColorScheme(
    primary = PrimaryDark,
    secondary = SecondaryDark,
    tertiary = AccentDark,
    background = GradientDarkStart,
    surface = Color(0xFF1E293B),
    onPrimary = Color.White,
    onSecondary = Color(0xFF0F172A),
    onTertiary = Color(0xFF0F172A),
    onBackground = TextPrimaryDark,
    onSurface = TextPrimaryDark
)

private val LightColorScheme = lightColorScheme(
    primary = PrimaryLight,
    secondary = SecondaryLight,
    tertiary = AccentLight,
    background = GradientLightStart,
    surface = Color.White,
    onPrimary = Color.White,
    onSecondary = Color.White,
    onTertiary = Color.White,
    onBackground = TextPrimaryLight,
    onSurface = TextPrimaryLight
)

data class CustomColors(
    val gradientStart: Color,
    val gradientMid1: Color,
    val gradientMid2: Color,
    val gradientEnd: Color,
    val glassBg: Color,
    val glassBgHover: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val success: Color = SuccessColor,
    val danger: Color = DangerColor,
    val warning: Color = WarningColor
)

val LocalAppColors = androidx.compose.runtime.staticCompositionLocalOf<CustomColors> {
    error("No CustomColors provided")
}

object AppTheme {
    val colors: CustomColors
        @Composable
        get() = LocalAppColors.current
}

@Composable
fun EndoVisionAITheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window
            if (window != null) {
                val insetsController = WindowCompat.getInsetsController(window, view)
                insetsController.isAppearanceLightStatusBars = !darkTheme
                insetsController.isAppearanceLightNavigationBars = !darkTheme
            }
        }
    }

    val customColors = if (darkTheme) {
        CustomColors(
            gradientStart = GradientDarkStart,
            gradientMid1 = GradientDarkMid,
            gradientMid2 = GradientDarkMid,
            gradientEnd = GradientDarkEnd,
            glassBg = GlassBgDark,
            glassBgHover = GlassBgDarkHover,
            textPrimary = TextPrimaryDark,
            textSecondary = TextSecondaryDark
        )
    } else {
        CustomColors(
            gradientStart = GradientLightStart,
            gradientMid1 = GradientLightMid1,
            gradientMid2 = GradientLightMid2,
            gradientEnd = GradientLightEnd,
            glassBg = GlassBgLight,
            glassBgHover = GlassBgLightHover,
            textPrimary = TextPrimaryLight,
            textSecondary = TextSecondaryLight
        )
    }

    androidx.compose.runtime.CompositionLocalProvider(LocalAppColors provides customColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = Typography,
            content = content
        )
    }
}
