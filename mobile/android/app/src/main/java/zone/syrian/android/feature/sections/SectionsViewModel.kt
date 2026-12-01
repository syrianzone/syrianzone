package zone.syrian.android.feature.sections

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import zone.syrian.android.core.data.PinnedSections
import zone.syrian.android.core.data.SectionShortcuts
import javax.inject.Inject

@HiltViewModel
class SectionsViewModel
    @Inject
    constructor(
        private val pinnedSections: PinnedSections,
    ) : ViewModel() {
        val shortcuts: StateFlow<SectionShortcuts?> =
            pinnedSections.shortcuts.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

        fun togglePin(id: String) = viewModelScope.launch { pinnedSections.togglePin(id) }

        fun recordOpened(id: String) = viewModelScope.launch { pinnedSections.recordOpened(id) }
    }
