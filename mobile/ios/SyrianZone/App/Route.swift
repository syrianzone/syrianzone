import ComposableArchitecture
import SwiftUI

/// Every screen that can be pushed onto a tab's navigation stack. Lists push
/// their details with `NavigationLink(state:)`, so features never reach into
/// each other. A new screen adds a case here, a line in `RouteView`, and (if
/// it has a website page) a line in `init?(url:)` and `webURL`.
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
  case tierList(TierListFeature)
  case tierLeaderboard(LeaderboardFeature)
  case compass(CompassFeature)
  case cvs(CVsFeature)
  case cv(CVDetailFeature)
  case syOfficial(SyOfficialFeature)
  case officialAccount(OfficialAccountFeature)
  case roznama(RoznamaFeature)
  case places(PlacesFeature)
  case place(PlaceDetailFeature)
}

extension Route.State: Equatable {}

// MARK: - Links

extension Route.State {
  /// The native screen for a website link (`https://syrian.zone/promises/9`)
  /// or an app link (`syrianzone://promises/9`); nil when the app has none.
  init?(url: URL) {
    var parts: [String]
    if url.scheme == "syrianzone" {
      parts = [url.host() ?? ""] + url.pathComponents.filter { $0 != "/" }
    } else if Site.isSite(url) {
      parts = url.pathComponents.filter { $0 != "/" }
    } else {
      return nil
    }
    parts = parts.filter { !$0.isEmpty }.map { $0.removingPercentEncoding ?? $0 }

    switch parts.first {
    case "promises":
      if let number = parts.dropFirst().first.flatMap(Int.init) {
        self = .promise(PromiseDetailFeature.State(number: number))
      } else {
        self = .promises(PromisesFeature.State())
      }
    case "govapps":
      if let id = parts.dropFirst().first {
        self = .govApp(GovAppDetailFeature.State(id: id))
      } else {
        self = .govApps(GovAppsFeature.State())
      }
    case "ministries":
      if let slug = parts.dropFirst().first {
        self = .ministry(MinistryDetailFeature.State(slug: slug))
      } else {
        self = .ministries(MinistriesFeature.State())
      }
    case "governorates":
      if let id = parts.dropFirst().first {
        self = .governorate(GovernorateDetailFeature.State(id: id))
      } else {
        self = .governorates(GovernoratesFeature.State())
      }
    case "wild":
      if let slug = parts.dropFirst().first {
        self = .species(SpeciesDetailFeature.State(slug: slug))
      } else {
        self = .wildlife(WildlifeFeature.State())
      }
    case "transit":
      // `/transit/city/{id}` is a city; the route and map pages fall back to it.
      if parts.count >= 3, parts[1] == "city" {
        self = .transitCity(TransitCityFeature.State(cityID: parts[2], nameAr: ""))
      } else {
        self = .transit(TransitFeature.State())
      }
    case "tierlist":
      self = parts.dropFirst().first == "leaderboard"
        ? .tierLeaderboard(LeaderboardFeature.State())
        : .tierList(TierListFeature.State())
    case "polls" where parts.count >= 2 && parts[1] == TierList.pollSlug:
      self = parts.dropFirst(2).first == "leaderboard"
        ? .tierLeaderboard(LeaderboardFeature.State())
        : .tierList(TierListFeature.State())
    case "compass":
      // `/compass/s/{id}` is a shared result.
      if parts.count >= 3, parts[1] == "s" {
        self = .compass(CompassFeature.State(sharedID: parts[2]))
      } else {
        self = .compass(CompassFeature.State())
      }
    case "govtcvs":
      // `/govtcvs/movements` has no native screen yet; it opens the list.
      if let slug = parts.dropFirst().first, slug != "movements" {
        self = .cv(CVDetailFeature.State(slug: slug))
      } else {
        self = .cvs(CVsFeature.State())
      }
    case "syofficial":
      // `/syofficial?q=<name>` is how CVs link to a person's accounts. The
      // web writes the query form-encoded, so `+` is a space.
      let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
        .queryItems?.first { $0.name == "q" }?.value?
        .replacingOccurrences(of: "+", with: " ") ?? ""
      self = .syOfficial(SyOfficialFeature.State(query: query))
    case "mishwar":
      // `/mishwar/{id}-{slug}` is a place and `/mishwar` the list. Hubs
      // (`/mishwar/{governorate}[/{category}]`) filter by governorate, which
      // the places API can't, so they stay on the website.
      let next = parts.dropFirst().first
      if let id = next.flatMap({ Int($0.prefix { $0.isNumber }) }) {
        self = .place(PlaceDetailFeature.State(id: id))
      } else if next == nil {
        self = .places(PlacesFeature.State())
      } else {
        return nil
      }
    case "roznama": self = .roznama(RoznamaFeature.State())
    case "phonebook": self = .phonebook(PhonebookFeature.State())
    // Crossing and member pages need the whole record, so their links open the list.
    case "crossings": self = .crossings(CrossingsFeature.State())
    case "house": self = .house(HouseFeature.State())
    default: return nil
    }
  }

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
    case .places: "mishwar"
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
    case .transitCity: "transit"
    case .tierLeaderboard: "tierlist"
    case .cv: "govtcvs"
    case .officialAccount: "syofficial"
    case .place: "mishwar"
    default: nil
    }
  }

  /// Whether this screen is a list whose rows open details. On a wide screen
  /// it sits in a list column beside its details, instead of being replaced
  /// by them.
  var showsDetailsBeside: Bool {
    switch self {
    case .promises, .crossings, .govApps, .wildlife, .ministries, .governorates,
         .house, .transit, .cvs, .syOfficial, .places:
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
    case .promise(var state): state.loading.abandonInFlight(); route = .promise(state)
    case .phonebook(var state): state.loading.abandonInFlight(); route = .phonebook(state)
    case .crossings(var state): state.loading.abandonInFlight(); route = .crossings(state)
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
    case .transitCity(var state): state.loading.abandonInFlight(); route = .transitCity(state)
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
    case .compass(var state):
      state.loadingShared = false
      route = .compass(state)
    case .crossing, .houseMember, .officialAccount:
      // Shown from data the list already had: nothing to load.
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
      SavedItem(kind: .crossing(state.crossing), title: state.crossing.nameAr, subtitle: "المنافذ الحدودية")
    case .houseMember(let state):
      SavedItem(kind: .houseMember(state.member), title: state.member.nameAr, subtitle: "مجلس الشعب")
    case .cv(let state):
      SavedItem(kind: .official(slug: state.slug), title: state.name.isEmpty ? state.slug : state.name, subtitle: "السير الذاتية للمسؤولين")
    case .officialAccount(let state):
      SavedItem(kind: .officialAccount(state.account), title: state.account.nameAr, subtitle: "الحسابات الرسمية")
    case .place(let state):
      SavedItem(kind: .place(id: state.id), title: state.name.isEmpty ? "مكان رقم \(state.id)" : state.name, subtitle: "مشوار")
    default:
      nil
    }
  }

  /// The same page on the website, for sharing.
  var webURL: URL? {
    let path: String? = switch self {
    case .promises: "/promises"
    case .promise(let state): "/promises/\(state.number)"
    case .phonebook: "/phonebook"
    case .crossings: "/crossings"
    case .crossing(let state): "/crossings/\(state.crossing.slug)"
    case .govApps: "/govapps"
    case .govApp(let state): "/govapps/\(state.id)"
    case .wildlife: "/wild"
    case .species(let state): "/wild/\(state.slug)"
    case .ministries: "/ministries"
    case .ministry(let state): "/ministries/\(state.slug)"
    case .governorates: "/governorates"
    case .governorate(let state): "/governorates/\(state.id)"
    case .house: "/house"
    case .houseMember: nil
    case .transit: "/transit"
    case .transitCity(let state): "/transit/city/\(state.cityID)"
    case .tierList: "/tierlist"
    case .tierLeaderboard: "/tierlist/leaderboard"
    case .compass(let state): state.sharedID.map { "/compass/s/\($0)" } ?? "/compass"
    case .cvs: "/govtcvs"
    case .cv(let state): "/govtcvs/\(state.slug)"
    case .syOfficial(let state): state.query.isEmpty ? "/syofficial" : "/syofficial?q=\(state.query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")"
    case .officialAccount(let state): "/syofficial?q=\(state.account.nameAr.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")"
    case .roznama: "/roznama"
    case .places: "/mishwar"
    // The server's canonical link carries the slug; the id alone also resolves.
    case .place(let state): state.detail?.url ?? "/mishwar/\(state.id)"
    }
    return path.flatMap(Site.url)
  }
}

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
    case .tierList(let store): TierListView(store: store)
    case .tierLeaderboard(let store): LeaderboardView(store: store)
    case .compass(let store): CompassView(store: store)
    case .cvs(let store): CVsView(store: store)
    case .cv(let store): CVDetailView(store: store)
    case .syOfficial(let store): SyOfficialView(store: store)
    case .officialAccount(let store): OfficialAccountView(store: store)
    case .roznama(let store): RoznamaView(store: store)
    case .places(let store): PlacesView(store: store)
    case .place(let store): PlaceDetailView(store: store)
    }
  }
}

/// Every screen's toolbar: pin the section or save the item, and share the
/// website link, the same everywhere.
private struct RouteActions: View {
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
