import ComposableArchitecture
import SwiftUI

/// Every screen that can be pushed onto a tab's navigation stack. Lists push
/// their details with `NavigationLink(state:)`, so features never reach into
/// each other. A new screen adds a case here, a line in `RouteView`, and (if
/// it has a website page) a line in `init?(url:)` and `webURL`, both in
/// `Route+Links.swift`.
@Reducer
enum Route {
  case promises(PromisesFeature)
  case promise(PromiseDetailFeature)
  case phonebook(PhonebookFeature)
  case crossings(CrossingsFeature)
  case crossing(CrossingDetailFeature)
  case govApps(GovAppsFeature)
  case govApp(GovAppDetailFeature)
  case wildlife(WildlifeFeature)
  case species(SpeciesDetailFeature)
  case ministries(MinistriesFeature)
  case ministry(MinistryDetailFeature)
  case governorates(GovernoratesFeature)
  case governorate(GovernorateDetailFeature)
  case house(HouseFeature)
  case houseMember(HouseMemberFeature)
  case transit(TransitFeature)
  case transitCity(TransitCityFeature)
  case transitRoute(TransitRouteFeature)
  case transitStudio(TransitStudioFeature)
  case tierList(TierListFeature)
  case tierLeaderboard(LeaderboardFeature)
  case compass(CompassFeature)
  case cvs(CVsFeature)
  case cv(CVDetailFeature)
  case syOfficial(SyOfficialFeature)
  case officialAccount(OfficialAccountFeature)
  case roznama(RoznamaFeature)
  case muslim(PrayerFeature)
  case prayer(PrayerFeature)
  case ramadan(RamadanFeature)
  case places(PlacesFeature)
  case place(PlaceDetailFeature)
  case mishwarMap(MishwarMapFeature)
  case nearbyPlaces(NearbyPlacesFeature)
  case placePhotos(PlacePhotosFeature)
  case guides(GuidesFeature)
  case hotels(HotelsFeature)
  case hotel(HotelDetailFeature)
  case abroad(AbroadFeature)
  case abroadCountry(AbroadCountryFeature)
  case sites(SitesFeature)
  case site(SiteDetailFeature)
  case contributors(ContributorsFeature)
  case contributor(ContributorDetailFeature)
  case cvMovements(CVMovementsFeature)
  case atlas(AtlasFeature)
  case fakeNews(FakeNewsFeature)
  case priorities(PrioritiesFeature)
  case justice(JusticeFeature)
  case currency(CurrencyFeature)
  case document(DocumentFeature)
  case board(BoardFeature)
  case syId(SyIdFeature)
  case games(GamesFeature)
  case game2048(Game2048Feature)
  case solitaire(SolitaireFeature)
  case quran(QuranFeature)
}

extension Route.State: Equatable {}

// MARK: - Sections and saved items

extension Route.State {
  /// The section a screen is the entry point of, for recents.
  var sectionID: String? {
    switch self {
    case .promises: "promises"
    case .phonebook: "phonebook"
    case .crossings: "crossings"
    case .govApps: "govapps"
    case .wildlife: "wild"
    case .ministries: "ministries"
    case .governorates: "governorates"
    case .house: "house"
    case .transit: "transit"
    case .tierList: "tierlist"
    case .compass: "compass"
    case .cvs: "govtcvs"
    case .syOfficial: "syofficial"
    case .roznama: "roznama"
    case .muslim: "muslim"
    case .places: "mishwar"
    case .abroad: "abroad"
    case .sites: "sites"
    case .contributors: "contributors"
    case .atlas: "atlas"
    case .fakeNews: "fakenews"
    case .priorities: "priorities"
    case .justice: "justice"
    case .currency: "currency"
    case .board: "board"
    case .syId(let state): state.page == .identity ? "syid" : nil
    case .games: "games"
    default: nil
    }
  }

