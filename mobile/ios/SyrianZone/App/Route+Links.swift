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
      } else if parts.count > 1 {
        // `/promises/suggest`: a form the app sends people to the website for.
        return nil
      } else {
        // The query is the website's filters. `view=charts` is the app's
        // own: the website keeps that choice in the browser.
        let view = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "view" }?.value
        self = .promises(PromisesFeature.State(filter: PromiseFilter(link: url), showsCharts: view == "charts"))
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
      // `/transit/city/{id}` is a city and `?route={id}` one of its routes. The
      // website redirects its old `/route/{id}` and `/map` pages to these.
      // `/transit/studio` takes `?city=` and `?edit=`. Other pages (admin)
      // open on the web.
      if parts.count >= 3, parts[1] == "city" {
        let routeID: String? = parts.count >= 5 && parts[3] == "route"
          ? parts[4]
          : URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "route" }?.value
        if let routeID = routeID.nonEmpty {
          self = .transitRoute(TransitRouteFeature.State(cityID: parts[2], routeID: routeID))
        } else {
          self = .transitCity(TransitCityFeature.State(cityID: parts[2], nameAr: ""))
        }
      } else if parts.count == 2, parts[1] == "studio" {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        #if DEBUG
        // Screenshots: the editor with a sample draft, which CI shows signed out.
        let sample = items.contains { $0.name == "sample" }
        #else
        let sample = false
        #endif
        self = .transitStudio(TransitStudioFeature.State(
          city: items.first { $0.name == "city" }?.value.nonEmpty,
          edit: items.first { $0.name == "edit" }?.value.nonEmpty,
          sample: sample
        ))
      } else if parts.count == 1 || parts[1] == "city" {
        self = .transit(TransitFeature.State())
      } else {
        return nil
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
    case "games":
      // A game the app does not have yet opens on the website.
      switch parts.dropFirst().first {
      case nil: self = .games(GamesFeature.State())
      case "2048": self = .game2048(Game2048Feature.State())
      // `solitare` is the website's spelling. It redirects the other one.
      case "solitare", "solitaire": self = .solitaire(SolitaireFeature.State())
      case "fakenews": self = .fakeNews(FakeNewsFeature.State())
      default: return nil
      }
    case "fakenews":
      self = .fakeNews(FakeNewsFeature.State())
    case "priorities":
      // `?state=` is a plan someone shared from the web or the app.
      let state = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "state" }?.value
      self = .priorities(PrioritiesFeature.State(sharedState: state))
    case "justice":
      self = .justice(JusticeFeature.State())
    case "currency":
      self = .currency(CurrencyFeature.State())
    case "syid":
      // `/syid/logo` and `/syid/flag` are pages; anything else under it is a
      // file. `#fonts` opens the page on that part.
      guard parts.count <= 2, let page = SyIdFeature.Page(rawValue: parts.dropFirst().first ?? "") else { return nil }
      self = .syId(SyIdFeature.State(page: page, anchor: url.fragment.map(SyIdFeature.anchor(for:))))
    case "muslim" where parts.dropFirst().first == "quran":
      // The website keeps the reader's place in a store, not in its link.
      // `?page=42`, `?ayah=2:255`, `?show=juz` and `?focus` are the app's own.
      let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
      let place = items?.first { $0.name == "ayah" || $0.name == "page" }?.value.flatMap(Mushaf.shared.place(for:))
      let index = items?.first { $0.name == "show" }?.value.flatMap(QuranIndexTab.init(rawValue:))
      self = .quran(QuranFeature.State(place: place, index: index, isFocused: items?.contains { $0.name == "focus" } == true))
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
    case "board": self = .board(BoardFeature.State())
    case "muslim":
      // `/muslim/prayer/{city}` and `/muslim/ramadan/{city}` are a
      // governorate's pages. A tool without a native screen yet
      // (`/muslim/quran`) stays a web page.
      switch parts.dropFirst().first {
      case nil: self = .muslim(PrayerFeature.State())
      case "prayer", "ramadan":
        var city: SyrianGovernorate?
        if parts.count > 2 {
          guard let named = SyrianGovernorate(rawValue: parts[2]) else { return nil }
          city = named
        }
        self = parts[1] == "prayer" ? .prayer(PrayerFeature.State(city: city)) : .ramadan(RamadanFeature.State(city: city))
      default: return nil
      }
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
    case .promises(let state): state.filter.path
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
    case .transitRoute(let state): "/transit/city/\(state.cityID)?route=\(state.routeID)"
    case .transitStudio(let state):
      "/transit/studio" + (state.linkedEdit.map { "?edit=\($0)" } ?? state.linkedCity.map { "?city=\($0)" } ?? "")
    case .tierList: "/tierlist"
    case .tierLeaderboard: "/tierlist/leaderboard"
    case .compass(let state): state.sharedID.map { "/compass/s/\($0)" } ?? "/compass"
    case .cvs: "/govtcvs"
    case .cv(let state): "/govtcvs/\(state.slug)"
    case .syOfficial(let state): state.query.isEmpty ? "/syofficial" : "/syofficial?q=\(state.query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")"
    case .officialAccount(let state): "/syofficial?q=\(state.account.nameAr.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")"
    case .roznama: "/roznama"
    case .muslim: "/muslim"
    case .prayer(let state): "/muslim/prayer/\(state.governorate.rawValue)"
    case .ramadan(let state): "/muslim/ramadan/\(state.governorate.rawValue)"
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
    case .document(let state): "/\(state.page.rawValue)"
    case .board: "/board"
    case .syId(let state): state.page == .identity ? "/syid" : "/syid/\(state.page.rawValue)"
    case .games: "/games"
    case .game2048: "/games/2048"
    case .solitaire: "/games/solitare"
    case .quran: "/muslim/quran"
    }
    return path.flatMap(Site.url)
  }
}
