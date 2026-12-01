package zone.syrian.android.core.designsystem

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import com.materialkolor.rememberDynamicColorScheme
import zone.syrian.android.core.data.UserPreferences
import zone.syrian.android.core.network.SiteTheme
import zone.syrian.android.core.network.SiteThemes

/** What the person chose in Settings. */
data class ThemeSettings(
    /** A website theme id, `system`, or [UserPreferences.DYNAMIC_THEME]. */
    val themeId: String = UserPreferences.SYSTEM_THEME,
    /** For themes that follow the device: `system`, `light` or `dark`. */
    val darkMode: String = "system",
)

/** Whether the app is drawing its dark colours (not the device's setting: a theme can force either). */
val LocalDarkTheme = staticCompositionLocalOf { false }

val supportsWallpaperColors: Boolean get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

/**
 * Material 3 coloured like the website: its themes (`/v1/bootstrap` →
 * `themes`) give each scheme its background and primary colour, and the rest
 * of the scheme is derived from that primary. The automatic theme follows
 * the device's dark setting with the site's default light and dark themes.
 * On Android 12+ the wallpaper's colours (Material You) are offered too. The
 * UI is Arabic, so it is laid out right to left whatever the device's language.
 */
@Composable
fun SyrianZoneTheme(
    settings: ThemeSettings,
    themes: SiteThemes?,
    content: @Composable () -> Unit,
) {
    val systemDark = isSystemInDarkTheme()
    val followDevice =
        when (settings.darkMode) {
            "light" -> false
            "dark" -> true
            else -> systemDark
        }
    val wallpaper = settings.themeId == UserPreferences.DYNAMIC_THEME && supportsWallpaperColors
    val siteTheme = if (wallpaper) null else themes?.resolve(settings.themeId, followDevice)
    val dark = siteTheme?.isDark ?: followDevice
    val colorScheme =
        when {
            wallpaper -> {
                val context = LocalContext.current
                if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
            }

            siteTheme != null -> {
                siteColorScheme(siteTheme)
            }

            dark -> {
                BrandDark
            }

            else -> {
                BrandLight
            }
        }
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl, LocalDarkTheme provides dark) {
        MaterialTheme(colorScheme = colorScheme, content = content)
    }
}

/** The theme to draw: the automatic one resolves to the site's default light or dark theme. */
fun SiteThemes.resolve(
    id: String,
    dark: Boolean,
): SiteTheme? {
    val chosen = items.firstOrNull { it.id == id && id != UserPreferences.SYSTEM_THEME }
    return chosen ?: items.firstOrNull { it.id == if (dark) defaults.dark else defaults.light }
}

@Composable
private fun siteColorScheme(theme: SiteTheme): ColorScheme {
    val primary = parseHex(theme.primary) ?: Color(0xFF3443A3)
    val background = parseHex(theme.bg)
    val derived = rememberDynamicColorScheme(seedColor = primary, isDark = theme.isDark, isAmoled = false)
    return remember(derived, theme) {
        derived.copy(
            primary = primary,
            onPrimary = if (primary.luminance() > 0.4f) Color.Black else Color.White,
            background = background ?: derived.background,
            surface = background ?: derived.surface,
        )
    }
}

/** `#3443a3` → a colour; null for anything else (the automatic theme's gradient). */
fun parseHex(value: String): Color? =
    value
        .removePrefix("#")
        .takeIf { it.length == 6 }
        ?.toLongOrNull(16)
        ?.let { Color(0xFF000000 or it) }

/** Before the site's themes are read (a few milliseconds at launch). */
private val BrandLight: ColorScheme =
    lightColorScheme(
        primary = Color(0xFF4351B2),
        onPrimary = Color(0xFFFFFFFF),
        primaryContainer = Color(0xFFDFE0FF),
        onPrimaryContainer = Color(0xFF000F5C),
        secondary = Color(0xFF5B5D72),
        onSecondary = Color(0xFFFFFFFF),
        secondaryContainer = Color(0xFFE0E1F9),
        onSecondaryContainer = Color(0xFF181A2C),
        tertiary = Color(0xFF7A5900),
        onTertiary = Color(0xFFFFFFFF),
        tertiaryContainer = Color(0xFFFFDEA0),
        onTertiaryContainer = Color(0xFF261900),
        background = Color(0xFFFBF8FF),
        onBackground = Color(0xFF1B1B21),
        surface = Color(0xFFFBF8FF),
        onSurface = Color(0xFF1B1B21),
        surfaceVariant = Color(0xFFE3E1EC),
        onSurfaceVariant = Color(0xFF46464F),
        outline = Color(0xFF777680),
        outlineVariant = Color(0xFFC7C5D0),
        surfaceContainerLowest = Color(0xFFFFFFFF),
        surfaceContainerLow = Color(0xFFF5F2FA),
        surfaceContainer = Color(0xFFEFEDF4),
        surfaceContainerHigh = Color(0xFFEAE7EF),
        surfaceContainerHighest = Color(0xFFE4E1E9),
    )

private val BrandDark: ColorScheme =
    darkColorScheme(
        primary = Color(0xFFBCC2FF),
        onPrimary = Color(0xFF0E1F86),
        primaryContainer = Color(0xFF2B3A9B),
        onPrimaryContainer = Color(0xFFDFE0FF),
        secondary = Color(0xFFC4C5DD),
        onSecondary = Color(0xFF2D2F42),
        secondaryContainer = Color(0xFF434659),
        onSecondaryContainer = Color(0xFFE0E1F9),
        tertiary = Color(0xFFF2BF48),
        onTertiary = Color(0xFF402D00),
        tertiaryContainer = Color(0xFF5C4300),
        onTertiaryContainer = Color(0xFFFFDEA0),
        background = Color(0xFF12131A),
        onBackground = Color(0xFFE4E1E9),
        surface = Color(0xFF12131A),
        onSurface = Color(0xFFE4E1E9),
        surfaceVariant = Color(0xFF46464F),
        onSurfaceVariant = Color(0xFFC7C5D0),
        outline = Color(0xFF91909A),
        outlineVariant = Color(0xFF46464F),
        surfaceContainerLowest = Color(0xFF0D0E15),
        surfaceContainerLow = Color(0xFF1B1B22),
        surfaceContainer = Color(0xFF1F1F26),
        surfaceContainerHigh = Color(0xFF292931),
        surfaceContainerHighest = Color(0xFF34343C),
    )

/** Fixed hues for live states (open/closed), readable in both themes. */
object StatusColors {
    @Composable
    fun open(): Color = if (LocalDarkTheme.current) Color(0xFF7DDC8E) else Color(0xFF1B6D2F)

    @Composable
    fun closed(): Color = MaterialTheme.colorScheme.error

    @Composable
    fun pending(): Color = if (LocalDarkTheme.current) Color(0xFFFFB95C) else Color(0xFF8A5100)
}
