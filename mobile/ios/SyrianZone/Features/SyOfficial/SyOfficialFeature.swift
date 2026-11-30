import ComposableArchitecture
import SwiftUI

/// الحسابات الرسمية — verified official accounts of ministries, governorates,
/// officials, embassies, universities and more (the web's /syofficial).
@Reducer
struct SyOfficialFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var accounts: OfficialAccounts?
    var loading: LoadingState = .idle
    var query: String
    var categoryID: String?

    /// `query` pre-fills the search, as the web's `/syofficial?q=` links do.
    init(query: String = "") {
      self.query = query
    }

    var categories: [OfficialAccounts.CategoriesPayloadPayload] {
      (accounts?.categories ?? []).sorted { $0.orderColumn < $1.orderColumn }
    }

    var sections: [(category: OfficialAccounts.CategoriesPayloadPayload, entities: [OfficialAccount])] {
      guard let accounts else { return [] }
      let matching = accounts.entities.filter { entity in
        (categoryID == nil || entity.category == categoryID)
          && [entity.nameAr, entity.name, entity.descriptionAr, entity.description].joined(separator: " ").matches(query)
      }
      let byCategory = Dictionary(grouping: matching, by: \.category)
      return categories.compactMap { category in
        byCategory[category.id].map { (category, $0) }
      }
    }

    func label(ofCategory id: String) -> String? {
      categories.first { $0.id == id }?.labelAr
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(OfficialAccounts)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.accounts == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let accounts):
        state.loading = .idle
        state.accounts = accounts
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    return .run { [apiClient] send in
      try await send(.loaded(apiClient.officialAccounts()))
    } catch: { _, send in
      await send(.failed)
    }
  }
}

struct SyOfficialView: View {
  @Bindable var store: StoreOf<SyOfficialFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.accounts == nil) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "الكل", selected: store.categoryID == nil) { store.categoryID = nil }
              ForEach(store.categories, id: \.id) { category in
                CategoryChip(title: category.labelAr, selected: store.categoryID == category.id) {
                  store.categoryID = store.categoryID == category.id ? nil : category.id
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .listRowInsets(EdgeInsets(top: 4, leading: 12, bottom: 4, trailing: 12))

        ForEach(store.sections, id: \.category.id) { section in
          Section("\(section.category.labelAr) (\(section.entities.count))") {
            ForEach(section.entities, id: \.id) { entity in
              NavigationLink(state: Route.State.officialAccount(
                OfficialAccountFeature.State(account: entity, categoryLabel: section.category.labelAr)
              )) {
                ItemRow(
                  title: entity.nameAr,
                  subtitle: entity.name == entity.nameAr ? nil : entity.name,
                  detail: SocialLinks.summary(entity.socials.additionalProperties),
                  imageURL: entity.image.flatMap(URL.init(string:)),
                  systemImage: "checkmark.seal"
                )
              }
            }
          }
        }
      }
      .overlay {
        if store.sections.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
    }
    .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث عن جهة أو مسؤول")
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("الحسابات الرسمية")
    .task { await store.send(.task).finish() }
  }
}

private struct CategoryChip: View {
  let title: String
  let selected: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Text(title)
        .font(.subheadline)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(selected ? Color.accentColor.opacity(0.18) : Color(.tertiarySystemFill), in: Capsule())
        .foregroundStyle(selected ? Color.accentColor : .primary)
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(selected ? .isSelected : [])
  }
}

// MARK: - Account

/// One entity and its verified accounts. Everything comes with the list.
@Reducer
struct OfficialAccountFeature: Sendable {
  @ObservableState
  struct State: Equatable {
    let account: OfficialAccount
    let categoryLabel: String?
  }

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

struct OfficialAccountView: View {
  let store: StoreOf<OfficialAccountFeature>

