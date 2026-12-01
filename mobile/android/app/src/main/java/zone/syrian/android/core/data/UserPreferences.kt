package zone.syrian.android.core.data

import android.content.Context
import androidx.datastore.preferences.core.MutablePreferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import zone.syrian.android.core.model.Governorate
import javax.inject.Inject
import javax.inject.Singleton

private val Context.dataStore by preferencesDataStore(name = "preferences")

/** What the person chose: pinned sections, recents, and the Roznama's governorate and prayer method. */
@Singleton
class UserPreferences
    @Inject
    constructor(
        @ApplicationContext private val context: Context,
    ) {
        private val data = context.dataStore.data

        /** Pinned section ids in the person's order; null until they first change them. */
        val pinnedSectionIds: Flow<List<String>?> = data.map { it[PINNED]?.decodeIds() }.distinctUntilChanged()

        /** Most recently opened section ids, newest first. */
        val recentSectionIds: Flow<List<String>> = data.map { it[RECENTS]?.decodeIds().orEmpty() }.distinctUntilChanged()

        val governorate: Flow<Governorate> = data.map { Governorate.fromSlug(it[GOVERNORATE]) }.distinctUntilChanged()

        /** The prayer calculation method, or null for the bundled default. */
        val prayerMethod: Flow<Int?> = data.map { it[PRAYER_METHOD] }.distinctUntilChanged()

        val hidePassedHolidays: Flow<Boolean> = data.map { it[HIDE_PASSED] ?: true }.distinctUntilChanged()

        /** The website theme id (`system`, `nili`, `qashani`…), or [DYNAMIC_THEME] for the wallpaper's colours. */
        val themeId: Flow<String> = data.map { it[THEME] ?: SYSTEM_THEME }.distinctUntilChanged()

        /** Light or dark for themes that follow the device: `system`, `light` or `dark`. */
        val darkMode: Flow<String> = data.map { it[DARK_MODE] ?: "system" }.distinctUntilChanged()

        /** The section shown as its own tab in the navigation bar; empty for none. */
        val tabSectionId: Flow<String> = data.map { it[TAB_SECTION] ?: DEFAULT_TAB_SECTION }.distinctUntilChanged()

        /** When the site navigation was last fetched (epoch millis). */
        val navigationFetchedAt: Flow<Long> = data.map { (it[NAV_FETCHED] ?: "0").toLong() }

        suspend fun setPinnedSectionIds(ids: List<String>) = edit { it[PINNED] = ids.encodeIds() }

        suspend fun recordRecent(id: String) =
            edit { prefs ->
                val ids = listOf(id) + prefs[RECENTS]?.decodeIds().orEmpty().filter { it != id }
                prefs[RECENTS] = ids.take(RECENTS_LIMIT).encodeIds()
            }

        suspend fun setGovernorate(governorate: Governorate) = edit { it[GOVERNORATE] = governorate.slug }

        suspend fun setPrayerMethod(method: Int) = edit { it[PRAYER_METHOD] = method }

        suspend fun setHidePassedHolidays(hide: Boolean) = edit { it[HIDE_PASSED] = hide }

        suspend fun setThemeId(id: String) = edit { it[THEME] = id }

        suspend fun setDarkMode(mode: String) = edit { it[DARK_MODE] = mode }

        suspend fun setTabSectionId(id: String) = edit { it[TAB_SECTION] = id }

        suspend fun setNavigationFetchedAt(millis: Long) = edit { it[NAV_FETCHED] = millis.toString() }

        private suspend fun edit(block: (MutablePreferences) -> Unit) {
            context.dataStore.edit(block)
        }

        companion object {
            const val DYNAMIC_THEME = "android-dynamic"
            const val SYSTEM_THEME = "system"
            const val DEFAULT_TAB_SECTION = "roznama"
            private const val RECENTS_LIMIT = 6
            private val THEME = stringPreferencesKey("theme")
            private val DARK_MODE = stringPreferencesKey("dark_mode")
            private val TAB_SECTION = stringPreferencesKey("tab_section")
            private val PINNED = stringPreferencesKey("pinned_sections")
            private val RECENTS = stringPreferencesKey("recent_sections")
            private val GOVERNORATE = stringPreferencesKey("roznama_governorate")
            private val PRAYER_METHOD = intPreferencesKey("prayer_method")
            private val HIDE_PASSED = booleanPreferencesKey("hide_passed_holidays")
            private val NAV_FETCHED = stringPreferencesKey("navigation_fetched_at")

            private fun String.decodeIds(): List<String> = split(',').filter { it.isNotBlank() }

            private fun List<String>.encodeIds(): String = joinToString(",")
        }
    }
