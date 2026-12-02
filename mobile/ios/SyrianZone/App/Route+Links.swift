import ComposableArchitecture
import Foundation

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
      } else if parts.dropFirst().first == "stats" {
        // The statistics page has no native screen yet: its links open the website.
        return nil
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
      // (`/mishwar/{governorate}[/{category}]`) is the list filtered. The
      // map page's query names a place, a guide, the photo wall, the form
      // at a point, or a governorate to frame.
      let next = parts.dropFirst().first
      let target = next == nil ? MishwarLinkTarget(query: URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []) : nil
      if let id = next.flatMap({ Int($0.prefix { $0.isNumber }) }) {
        self = .place(PlaceDetailFeature.State(id: id))
      } else if let next {
        guard let governorate = SyrianGovernorate(rawValue: next) else { return nil }
        let category = parts.dropFirst(2).first.flatMap(PlaceCategory.init(rawValue:))
        self = .places(PlacesFeature.State(category: category, governorate: governorate))
      } else {
        switch target {
        case .place(let id): self = .place(PlaceDetailFeature.State(id: id))
        case .adding(let point): self = .addPlace(AddPlaceFeature.State(point: point))
        case .guide(let id): self = .places(PlacesFeature.State(guide: id))
        case .photos: self = .placePhotos(PlacePhotosFeature.State())
        case .governorate(let id):
          // An unknown governorate shows the whole map, as on the website.
          self = .mishwarMap(MishwarMapFeature.State(focus: SyrianGovernorate(rawValue: id).map { .governorate($0) }))
        case nil: self = .places(PlacesFeature.State())
        }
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
    case "crossings":
      // `/crossings?c=17` is the website's link to a crossing on its map.
      if let slug = parts.dropFirst().first {
        self = .crossing(CrossingDetailFeature.State(slug: slug))
      } else {
        let number = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "c" }?.value.flatMap(Int.init)
        self = .crossings(CrossingsFeature.State(linkedNumber: number))
      }
    case "roznama": self = .roznama(RoznamaFeature.State())
    case "phonebook": self = .phonebook(PhonebookFeature.State())
    // Member pages need the whole record, so their links open the list.
    case "house": self = .house(HouseFeature.State())
    case "about": self = .document(DocumentFeature.State(page: .about))
    case "privacy": self = .document(DocumentFeature.State(page: .privacy))
    case "terms": self = .document(DocumentFeature.State(page: .terms))
    case "stats": self = .document(DocumentFeature.State(page: .stats))
    default: return nil
    }
  }

  /// The same page on the website, for sharing.
  var webURL: URL? {
    let path: String? = switch self {
    case .promises: "/promises"
    case .promise(let state): "/promises/\(state.number)"
    case .phonebook: "/phonebook"
    case .crossings: "/crossings"
    case .crossing(let state): "/crossings/\(state.slug)"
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
      if let guide = state.query.guide {
        "/mishwar?guide=\(guide)"
      } else {
        state.query.governorate.map { "/mishwar/\($0.rawValue)" + (state.query.category.map { "/\($0.rawValue)" } ?? "") } ?? "/mishwar"
      }
    case .mishwarMap(let state):
      switch state.focus {
      case .governorate(let governorate): "/mishwar?gov=\(governorate.rawValue)"
      case .place(let id, _): "/mishwar?place=\(id)"
      case .point, nil: "/mishwar"
      }
    case .placePhotos: "/mishwar?view=grid"
    case .addPlace(let state): state.point.map { "/mishwar?add_lat=\($0.lat)&add_lng=\($0.lng)" } ?? "/mishwar"
    case .nearbyPlaces, .guides, .hotels, .hotel: "/mishwar"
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
    case .document(let state): "/\(state.page.rawValue)"
    }
    return path.flatMap(Site.url)
  }
}
