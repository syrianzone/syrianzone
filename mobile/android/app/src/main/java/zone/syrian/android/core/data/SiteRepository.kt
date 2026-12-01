package zone.syrian.android.core.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import zone.syrian.android.core.model.SectionCatalog
import zone.syrian.android.core.network.SiteNavigation
import zone.syrian.android.core.network.SiteThemes
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.api.apis.BootstrapApi
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.time.Duration.Companion.hours

/** The parts of `/v1/bootstrap` the app keeps: the site's sections and its colour themes. */
@Serializable
data class SiteSnapshot(
    val navigation: SiteNavigation,
    val themes: SiteThemes,
)

/**
 * The site's sections and themes. The app ships a snapshot (`assets/site.json`)
 * so the first launch works offline; after that the latest copy lives on disk
 * and is refreshed from `/v1/bootstrap` at most once a day.
 */
@Singleton
class SiteRepository
    @Inject
    constructor(
        @ApplicationContext private val context: Context,
        private val api: BootstrapApi,
        private val json: Json,
        private val preferences: UserPreferences,
    ) {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
        private val cacheFile: File get() = context.filesDir.resolve("site.json")
        private val state = MutableStateFlow<SiteSnapshot?>(null)

        /** Null only until the stored or bundled snapshot is read (a few milliseconds). */
        val snapshot: StateFlow<SiteSnapshot?> = state.asStateFlow()

        val catalog: Flow<SectionCatalog> = state.filterNotNull().map { SectionCatalog.from(it.navigation) }

        val themes: Flow<SiteThemes> = state.filterNotNull().map { it.themes }

        init {
            scope.launch {
                state.value = readStored() ?: readBundled()
                refreshIfStale()
            }
        }

        suspend fun currentCatalog(): SectionCatalog = catalog.first()

        private suspend fun refreshIfStale() {
            val fetchedAt = preferences.navigationFetchedAt.first()
            if (System.currentTimeMillis() - fetchedAt < REFRESH_INTERVAL) return
            runCatching { api.v1BootstrapShow().bodyOrThrow().data }
                .onSuccess { data ->
                    val snapshot = SiteSnapshot(data.navigation, data.themes)
                    withContext(Dispatchers.IO) { cacheFile.writeText(json.encodeToString(SiteSnapshot.serializer(), snapshot)) }
                    preferences.setNavigationFetchedAt(System.currentTimeMillis())
                    state.value = snapshot
                }
        }

        private fun readStored(): SiteSnapshot? =
            runCatching { json.decodeFromString(SiteSnapshot.serializer(), cacheFile.readText()) }.getOrNull()

        private fun readBundled(): SiteSnapshot =
            context.assets.open("site.json").use {
                json.decodeFromString(SiteSnapshot.serializer(), it.readBytes().decodeToString())
            }

        private companion object {
            val REFRESH_INTERVAL = 24.hours.inWholeMilliseconds
        }
    }
