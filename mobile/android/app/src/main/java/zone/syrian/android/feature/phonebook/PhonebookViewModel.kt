package zone.syrian.android.feature.phonebook

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import zone.syrian.android.core.network.Phonebook
import zone.syrian.android.core.network.PhonebookCategory
import zone.syrian.android.core.network.PhonebookEntry
import zone.syrian.android.core.network.bodyOrThrow
import zone.syrian.android.core.ui.Loadable
import zone.syrian.android.core.ui.loadable
import zone.syrian.android.core.util.matchesQuery
import zone.syrian.api.apis.PhonebookApiApi
import javax.inject.Inject

data class PhonebookSection(
    val category: PhonebookCategory,
    val entries: List<PhonebookEntry>,
)

data class PhonebookUiState(
    val phonebook: Loadable<Phonebook> = Loadable.Loading,
    val query: String = "",
    val categoryId: String? = null,
    val refreshing: Boolean = false,
) {
    val categories: List<PhonebookCategory> =
        phonebook.valueOrNull
            ?.categories
            ?.sortedBy { it.orderColumn }
            .orEmpty()

    /** Categories in the API's order, each with its entries matching the query and the chosen category. */
    val sections: List<PhonebookSection> =
        phonebook.valueOrNull
            ?.let { book ->
                val matching =
                    book.propertyEntries
                        .filter { categoryId == null || it.categoryId == categoryId }
                        .filter { it.nameAr.matchesQuery(query) || it.nameEn.matchesQuery(query) || it.number.contains(query.trim()) }
                        .groupBy { it.categoryId }
                categories.mapNotNull { category -> matching[category.id]?.let { PhonebookSection(category, it) } }
            }.orEmpty()
}

/** دليل الهاتف — the whole directory is one cached request; search and filters run on the device. */
@HiltViewModel
class PhonebookViewModel
    @Inject
    constructor(
        private val api: PhonebookApiApi,
    ) : ViewModel() {
        private val phonebook = MutableStateFlow<Loadable<Phonebook>>(Loadable.Loading)

        /** The text field's value; snapshot state so typing never lags behind the field. */
        var query by mutableStateOf("")
            private set
        private val categoryId = MutableStateFlow<String?>(null)
        private val refreshing = MutableStateFlow(false)

        val state: StateFlow<PhonebookUiState> =
            combine(phonebook, snapshotFlow { query }, categoryId, refreshing, ::PhonebookUiState)
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), PhonebookUiState())

        init {
            load()
        }

        fun onQueryChange(value: String) {
            query = value
        }

        fun selectCategory(id: String?) {
            categoryId.value = if (categoryId.value == id) null else id
        }

        fun retry() {
            phonebook.value = Loadable.Loading
            load()
        }

        fun refresh() {
            refreshing.value = true
            load()
        }

        private fun load() =
            viewModelScope.launch {
                val result = loadable { api.v1PhonebookIndex().bodyOrThrow().data }
                // A failed refresh keeps the directory already on screen.
                if (result is Loadable.Loaded || phonebook.value !is Loadable.Loaded) phonebook.value = result
                refreshing.value = false
            }
    }
