package zone.syrian.android.core.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.produceState
import kotlinx.coroutines.delay
import java.time.Instant

/** The current time, updated at the start of every minute: enough for countdowns and the Damascus day. */
@Composable
fun rememberMinuteClock(): State<Instant> =
    produceState(Instant.now()) {
        while (true) {
            val millis = System.currentTimeMillis()
            delay(MINUTE - millis % MINUTE + 50)
            value = Instant.now()
        }
    }

private const val MINUTE = 60_000L