  var body: some View {
    let account = store.account
    List {
      Section {
        HStack(spacing: 14) {
          RemoteImage(url: account.image.flatMap(URL.init(string:)), size: 72, cornerRadius: 14, systemImage: "checkmark.seal")
          VStack(alignment: .leading, spacing: 4) {
            Text(account.nameAr).font(.title3.bold())
            if account.name != account.nameAr {
              Text(account.name).font(.footnote).foregroundStyle(.secondary)
            }
            if let category = store.categoryLabel {
              Pill(text: category)
            }
          }
        }
        .padding(.vertical, 6)
        if let description = Optional(account.descriptionAr).nonEmpty {
          Text(description)
        }
      }

      Section {
        let links = SocialLinks.ordered(account.socials.additionalProperties)
        if links.isEmpty {
          Text("لا توجد حسابات مسجّلة بعد.").foregroundStyle(.secondary)
        }
        ForEach(links, id: \.key) { link in
          if let url = URL(string: link.url) {
            Link(destination: url) {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text(SocialLinks.label(link.key))
                  Text(link.url.replacingOccurrences(of: "https://", with: ""))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .environment(\.layoutDirection, .leftToRight)
                }
              } icon: {
                Image(systemName: SocialLinks.symbol(link.key)).foregroundStyle(SocialLinks.color(link.key))
              }
            }
            .foregroundStyle(.primary)
          }
        }
      } header: {
        Text("الحسابات الموثّقة")
      } footer: {
        Text("تأكّد دائماً من الحساب الرسمي قبل التعامل مع أي جهة.")
      }
    }
    .navigationTitle(account.nameAr)
    .navigationBarTitleDisplayMode(.inline)
  }
}

/// The web's social platforms (resources/data/social-platforms.json), in its order.
enum SocialLinks {
  private static let order = [
    "website",
    "facebook",
    "facebook_secondary",
    "twitter",
    "twitter_secondary",
    "telegram",
    "telegram_secondary",
    "instagram",
    "instagram_secondary",
    "youtube",
    "linkedin",
    "whatsapp"
  ]

  static func ordered(_ socials: [String: String]) -> [(key: String, url: String)] {
    socials
      .filter { !$0.value.isEmpty }
      .sorted { (order.firstIndex(of: $0.key) ?? .max, $0.key) < (order.firstIndex(of: $1.key) ?? .max, $1.key) }
      .map { ($0.key, $0.value) }
  }

  /// "فيسبوك · تلغرام · …" for a list row.
  static func summary(_ socials: [String: String]) -> String? {
    let names = ordered(socials).map(\.key).filter { !$0.hasSuffix("_secondary") }.map(label)
    return names.isEmpty ? nil : names.joined(separator: " · ")
  }

  static func label(_ key: String) -> String {
    switch key {
    case "facebook": "فيسبوك"
    case "facebook_secondary": "فيسبوك (احتياطي)"
    case "instagram": "إنستغرام"
    case "instagram_secondary": "إنستغرام (احتياطي)"
    case "twitter": "تويتر / منصة إكس"
    case "twitter_secondary": "تويتر / منصة إكس (احتياطي)"
    case "telegram": "تلغرام"
    case "telegram_secondary": "تلغرام (احتياطي)"
    case "linkedin": "لينكد إن"
    case "youtube": "يوتيوب"
    case "whatsapp": "واتساب"
    case "website": "الموقع الرسمي"
    default: key
    }
  }

  private static func base(_ key: String) -> String {
    key.hasSuffix("_secondary") ? String(key.dropLast("_secondary".count)) : key
  }

  static func symbol(_ key: String) -> String {
    switch base(key) {
    case "facebook": "f.circle.fill"
    case "instagram": "camera.circle.fill"
    case "twitter": "x.circle.fill"
    case "telegram": "paperplane.circle.fill"
    case "linkedin": "briefcase.circle.fill"
    case "youtube": "play.circle.fill"
    case "whatsapp": "message.circle.fill"
    case "website": "globe"
    default: "link.circle.fill"
    }
  }

  static func color(_ key: String) -> Color {
    switch base(key) {
    case "facebook": Color(red: 0.094, green: 0.467, blue: 0.949)
    case "instagram": Color(red: 0.894, green: 0.251, blue: 0.373)
    case "twitter": .primary
    case "telegram": Color(red: 0.149, green: 0.647, blue: 0.894)
    case "linkedin": Color(red: 0.039, green: 0.4, blue: 0.761)
    case "youtube": .red
    case "whatsapp": Color(red: 0.145, green: 0.827, blue: 0.4)
    default: .accentColor
    }
  }
}
