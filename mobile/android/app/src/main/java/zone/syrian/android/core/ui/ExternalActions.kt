package zone.syrian.android.core.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.core.net.toUri
import zone.syrian.android.R

/**
 * Hand-offs to other apps: web pages in a Custom Tab tinted like the app,
 * phone numbers to the dialler, WhatsApp numbers to wa.me, places to a maps app.
 */
class ExternalActions(
    private val context: Context,
    private val toolbarColor: Int,
) {
    fun openWeb(url: String) {
        val intent =
            CustomTabsIntent
                .Builder()
                .setShowTitle(true)
                .setShareState(CustomTabsIntent.SHARE_STATE_ON)
                .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(toolbarColor).build())
                .build()
        // The website reads this and does not offer to install itself inside the app.
        if (url.toUri().host == "syrian.zone") {
            intent.intent.putExtra(Intent.EXTRA_REFERRER, "android-app://${context.packageName}".toUri())
        }
        try {
            intent.launchUrl(context, url.toUri())
        } catch (_: ActivityNotFoundException) {
            start(Intent(Intent.ACTION_VIEW, url.toUri()))
        }
    }

    fun dial(number: String) = start(Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", number.filter { it.isDigit() || it == '+' }, null)))

    fun whatsApp(number: String) = start(Intent(Intent.ACTION_VIEW, "https://wa.me/${whatsAppNumber(number)}".toUri()))

    /** Opens a maps app on the point, labelled with [label]. */
    fun openMap(
        lat: Double,
        lng: Double,
        label: String,
    ) = start(Intent(Intent.ACTION_VIEW, "geo:$lat,$lng?q=$lat,$lng(${Uri.encode(label)})".toUri()))

    private fun start(intent: Intent) {
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(context, R.string.error_no_app, Toast.LENGTH_SHORT).show()
        }
    }

    companion object {
        /**
         * wa.me takes international digits only: no `+` or `00`, and a local
         * Syrian mobile (`09…`, ten digits) gains the 963 code. The web's rule.
         */
        fun whatsAppNumber(number: String): String {
            var digits = number.filter { it.isDigit() || it == '+' }
            digits =
                when {
                    digits.startsWith("00") -> digits.drop(2)
                    digits.startsWith("+") -> digits.drop(1)
                    else -> digits
                }
            if (digits.startsWith("09") && digits.length == 10) digits = "963" + digits.drop(1)
            return digits
        }
    }
}

@Composable
fun rememberExternalActions(): ExternalActions {
    val context = LocalContext.current
    val color = MaterialTheme.colorScheme.surface.toArgb()
    return remember(context, color) { ExternalActions(context, color) }
}
