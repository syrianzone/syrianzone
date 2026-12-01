package zone.syrian.android.core.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import retrofit2.HttpException
import zone.syrian.android.R
import java.io.IOException

/** Remote data a screen shows. A failed refresh keeps the data it already has. */
sealed interface Loadable<out T> {
    data object Loading : Loadable<Nothing>

    data class Failed(
        val error: Throwable,
    ) : Loadable<Nothing>

    data class Loaded<T>(
        val value: T,
    ) : Loadable<T>

    val valueOrNull: T? get() = (this as? Loaded<T>)?.value
}

/** The thing a screen was opened for no longer exists (a renamed crossing, a removed place). */
class NotFoundException : RuntimeException()

/** Runs [block], mapping the outcome to a [Loadable]; cancellation propagates. */
suspend fun <T> loadable(block: suspend () -> T): Loadable<T> =
    try {
        Loadable.Loaded(block())
    } catch (cancelled: kotlinx.coroutines.CancellationException) {
        throw cancelled
    } catch (error: NotFoundException) {
        Loadable.Failed(error)
    } catch (error: IOException) {
        Loadable.Failed(error)
    } catch (error: HttpException) {
        Loadable.Failed(error)
    } catch (error: kotlinx.serialization.SerializationException) {
        Loadable.Failed(error)
    }

/** Shows a spinner, a retryable error, or [content] for loaded data. */
@Composable
fun <T> LoadableContent(
    state: Loadable<T>,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable (T) -> Unit,
) {
    when (state) {
        Loadable.Loading -> LoadingPane(modifier)
        is Loadable.Failed -> ErrorPane(state.error, onRetry, modifier)
        is Loadable.Loaded -> content(state.value)
    }
}

@Composable
fun LoadingPane(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

@Composable
fun ErrorPane(
    error: Throwable,
    onRetry: () -> Unit,
    modifier: Modifier = Modifier,
) {
    MessagePane(
        icon = Icons.Default.CloudOff,
        text = stringResource(errorMessage(error)),
        modifier = modifier,
    ) {
        FilledTonalButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
    }
}

@Composable
fun MessagePane(
    icon: ImageVector,
    text: String,
    modifier: Modifier = Modifier,
    action: @Composable () -> Unit = {},
) {
    Column(
        modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(icon, contentDescription = null, Modifier.size(48.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            text,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
        action()
    }
}

fun errorMessage(error: Throwable): Int =
    when (error) {
        is NotFoundException -> {
            R.string.error_not_found
        }

        is IOException -> {
            R.string.error_offline
        }

        is HttpException -> {
            when (error.code()) {
                404 -> R.string.error_not_found
                429 -> R.string.error_rate_limited
                else -> R.string.error_server
            }
        }

        else -> {
            R.string.error_unexpected
        }
    }