  /// The section a detail screen belongs to, so a link to it can open inside
  /// that section's list on iPad; nil for section roots and shared screens.
  var parentSectionID: String? {
    switch self {
    case .promise: "promises"
    case .crossing: "crossings"
    case .govApp: "govapps"
    case .species: "wild"
    case .ministry: "ministries"
    case .governorate: "governorates"
    case .houseMember: "house"
    case .transitCity, .transitRoute, .transitStudio: "transit"
    case .tierLeaderboard: "tierlist"
    case .cv: "govtcvs"
    case .officialAccount: "syofficial"
    case .place, .mishwarMap, .nearbyPlaces, .placePhotos, .guides, .hotels, .hotel: "mishwar"
    case .abroadCountry: "abroad"
    case .site: "sites"
    case .contributor: "contributors"
    case .cvMovements: "govtcvs"
    case .prayer, .ramadan: "muslim"
    case .syId(let state): state.page == .identity ? nil : "syid"
    case .game2048, .solitaire: "games"
    default: nil
    }
  }

  /// Whether this screen is a list whose rows open details. On a wide screen
  /// it sits in a list column beside its details, instead of being replaced
  /// by them.
  var showsDetailsBeside: Bool {
    switch self {
    case .promises, .crossings, .govApps, .wildlife, .ministries, .governorates,
         .house, .transit, .cvs, .syOfficial, .places, .abroad, .sites, .contributors,
         .cvMovements, .hotels, .placePhotos, .nearbyPlaces:
      true
    default:
      false
    }
  }

  /// The screen as it should arrive in another stack (the window changed
  /// width). Moving it cancels its requests, so whatever was still loading is
  /// reset and starts again when the screen appears. Every case is listed:
  /// a new screen with requests of its own must reset them here.
  func abandoningInFlightWork() -> Self {
    var route = self
    switch route {
    case .promises(var state): state.loading.abandonInFlight(); route = .promises(state)
    case .promise(var state):
      state.loading.abandonInFlight()
      state.isVoting = false
      state.report?.abandonInFlight()
      route = .promise(state)
    case .phonebook(var state): state.loading.abandonInFlight(); route = .phonebook(state)
    case .crossings(var state): state.loading.abandonInFlight(); route = .crossings(state)
    case .crossing(var state): state.loading.abandonInFlight(); route = .crossing(state)
    case .govApps(var state): state.loading.abandonInFlight(); route = .govApps(state)
    case .govApp(var state): state.loading.abandonInFlight(); route = .govApp(state)
    case .wildlife(var state): state.loading.abandonInFlight(); route = .wildlife(state)
    case .species(var state): state.loading.abandonInFlight(); route = .species(state)
    case .ministries(var state): state.loading.abandonInFlight(); route = .ministries(state)
    case .ministry(var state): state.loading.abandonInFlight(); route = .ministry(state)
    case .governorates(var state): state.loading.abandonInFlight(); route = .governorates(state)
    case .governorate(var state): state.loading.abandonInFlight(); route = .governorate(state)
    case .house(var state): state.loading.abandonInFlight(); route = .house(state)
    case .transit(var state): state.loading.abandonInFlight(); route = .transit(state)
    case .transitCity(var state): state.abandonInFlight(); route = .transitCity(state)
    case .transitRoute(var state): state.loading.abandonInFlight(); route = .transitRoute(state)
    case .transitStudio(var state): state.abandonInFlight(); route = .transitStudio(state)
    case .tierList(var state): state.loading.abandonInFlight(); route = .tierList(state)
    case .tierLeaderboard(var state): state.loading.abandonInFlight(); route = .tierLeaderboard(state)
    case .cvs(var state): state.loading.abandonInFlight(); route = .cvs(state)
    case .cv(var state): state.loading.abandonInFlight(); route = .cv(state)
    case .syOfficial(var state): state.loading.abandonInFlight(); route = .syOfficial(state)
    case .place(var state): state.loading.abandonInFlight(); route = .place(state)
    case .places(var state):
      state.loading.abandonInFlight()
      state.loadingMore = false
      route = .places(state)
    case .roznama(var state):
      state.prayerLoading.abandonInFlight()
      state.eventsLoading.abandonInFlight()
      route = .roznama(state)
    case .muslim(var state): state.abandonInFlight(); route = .muslim(state)
    case .prayer(var state): state.abandonInFlight(); route = .prayer(state)
    case .compass(var state):
      state.loadingShared = false
      route = .compass(state)
    case .mishwarMap(var state): state.loading.abandonInFlight(); route = .mishwarMap(state)
    case .nearbyPlaces(var state):
      if state.status == .locating || state.status == .loading {
        state.status = .idle
      }
      route = .nearbyPlaces(state)
    case .placePhotos(var state):
      state.loading.abandonInFlight()
      state.loadingMore = false
      route = .placePhotos(state)
    case .guides(var state): state.loading.abandonInFlight(); route = .guides(state)
    case .hotels(var state): state.loading.abandonInFlight(); route = .hotels(state)
    case .hotel(var state): state.loading.abandonInFlight(); route = .hotel(state)
    case .abroad(var state): state.loading.abandonInFlight(); route = .abroad(state)
    case .abroadCountry(var state): state.loading.abandonInFlight(); route = .abroadCountry(state)
    case .sites(var state): state.loading.abandonInFlight(); route = .sites(state)
    case .site(var state): state.loading.abandonInFlight(); route = .site(state)
    case .contributors(var state):
      state.loading.abandonInFlight()
      state.loadingMore = false
      route = .contributors(state)
    case .contributor(var state): state.loading.abandonInFlight(); route = .contributor(state)
    case .cvMovements(var state): state.loading.abandonInFlight(); route = .cvMovements(state)
    case .atlas(var state): state.loading.abandonInFlight(); route = .atlas(state)
    case .fakeNews, .priorities, .justice, .currency, .syId, .quran:
      // Their only request (refreshed content) is asked again when they appear.
      break
    case .houseMember, .officialAccount, .document:
      // Shown from data the list already had, or shipped with the app: nothing to load.
      break
    case .board(var state): state.abandonInFlight(); route = .board(state)
    case .ramadan:
      // Its tables ship with the app.
      break
    case .games, .game2048, .solitaire:
      // Played on the device: nothing is requested. Solitaire's clock starts
      // again when its screen appears.
      break
    }
    return route
  }

