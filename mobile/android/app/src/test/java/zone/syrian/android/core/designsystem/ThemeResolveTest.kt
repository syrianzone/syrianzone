package zone.syrian.android.core.designsystem

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import zone.syrian.android.core.network.SiteTheme
import zone.syrian.android.core.network.SiteThemes
import zone.syrian.api.models.V1BootstrapShow200ResponseDataThemesDefaults

class ThemeResolveTest {
    private val themes =
        SiteThemes(
            defaults = V1BootstrapShow200ResponseDataThemesDefaults(light = "nili", dark = "nili-night"),
            items =
                listOf(
                    SiteTheme("system", "تلقائي", false, "linear-gradient(90deg, #fff 50%, #000 50%)", "#3443a3"),
                    SiteTheme("nili", "نيلي", false, "#f7f6f1", "#3443a3"),
                    SiteTheme("nili-night", "ليل نيلي", true, "#0e1129", "#939fff"),
                    SiteTheme("qashani", "قاشاني", false, "#f3f8f7", "#0b6c6f"),
                ),
        )

    @Test
    fun automaticFollowsTheDevice() {
        assertEquals("nili", themes.resolve("system", dark = false)?.id)
        assertEquals("nili-night", themes.resolve("system", dark = true)?.id)
    }

    @Test
    fun aChosenThemeIgnoresTheDevice() = assertEquals("qashani", themes.resolve("qashani", dark = true)?.id)

    @Test
    fun aThemeTheSiteRemovedFallsBackToAutomatic() = assertEquals("nili", themes.resolve("gone", dark = false)?.id)

    @Test
    fun parsesOnlyPlainHex() {
        assertEquals(0xFF3443A3.toInt(), parseHex("#3443a3")?.let { (it.value shr 32).toInt() })
        assertNull(parseHex("linear-gradient(90deg, #fff 50%, #000 50%)"))
    }
}
