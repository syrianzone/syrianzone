import ComposableArchitecture
import SwiftUI

// MARK: - Storage

extension SharedKey where Self == FileStorageKey<[String]?>.Default {
  /// Pinned section ids, in the person's order. `nil` until they first change
  /// it, so first-launch defaults can follow the server's navigation.
  static var favoriteSectionIDs: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "favorite-sections.json")), default: nil]
  }
}

extension SharedKey where Self == FileStorageKey<[String]>.Default {
  /// The most recently opened section ids, newest first.
  static var recentSectionIDs: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "recent-sections.json")), default: []]
  }
}

extension SharedKey where Self == FileStorageKey<[SavedItem]>.Default {
  /// Saved items (a promise, a crossing, a phone number…), newest first.
  static var savedItems: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "saved-items.json")), default: []]
  }
}

enum Recents {
  static let limit = 4

  /// Moves `id` to the front of the recents, keeping the list short.
  static func record(_ id: String, in recents: inout [String]) {
    recents.removeAll { $0 == id }
    recents.insert(id, at: 0)
    recents = Array(recents.prefix(limit))
  }
}

// MARK: - Saved items

/// Something inside a section the person saved for quick access. It stores
/// what its screen needs to open again without a lookup: an id for screens
/// that load their own data, the whole record for screens that don't.
struct SavedItem: Codable, Equatable, Identifiable, Sendable {
  enum Kind: Codable, Equatable, Sendable {
    case promise(number: Int)
    case govApp(id: String)
    case ministry(slug: String)
    case governorate(id: String)
    case species(slug: String)
    case transitCity(id: String)
    case crossing(Crossing)
    case houseMember(HouseMember)
    case phone(PhonebookEntry)
    case official(slug: String)
    case officialAccount(OfficialAccount)
    case place(id: Int)
    case hotel(id: Int)
    case abroadCountry(slug: String)
    case site(slug: String)
  }

  var kind: Kind
  var title: String
  var subtitle: String?

  /// Stable across saves, so saving the same thing twice is a no-op.
  var id: String {
    switch kind {
    case .promise(let number): "promise:\(number)"
    case .govApp(let id): "govapp:\(id)"
    case .ministry(let slug): "ministry:\(slug)"
    case .governorate(let id): "governorate:\(id)"
    case .species(let slug): "species:\(slug)"
    case .transitCity(let id): "transit:\(id)"
    case .crossing(let crossing): "crossing:\(crossing.slug)"
    case .houseMember(let member): "house:\(member.memberNumber ?? member.nameAr)"
    case .phone(let entry): "phone:\(entry.id)"
    case .official(let slug): "cv:\(slug)"
    case .officialAccount(let account): "account:\(account.id)"
    case .place(let id): "place:\(id)"
    case .hotel(let id): "hotel:\(id)"
    case .abroadCountry(let slug): "abroad:\(slug)"
    case .site(let slug): "site:\(slug)"
    }
  }

  /// The screen to push, or nil for items acted on directly (a phone number).
  var route: Route.State? {
    switch kind {
    case .promise(let number): .promise(PromiseDetailFeature.State(number: number, title: title))
    case .govApp(let id): .govApp(GovAppDetailFeature.State(id: id, name: title))
    case .ministry(let slug): .ministry(MinistryDetailFeature.State(slug: slug, name: title))
    case .governorate(let id): .governorate(GovernorateDetailFeature.State(id: id, name: title))
    case .species(let slug): .species(SpeciesDetailFeature.State(slug: slug, name: title))
    case .transitCity(let id): .transitCity(TransitCityFeature.State(cityID: id, nameAr: title))
    case .crossing(let crossing): .crossing(CrossingDetailFeature.State(crossing: crossing))
    case .houseMember(let member): .houseMember(HouseMemberFeature.State(member: member))
    case .phone: nil
    case .official(let slug): .cv(CVDetailFeature.State(slug: slug, name: title))
    case .officialAccount(let account): .officialAccount(OfficialAccountFeature.State(account: account, categoryLabel: nil))
    case .place(let id): .place(PlaceDetailFeature.State(id: id, name: title))
    case .hotel(let id): .hotel(HotelDetailFeature.State(id: id, name: title))
    case .abroadCountry(let slug): .abroadCountry(AbroadCountryFeature.State(slug: slug, name: title))
    case .site(let slug): .site(SiteDetailFeature.State(slug: slug, name: title))
    }
  }

  var systemImage: String {
    switch kind {
    case .promise: "checklist"
    case .govApp: "apps.iphone"
    case .ministry: "building.columns.fill"
    case .governorate: "map"
    case .species: "pawprint.fill"
    case .transitCity: "bus.fill"
    case .crossing: "road.lanes"
    case .houseMember: "person.fill"
    case .phone(let entry): entry.isWhatsapp ? "message.fill" : "phone.fill"
    case .official: "person.text.rectangle.fill"
    case .officialAccount: "checkmark.seal.fill"
    case .place: "mappin.and.ellipse"
    case .hotel: "bed.double.fill"
    case .abroadCountry: "globe.europe.africa.fill"
    case .site: "globe"
    }
  }
}

// MARK: - Buttons

/// Pins or unpins a section. Lives in the section screen's toolbar and in
/// context menus; it reads and writes the shared favorites directly.
struct FavoriteSectionButton: View {
  let sectionID: String
  @Shared(.favoriteSectionIDs) private var favoriteIDs
  @Shared(.siteNavigation) private var navigation

  var body: some View {
    let current = favoriteIDs ?? SectionCatalog(navigation: navigation).defaultFavoriteIDs
    let isFavorite = current.contains(sectionID)
    Button {
      $favoriteIDs.withLock { ids in
        var updated = ids ?? current
        if isFavorite {
          updated.removeAll { $0 == sectionID }
        } else {
          updated.append(sectionID)
        }
        ids = updated
      }
    } label: {
      Label(isFavorite ? "إزالة من المفضلة" : "أضف إلى المفضلة", systemImage: isFavorite ? "star.fill" : "star")
    }
    .sensoryFeedback(.selection, trigger: isFavorite)
  }
}

/// Saves or unsaves an item.
struct SaveItemButton: View {
  let item: SavedItem
  /// The item as it is when tapped. A screen's title often arrives after the
  /// toolbar last rendered; reading it at tap time saves the real title.
  var latest: (() -> SavedItem?)?
  @Shared(.savedItems) private var savedItems
  @Shared(.account) private var account
  @Dependency(\.accountClient) private var accountClient

  var body: some View {
    let isSaved = savedItems.contains { $0.id == item.id }
    Button {
      let current = latest?() ?? item
      $savedItems.withLock { items in
        if isSaved {
          items.removeAll { $0.id == item.id }
        } else {
          items.insert(current, at: 0)
        }
      }
      // A Mishwar place is also saved on the account, as on the website. If
      // this fails (offline), the next sync uploads a save; an unsave made
      // offline comes back from the account.
      if account != nil, case .place(let id) = item.kind {
        Task { [accountClient, saved = !isSaved] in
          try? await accountClient.setPlaceSaved(id, saved)
        }
      }
    } label: {
      Label(isSaved ? "إزالة من المحفوظات" : "احفظ", systemImage: isSaved ? "bookmark.fill" : "bookmark")
    }
    .sensoryFeedback(.selection, trigger: isSaved)
  }
}
