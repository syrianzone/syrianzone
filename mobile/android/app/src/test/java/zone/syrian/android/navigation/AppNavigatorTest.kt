package zone.syrian.android.navigation

import androidx.compose.runtime.saveable.SaverScope
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import zone.syrian.android.navigation.AppNavigator.Tab

class AppNavigatorTest {
    private fun navigator() = AppNavigator.initial().apply { showSectionTab(Roznama) }

    @Test
    fun theTabSectionOpensAsItsTab() {
        val navigator = navigator()
        navigator.navigate(Roznama)
        assertEquals(Tab.Section, navigator.currentTab)
        assertEquals(listOf(Home, Roznama), navigator.backStack)
        assertNull(navigator.upFor(Roznama))
    }

    @Test
    fun otherSectionsPushOntoTheCurrentTab() {
        val navigator = navigator()
        navigator.navigate(Phonebook)
        assertEquals(listOf(Home, Phonebook), navigator.backStack)
        assertNotNull(navigator.upFor(Phonebook))
        navigator.back()
        assertEquals(listOf(Home), navigator.backStack)
    }

    @Test
    fun detailsReplaceEachOther() {
        val navigator = navigator()
        navigator.navigate(Places())
        navigator.navigate(PlaceDetail(1))
        navigator.navigate(PlaceDetail(2))
        assertEquals(listOf(Home, Places(), PlaceDetail(2)), navigator.backStack)
    }

    @Test
    fun backFromATabRootGoesHome() {
        val navigator = navigator()
        navigator.select(Tab.Sections)
        navigator.back()
        assertEquals(Tab.Home, navigator.currentTab)
    }

    @Test
    fun removingTheSectionTabLeavesIt() {
        val navigator = navigator()
        navigator.select(Tab.Section)
        navigator.showSectionTab(null)
        assertEquals(Tab.Home, navigator.currentTab)
    }

    @Test
    fun survivesProcessDeath() {
        val navigator = navigator()
        navigator.select(Tab.Sections)
        navigator.navigate(Crossings)
        navigator.navigate(CrossingDetail("bab-al-hawa"))
        val saved = with(AppNavigator.Saver) { SaverScope { true }.save(navigator) }!!
        val restored = AppNavigator.Saver.restore(saved)!!
        assertEquals(navigator.backStack, restored.backStack)
        assertEquals(Tab.Sections, restored.currentTab)
        assertEquals(Roznama, restored.sectionRoot)
    }
}
