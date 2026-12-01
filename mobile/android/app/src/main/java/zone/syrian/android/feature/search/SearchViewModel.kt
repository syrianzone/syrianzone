package zone.syrian.android.feature.search

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.launch
import zone.syrian.android.core.data.PinnedSections
import zone.syrian.android.core.model.AppSection
import zone.syrian.android.core.network.SearchResults
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.loadable
import zone.syrian.android.core.util.matchesQuery
import zone.syrian.api.apis.GlobalSearchApi
import javax.inject.Inject

data class SearchUiState(
    val query: String = "",
    /** Sections whose name or description matches; searched on the device, so they show offline too. */
    val sections: List<AppSection> = emptyList(),
    /** The server's matches across the site; null before a query is long enough. */
    val results: Loadable<SearchResults>? = null,
)

@OptIn(FlowPreview::class, ExperimentalCoroutinesApi::class)
@HiltViewModel
class SearchViewModel
    @Inject
    constructor(
        private val api: GlobalSearchApi,
        private val pinnedSections: PinnedSections,
    ) : ViewModel() {
        var query by mutableStateOf("")
            private set
        private val queries = snapshotFlow { query }
        private val retries = MutableStateFlow(0)

        /** One request per pause in typing, and only for two letters or more. */
        private val remote =
            queries
                .map { it.trim() }
                .distinctUntilChanged()
                .debounce(SEARCH_DEBOUNCE_MS)
                .distinctUntilChanged()
                .combine(retries) { text, _ -> text }
                .transformLatest { text ->
                    if (text.length < MIN_QUERY) {
                        emit(null)
                    } else {
                        emit(Loadable.Loading)
                        emit(loadable { api.v1SearchGlobal(text).bodyOrThrow().data })
                    }
                }

        private val sections =
            combine(queries, pinnedSections.shortcuts) { text, shortcuts ->
                if (text.isBlank()) {
                    emptyList()
                } else {
                    shortcuts.catalog.sections.filter { it.title.matchesQuery(text) || it.subtitle.matchesQuery(text) }
                }
            }

        val state: StateFlow<SearchUiState> =
            combine(queries, sections, remote.onStart { emit(null) }) { text, sections, results ->
                SearchUiState(text, sections, results)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), SearchUiState())

        fun onQueryChange(text: String) {
            query = text
        }

        fun retry() {
            retries.value++
        }

        fun recordOpened(id: String) = viewModelScope.launch { pinnedSections.recordOpened(id) }

        private companion object {
            const val SEARCH_DEBOUNCE_MS = 400L
            const val MIN_QUERY = 2
        }
    }
