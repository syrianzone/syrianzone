import ComposableArchitecture
import SwiftUI

// MARK: - View

struct RouteView: View {
  let store: StoreOf<Route>

  var body: some View {
    screen
      .readableWidth()
      .toolbar {
        ToolbarItemGroup(placement: .primaryAction) {
          RouteActions(store: store)
        }
      }
  }

  @ViewBuilder
  private var screen: some View {
    switch store.case {
    case .promises(let store): PromisesView(store: store)
    case .promise(let store): PromiseDetailView(store: store)
    case .phonebook(let store): PhonebookView(store: store)
    case .crossings(let store): CrossingsView(store: store)
    case .crossing(let store): CrossingDetailView(store: store)
    case .govApps(let store): GovAppsView(store: store)
    case .govApp(let store): GovAppDetailView(store: store)
    case .wildlife(let store): WildlifeView(store: store)
    case .species(let store): SpeciesDetailView(store: store)
    case .ministries(let store): MinistriesView(store: store)
    case .ministry(let store): MinistryDetailView(store: store)
    case .governorates(let store): GovernoratesView(store: store)
    case .governorate(let store): GovernorateDetailView(store: store)
    case .house(let store): HouseView(store: store)
    case .houseMember(let store): HouseMemberView(store: store)
    case .transit(let store): TransitView(store: store)
    case .transitCity(let store): TransitCityView(store: store)
    case .transitRoute(let store): TransitRouteView(store: store)
    case .transitStudio(let store): TransitStudioView(store: store)
    case .tierList(let store): TierListView(store: store)
    case .tierLeaderboard(let store): LeaderboardView(store: store)
    case .compass(let store): CompassView(store: store)
    case .cvs(let store): CVsView(store: store)
    case .cv(let store): CVDetailView(store: store)
    case .syOfficial(let store): SyOfficialView(store: store)
    case .officialAccount(let store): OfficialAccountView(store: store)
    case .roznama(let store): RoznamaView(store: store)
    case .muslim(let store): MuslimView(store: store)
    case .prayer(let store): PrayerView(store: store)
    case .ramadan(let store): RamadanView(store: store)
    case .places(let store): PlacesView(store: store)
    case .place(let store): PlaceDetailView(store: store)
    case .mishwarMap(let store): MishwarMapView(store: store)
    case .nearbyPlaces(let store): NearbyPlacesView(store: store)
    case .placePhotos(let store): PlacePhotosView(store: store)
    case .guides(let store): GuidesView(store: store)
    case .hotels(let store): HotelsView(store: store)
    case .hotel(let store): HotelDetailView(store: store)
    case .abroad(let store): AbroadView(store: store)
    case .abroadCountry(let store): AbroadCountryView(store: store)
    case .sites(let store): SitesView(store: store)
    case .site(let store): SiteDetailView(store: store)
    case .contributors(let store): ContributorsView(store: store)
    case .contributor(let store): ContributorDetailView(store: store)
    case .cvMovements(let store): CVMovementsView(store: store)
    case .atlas(let store): AtlasView(store: store)
    case .fakeNews(let store): FakeNewsView(store: store)
    case .priorities(let store): PrioritiesView(store: store)
    case .justice(let store): JusticeView(store: store)
    case .currency(let store): CurrencyView(store: store)
    case .document(let store): DocumentView(store: store)
    case .board(let store): BoardView(store: store)
    case .syId(let store): SyIdView(store: store)
    case .games(let store): GamesView(store: store)
    case .game2048(let store): Game2048View(store: store)
    case .solitaire(let store): SolitaireView(store: store)
    case .quran(let store): QuranView(store: store)
    }
  }
}

/// Every screen's toolbar: pin the section or save the item, and share the
/// website link, the same everywhere.
struct RouteActions: View {
  let store: StoreOf<Route>

  var body: some View {
    let route = store.state
    if let sectionID = route.sectionID {
      FavoriteSectionButton(sectionID: sectionID)
    }
    if let item = route.savedItem {
      SaveItemButton(item: item, latest: { [store] in store.state.savedItem })
    }
    if let url = route.webURL {
      ShareLink(item: url) {
        Label("مشاركة", systemImage: "square.and.arrow.up")
      }
    }
  }
}