  /// Which item a detail screen shows (`promise:9`), the same before and
  /// after it loads: how a list marks the row whose screen is beside it.
  var identity: String? {
    savedItem?.id
  }

  /// What saving this screen stores; nil for list screens.
  var savedItem: SavedItem? {
    switch self {
    case .promise(let state):
      SavedItem(kind: .promise(number: state.number), title: state.title.isEmpty ? "وعد رقم \(state.number)" : state.title, subtitle: "عداد الوعود")
    case .govApp(let state):
      SavedItem(kind: .govApp(id: state.id), title: state.name.isEmpty ? state.id : state.name, subtitle: "التطبيقات الحكومية")
    case .ministry(let state):
      SavedItem(kind: .ministry(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "وزارات سوريا")
    case .governorate(let state):
      SavedItem(kind: .governorate(id: state.id), title: state.name.isEmpty ? state.id : state.name, subtitle: "محافظات سوريا")
    case .species(let state):
      SavedItem(kind: .species(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "الحياة البرية")
    case .transitCity(let state):
      SavedItem(kind: .transitCity(id: state.cityID), title: state.nameAr.isEmpty ? state.cityID : state.nameAr, subtitle: "ترانزيت")
    case .crossing(let state):
      state.crossing.map { SavedItem(kind: .crossing($0), title: $0.nameAr, subtitle: "المنافذ الحدودية") }
    case .houseMember(let state):
      SavedItem(kind: .houseMember(state.member), title: state.member.nameAr, subtitle: "مجلس الشعب")
    case .cv(let state):
      SavedItem(kind: .official(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "السير الذاتية للمسؤولين")
    case .officialAccount(let state):
      SavedItem(kind: .officialAccount(state.account), title: state.account.nameAr, subtitle: "الحسابات الرسمية")
    case .place(let state):
      SavedItem(kind: .place(id: state.id), title: state.name.isEmpty ? "مكان رقم \(state.id)" : state.name, subtitle: "مشوار")
    case .hotel(let state):
      SavedItem(kind: .hotel(id: state.id), title: state.name.isEmpty ? "فندق رقم \(state.id)" : state.name, subtitle: "فنادق مشوار")
    case .abroadCountry(let state):
      SavedItem(kind: .abroadCountry(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "السوريون في الخارج")
    case .site(let state):
      SavedItem(kind: .site(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "دليل المواقع")
    default:
      nil
    }
  }
}
