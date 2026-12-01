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
      if parts.dropFirst().first == "movements" {
        self = .cvMovements(CVMovementsFeature.State())
      } else if let slug = parts.dropFirst().first {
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
      // `/mishwar/{id}-{slug}` is a place and `/mishwar` the list; a hub
      // (`/mishwar/{governorate}[/{category}]`) is the list filtered.
      let next = parts.dropFirst().first
      if let id = next.flatMap({ Int($0.prefix { $0.isNumber }) }) {
        self = .place(PlaceDetailFeature.State(id: id))
      } else if let next {
        guard let governorate = SyrianGovernorate(rawValue: next) else { return nil }
        let category = parts.dropFirst(2).first.flatMap(PlaceCategory.init(rawValue:))
        self = .places(PlacesFeature.State(category: category, governorate: governorate))
      } else {
        self = .places(PlacesFeature.State())
      }
    case "abroad":
      if let slug = parts.dropFirst().first {
        self = .abroadCountry(AbroadCountryFeature.State(slug: slug))
      } else {
        self = .abroad(AbroadFeature.State())
      }
    case "sites":
      if let slug = parts.dropFirst().first {
        self = .site(SiteDetailFeature.State(slug: slug))
      } else {
        self = .sites(SitesFeature.State())
      }
    case "syrian-contributors":
      self = .contributors(ContributorsFeature.State())
    case "games" where parts.dropFirst().first == "fakenews", "fakenews":
      self = .fakeNews(FakeNewsFeature.State())
    case "priorities":
      // `?state=` is a plan someone shared from the web or the app.
      let state = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "state" }?.value
      self = .priorities(PrioritiesFeature.State(sharedState: state))
    case "justice":
      self = .justice(JusticeFeature.State())
    case "currency":
      self = .currency(CurrencyFeature.State())
    case "atlas", "population":
      self = .atlas(AtlasFeature.State())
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
    case .abroad: "abroad"
    case .sites: "sites"
    case .contributors: "contributors"
    case .atlas: "atlas"
    case .fakeNews: "fakenews"
    case .priorities: "priorities"
    case .justice: "justice"
    case .currency: "currency"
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
    case .place, .mishwarMap, .nearbyPlaces, .placePhotos, .guides, .hotels, .hotel: "mishwar"
    case .abroadCountry: "abroad"
    case .site: "sites"
    case .contributor: "contributors"
    case .cvMovements: "govtcvs"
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
    case .fakeNews, .priorities, .justice, .currency:
      // Their only request (refreshed content) is asked again when they appear.
      break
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
    // The server's canonical link carries the slug; the id alone also resolves.
    case .place(let state): state.detail?.url ?? "/mishwar/\(state.id)"
    case .places(let state):
      state.query.governorate.map { "/mishwar/\($0.rawValue)" + (state.query.category.map { "/\($0.rawValue)" } ?? "") } ?? "/mishwar"
    case .mishwarMap, .nearbyPlaces, .placePhotos, .guides, .hotels, .hotel: "/mishwar"
    case .abroad: "/abroad"
    case .abroadCountry(let state): state.isGlobal ? "/abroad" : "/abroad/\(state.slug)"
    case .sites: "/sites"
    case .site: "/sites"
    case .contributors, .contributor: "/syrian-contributors"
    case .cvMovements: "/govtcvs/movements"
    case .atlas: "/atlas"
    case .fakeNews: "/games/fakenews"
    case .priorities(let state): state.data.shareURL(for: state.current).absoluteString
    case .justice: "/justice"
    case .currency: "/currency"
    }
    return path.flatMap(Site.url)
  }
}
