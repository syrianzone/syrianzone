package zone.syrian.android.core.data

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.model.SectionCatalog
import javax.inject.Inject
import javax.inject.Singleton

/** The sections the person pinned to Home, and the ones they opened recently. */
data class SectionShortcuts(
    val catalog: SectionCatalog,
    val pinned: List<AppSection>,
    val recents: List<AppSection>,
) {
    fun isPinned(id: String) = pinned.any { it.id == id }
}

@Singleton
class PinnedSections
    @Inject
    constructor(
        private val repository: SiteRepository,
        private val preferences: UserPreferences,
    ) {
        val shortcuts: Flow<SectionShortcuts> =
            combine(
                repository.catalog,
                preferences.pinnedSectionIds,
                preferences.recentSectionIds,
            ) { catalog, pinnedIds, recentIds ->
                SectionShortcuts(
                    catalog = catalog,
                    pinned = (pinnedIds ?: catalog.defaultPinnedIds).mapNotNull(catalog::section),
                    recents = recentIds.mapNotNull(catalog::section),
                )
            }

        suspend fun togglePin(id: String) {
            val current = currentIds()
            preferences.setPinnedSectionIds(if (id in current) current - id else current + id)
        }

        /** Moves a pinned section [offset] places (−1 earlier, +1 later). */
        suspend fun move(
            id: String,
            offset: Int,
        ) {
            val ids = currentIds().toMutableList()
            val from = ids.indexOf(id)
            val to = (from + offset).coerceIn(0, ids.lastIndex)
            if (from < 0 || from == to) return
            ids.add(to, ids.removeAt(from))
            preferences.setPinnedSectionIds(ids)
        }

        suspend fun recordOpened(id: String) = preferences.recordRecent(id)

        private suspend fun currentIds(): List<String> {
            val catalog = repository.currentCatalog()
            return preferences.pinnedSectionIds.first() ?: catalog.defaultPinnedIds
        }
    }
