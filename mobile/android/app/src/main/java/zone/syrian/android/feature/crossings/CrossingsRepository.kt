package zone.syrian.android.feature.crossings

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import zone.syrian.android.core.network.Crossing
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.api.apis.CrossingApiApi
import javax.inject.Inject
import javax.inject.Singleton

/** The crossings list, kept in memory so the list and detail panes share one request. */
@Singleton
class CrossingsRepository
    @Inject
    constructor(
        private val api: CrossingApiApi,
    ) {
        private val mutex = Mutex()
        private var cached: List<Crossing>? = null

        suspend fun crossings(refresh: Boolean = false): List<Crossing> =
            mutex.withLock {
                cached?.takeUnless { refresh }
                    ?: api
                        .v1CrossingsIndex()
                        .bodyOrThrow()
                        .data
                        .sortedBy { it.sortOrder }
                        .also { cached = it }
            }
    }
