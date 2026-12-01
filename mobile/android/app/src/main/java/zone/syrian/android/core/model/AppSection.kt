package zone.syrian.android.core.model

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Apps
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Brush
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.CurrencyExchange
import androidx.compose.material.icons.filled.DirectionsBus
import androidx.compose.material.icons.filled.Domain
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.FactCheck
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.FormatListNumbered
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Gavel
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.Mosque
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material.icons.filled.Pets
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Restaurant
import androidx.compose.material.icons.filled.Signpost
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.ViewQuilt
import androidx.compose.material.icons.filled.Widgets
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.ui.graphics.vector.ImageVector
import zone.syrian.android.core.network.SiteNavigation
import zone.syrian.android.core.network.siteUrl
import zone.syrian.android.navigation.Crossings
import zone.syrian.android.navigation.Destination
import zone.syrian.android.navigation.Phonebook
import zone.syrian.android.navigation.Places
import zone.syrian.android.navigation.Roznama

/**
 * One section of Syrian Zone, as the website's navigation lists it
 * (`/api/v1/bootstrap` → `navigation.items`). Its [id] is the website's
 * section id, which pins and recents store, so they stay valid as sections
 * move between the web and native screens.
 */
data class AppSection(
    val id: String,
    val title: String,
    val subtitle: String?,
    val groupId: String,
    /** The website page (or external site) for this section. */
    val webUrl: String?,
    /** The website's icon for this section (`assets/section-icons/<key>.svg`). */
    val iconKey: String? = null,
) {
    /** The native screen, when the app has one; otherwise the section opens on the web. */
    val destination: Destination? get() = nativeDestinations[id]

    val isNative: Boolean get() = id in nativeDestinations

    /** A Material symbol: for the navigation bar, and where the site has no icon. */
    val icon: ImageVector get() = icons[id] ?: Icons.Default.Widgets

    private companion object {
        /** Sections with a native screen. Adding a feature = one line here. */
        val nativeDestinations: Map<String, Destination> =
            mapOf(
                "roznama" to Roznama,
                "phonebook" to Phonebook,
                "crossings" to Crossings,
                "mishwar" to Places(),
            )

        /** The website's section icons are SVGs; the app uses Material symbols instead. */
        val icons: Map<String, ImageVector> =
            mapOf(
                "roznama" to Icons.Default.CalendarMonth,
                "muslim" to Icons.Default.Mosque,
                "games" to Icons.Default.SportsEsports,
                "transit" to Icons.Default.DirectionsBus,
                "mishwar" to Icons.Default.Place,
                "board" to Icons.Default.ViewQuilt,
                "compass" to Icons.Default.Explore,
                "fakenews" to Icons.Default.FactCheck,
                "tierlist" to Icons.Default.BarChart,
                "promises" to Icons.Default.Checklist,
                "govtcvs" to Icons.Default.Badge,
                "priorities" to Icons.Default.FormatListNumbered,
                "crossings" to Icons.Default.Signpost,
                "recipes" to Icons.Default.Restaurant,
                "answers" to Icons.Default.Forum,
                "syofficial" to Icons.Default.Verified,
                "phonebook" to Icons.Default.Phone,
                "sites" to Icons.Default.Language,
                "contributors" to Icons.Default.Groups,
                "govapps" to Icons.Default.Apps,
                "house" to Icons.Default.AccountBalance,
                "justice" to Icons.Default.Gavel,
                "syid" to Icons.Default.Brush,
                "atlas" to Icons.Default.Public,
                "codex" to Icons.Default.Code,
                "flag_replacer" to Icons.Default.Flag,
                "joory" to Icons.Default.AutoAwesome,
                "jard" to Icons.Default.TravelExplore,
                "news" to Icons.Default.Newspaper,
                "president" to Icons.Default.WorkspacePremium,
                "currency" to Icons.Default.CurrencyExchange,
                "governorates" to Icons.Default.Map,
                "wild" to Icons.Default.Pets,
                "ministries" to Icons.Default.Domain,
                "quran" to Icons.AutoMirrored.Default.MenuBook,
            )
    }
}

/** Every enabled section, grouped and ordered as the website does. */
data class SectionCatalog(
    val groups: List<Group>,
    /** The website's navbar order; first-launch pins come from it. */
    val navbarOrder: List<String>,
) {
    data class Group(
        val id: String,
        val title: String,
        val sections: List<AppSection>,
    )

    val sections: List<AppSection> by lazy { groups.flatMap { it.sections } }

    fun section(id: String): AppSection? = sections.firstOrNull { it.id == id }

    /**
     * First-launch pins: the navbar order, keeping sections the app shows
     * natively so the first taps land on native screens.
     */
    val defaultPinnedIds: List<String> by lazy {
        val native = sections.filter { it.isNative }.map { it.id }
        (navbarOrder.filter { it in native } + native.filter { it !in navbarOrder }).distinct().take(DEFAULT_PINS)
    }

    companion object {
        private const val DEFAULT_PINS = 4

        fun from(navigation: SiteNavigation): SectionCatalog {
            val sections =
                navigation.items
                    .filter { it.enabled }
                    .sortedWith(compareBy({ it.groupOrder ?: Int.MAX_VALUE }, { it.sortOrder }))
                    .map {
                        AppSection(
                            id = it.id,
                            title = it.title,
                            subtitle = it.subtitle.takeIf(String::isNotBlank),
                            groupId = it.group.orEmpty(),
                            webUrl = siteUrl(it.href),
                            iconKey = it.iconKey,
                        )
                    }
            val byGroup = sections.groupBy { it.groupId }
            return SectionCatalog(
                groups = navigation.groups.mapNotNull { group -> byGroup[group.id]?.let { Group(group.id, group.title, it) } },
                navbarOrder = navigation.navbarOrder,
            )
        }
    }
}
