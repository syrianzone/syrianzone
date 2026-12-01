package zone.syrian.android.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * One back stack per tab, so switching tabs keeps each tab's place. The tabs
 * are Home, the section the person chose to keep in the navigation bar (if
 * any), and Sections. Back from a tab's root returns to Home, as Material's
 * navigation-bar guidance asks.
 */
@Stable
class AppNavigator private constructor(
    initialTab: Tab,
    initialStacks: Map<Tab, List<Destination>>,
) {
    enum class Tab { Home, Section, Sections }

    var currentTab: Tab by mutableStateOf(initialTab)
        private set

    /** The root of the section tab; null when the person keeps no section in the bar. */
    var sectionRoot: Destination? by mutableStateOf(initialStacks[Tab.Section]?.firstOrNull())
        private set

    private val stacks: Map<Tab, SnapshotStateList<Destination>> =
        mapOf(
            Tab.Home to mutableStateListOf(*(initialStacks[Tab.Home] ?: listOf(Home)).toTypedArray()),
            Tab.Section to mutableStateListOf(*initialStacks[Tab.Section].orEmpty().toTypedArray()),
            Tab.Sections to mutableStateListOf(*(initialStacks[Tab.Sections] ?: listOf(Sections)).toTypedArray()),
        )

    /** One tab's stack. */
    fun stack(tab: Tab): List<Destination> = stacks.getValue(tab)

    /** What the screen shows: Home's stack under the current tab's. */
    val backStack: List<Destination>
        get() = if (currentTab == Tab.Home) stacks.getValue(Tab.Home) else stacks.getValue(Tab.Home) + stacks.getValue(currentTab)

    /** Sets the section tab's screen; its stack starts over when the choice changes. */
    fun showSectionTab(root: Destination?) {
        if (root == sectionRoot) return
        sectionRoot = root
        stacks.getValue(Tab.Section).apply {
            clear()
            if (root != null) add(root)
        }
        if (root == null && currentTab == Tab.Section) currentTab = Tab.Home
    }

    /** Selecting the current tab again returns it to its root. */
    fun select(tab: Tab) {
        if (tab == Tab.Section && sectionRoot == null) return
        if (tab == currentTab) {
            val stack = stacks.getValue(tab)
            while (stack.size > 1) stack.removeAt(stack.lastIndex)
        } else {
            currentTab = tab
        }
    }

    fun navigate(destination: Destination) {
        when (destination) {
            Home -> return select(Tab.Home)

            Sections -> return select(Tab.Sections)

            // The section kept in the bar opens as its tab, not as a second copy.
            sectionRoot -> return select(Tab.Section)

            else -> Unit
        }
        val stack = stacks.getValue(currentTab)
        val top = stack.last()
        when {
            top == destination -> Unit
            destination is Detail && top is Detail && top::class == destination::class -> stack[stack.lastIndex] = destination
            else -> stack.add(destination)
        }
    }

    fun back() {
        val stack = stacks.getValue(currentTab)
        if (stack.size > 1) {
            stack.removeAt(stack.lastIndex)
        } else if (currentTab != Tab.Home) {
            currentTab = Tab.Home
        }
    }

    /** The up action for a screen, or null for a tab's root, which has none. */
    fun upFor(destination: Destination): (() -> Unit)? = if (stacks.values.any { it.firstOrNull() == destination }) null else ::back

    companion object {
        private val StackSerializer = ListSerializer(Destination.serializer())

        val Saver: Saver<AppNavigator, List<String>> =
            Saver(
                save = { navigator ->
                    listOf(navigator.currentTab.name) +
                        Tab.entries.map { Json.encodeToString(StackSerializer, navigator.stacks.getValue(it).toList()) }
                },
                restore = { saved ->
                    val stacks = Tab.entries.mapIndexed { index, tab -> tab to Json.decodeFromString(StackSerializer, saved[index + 1]) }
                    AppNavigator(Tab.valueOf(saved[0]), stacks.toMap())
                },
            )

        fun initial() = AppNavigator(Tab.Home, emptyMap())
    }
}

@Composable
fun rememberAppNavigator(): AppNavigator = rememberSaveable(saver = AppNavigator.Saver) { AppNavigator.initial() }
