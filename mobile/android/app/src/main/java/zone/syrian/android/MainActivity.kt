package zone.syrian.android

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dagger.hilt.android.AndroidEntryPoint
import zone.syrian.android.core.designsystem.LocalDarkTheme
import zone.syrian.android.core.designsystem.SyrianZoneTheme
import zone.syrian.android.navigation.SyrianZoneApp

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    private val viewModel: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        // The splash stays until the chosen theme is known, so nothing flashes in other colours.
        installSplashScreen().setKeepOnScreenCondition { !viewModel.state.value.ready }
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            val state by viewModel.state.collectAsStateWithLifecycle()
            SyrianZoneTheme(state.theme, state.themes) {
                // A theme can be dark on a light device (or the reverse): the
                // status and navigation bar icons follow the theme.
                val dark = LocalDarkTheme.current
                DisposableEffect(dark) {
                    val style =
                        if (dark) {
                            SystemBarStyle.dark(Color.TRANSPARENT)
                        } else {
                            SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                        }
                    enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
                    onDispose {}
                }
                // Until the stored settings are read the splash is showing; composing
                // earlier would reset a restored section tab to "none".
                if (state.ready) SyrianZoneApp(tabSection = state.tabSection)
            }
        }
    }
}
