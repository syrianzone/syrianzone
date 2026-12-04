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

    var sections: [(category: OfficialAccounts.CategoriesPayloadPayload, entries: [OfficialAccount])] {
      OfficialDirectory.grouped(accounts?.entities ?? [], in: categories, id: \.id, categoryID: categoryID, query: query)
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
        return load(&state, force: true)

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

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("syofficial", policy: .daily, force: force) { [apiClient] () async throws -> OfficialAccounts in
      let accounts = try await apiClient.officialAccounts()
      // An empty directory is a server that is not ready yet. Keep no copy
      // of it, so the screen offers a retry and the next visit asks again.
      guard !accounts.entities.isEmpty else { throw URLError(.zeroByteResource) }
      return accounts
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

extension OfficialAccount: OfficialDirectoryEntry {}
extension Ministry: OfficialMinistry {}

struct SyOfficialView: View {
  @Bindable var store: StoreOf<SyOfficialFeature>

  var body: some View {
    let sections = store.sections
    let isFiltered = OfficialDirectory.isFiltered(query: store.query, categoryID: store.categoryID)
    LoadingContainer(
      state: store.loading,
      isEmpty: store.accounts?.entities.isEmpty ?? true,
      emptyTitle: "لا توجد حسابات رسمية بعد"
    ) {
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
        } footer: {
          if !sections.isEmpty {
            Text("عرض \(sections.reduce(0) { $0 + $1.entries.count }) حساب رسمي")
          }
        }
        .chipRowSection()

        // The website always shows these. While a search or a category is
        // on, they come after the results.
        if !isFiltered {
          directoryLinks
        }

        if sections.isEmpty {
          ContentUnavailableView {
            Label("لا توجد حسابات رسمية مطابقة", systemImage: "magnifyingglass")
          } description: {
            Text("جرّب تعديل كلمات البحث أو خيارات التصفية.")
          } actions: {
            Button("مسح التصفية") {
              store.query = ""
              store.categoryID = nil
            }
            .buttonStyle(.bordered)
          }
          .listRowBackground(Color.clear)
        }

        ForEach(sections, id: \.category.id) { section in
          Section("\(section.category.labelAr) (\(section.entries.count))") {
            ForEach(section.entries, id: \.id) { entity in
              RouteLink(state: Route.State.officialAccount(
                OfficialAccountFeature.State(account: entity, categoryLabel: section.category.labelAr)
              )) {
                ItemRow(
                  title: entity.nameAr,
                  subtitle: entity.summary,
                  detail: SocialLinks.summary(entity.socials.additionalProperties),
                  imageURL: Site.url(entity.image),
                  systemImage: "checkmark.seal"
                )
              }
            }
          }
        }

        if isFiltered {
          directoryLinks
        }
      }
    }
    .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث في الحسابات الرسمية بالاسم أو الوصف…")
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("الحسابات الرسمية")
    .freshness("syofficial")
    .task { await store.send(.task).finish() }
  }

  private var directoryLinks: some View {
    Section {
      MinistriesLink()
      OfficialLists()
    }
  }
}

/// The web's banner to the ministries directory, above the accounts.
private struct MinistriesLink: View {
  var body: some View {
    if let url = Site.url("/ministries") {
      Link(destination: url) {
        HStack(spacing: 12) {
          Image(systemName: "building.columns.fill")
            .font(.title3)
            .legibleTint()
            .frame(width: 44, height: 44)
            .background(.tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 4) {
            Text("وزارات سوريا والخط الزمني للحكومة").font(.headline)
            Text("تصفّح التشكيل الوزاري الحالي، تسلسل الوزراء عبر أربع مراحل حكومية بين 2024 و2026، مسارات الدمج والفصل، وملف كل وزارة وحساباتها الرسمية.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
          Spacer(minLength: 0)
          Image(systemName: "chevron.forward")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.tertiary)
            .accessibilityHidden(true)
        }
        .padding(.vertical, 4)
      }
      .foregroundStyle(.primary)
    }
  }
}

/// The web's lists that follow every official account at once.
private struct OfficialLists: View {
  @Environment(\.openURL) private var openURL

  private static let lists = [
    (title: "قائمة X", label: "قائمة الحسابات الرسمية على منصة إكس", symbol: "list.bullet", url: "https://x.com/i/lists/1906101934660174006"),
    (title: "تلغرام", label: "قائمة القنوات الرسمية على تلغرام", symbol: "paperplane.fill", url: "https://t.me/addlist/fKrhEy2yNeEwODQ0")
  ]

  var body: some View {
    HStack(spacing: 8) {
      ForEach(Self.lists, id: \.url) { list in
        Button {
          if let url = URL(string: list.url) {
            openURL(url)
          }
        } label: {
          Label(list.title, systemImage: list.symbol).frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .accessibilityLabel(list.label)
      }
    }
  }
}

// MARK: - Account

/// One entity and its verified accounts, which come with the list, and the
/// link to its ministry's profile, as on the website's card.
@Reducer
struct OfficialAccountFeature: Sendable {
  @Dependency(\.apiClient) private var apiClient

  @ObservableState
  struct State: Equatable {
    let account: OfficialAccount
    let categoryLabel: String?
    var ministry: Ministry?
  }

  enum Action {
    case task
    case ministriesLoaded(MinistriesIndex)
    case ministriesFailed
  }

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.ministry == nil else { return .none }
        // The ministries directory's own saved copy, so this rarely asks the server.
        return .cached("ministries", policy: .daily) { [apiClient] in
          try await apiClient.ministries()
        } loaded: {
          .ministriesLoaded($0)
        } failed: {
          .ministriesFailed
        }

      case .ministriesLoaded(let index):
        state.ministry = OfficialDirectory.ministry(of: state.account.id, in: index.allMinistries)
        return .none

      case .ministriesFailed:
        // The screen shows the accounts without the ministry link.
        return .none
      }
    }
  }
}

struct OfficialAccountView: View {
  let store: StoreOf<OfficialAccountFeature>

  var body: some View {
    let account = store.account
    List {
      Section {
        HStack(spacing: 14) {
          RemoteImage(url: Site.url(account.image), size: 72, cornerRadius: 14, systemImage: "checkmark.seal")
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
        if let description = account.summary {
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

      if let ministry = store.ministry {
        Section {
          NavigationLink(state: Route.State.ministry(MinistryDetailFeature.State(slug: ministry.slug, name: ministry.nameAr))) {
            Label("ملف الجهة", systemImage: "building.columns")
          }
          .accessibilityLabel("ملف \(account.nameAr)")
        }
      }
    }
    .navigationTitle(account.nameAr)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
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
