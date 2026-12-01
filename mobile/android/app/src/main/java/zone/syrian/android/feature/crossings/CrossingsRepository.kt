package zone.syrian.android.feature.crossings

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.api.apis.CrossingApiApi
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The crossings list, kept in memory for a few minutes so the list and detail
 * panes share one request. Closures and hours change, so an older copy is
 * fetched again (the HTTP cache turns that into a cheap 304 when nothing changed).
 */
@Singleton
class CrossingsRepository
    @Inject
    constructor(
        private val api: CrossingApiApi,
    ) {
        private val mutex = Mutex()
        private var cached: List<Crossing>? = null
        private var fetchedAt = 0L

        suspend fun crossings(refresh: Boolean = false): List<Crossing> =
            mutex.withLock {
                val fresh = System.currentTimeMillis() - fetchedAt < MAX_AGE_MS
                cached?.takeIf { fresh && !refresh }
                    ?: api
                        .v1CrossingsIndex()
                        .bodyOrThrow()
                        .data
                        .sortedBy { it.sortOrder }
                        .also {
                            cached = it
                            fetchedAt = System.currentTimeMillis()
                        }
            }

        private companion object {
            /** The server's own `max-age` for the list. */
            const val MAX_AGE_MS = 5 * 60 * 1000L
        }
    }
