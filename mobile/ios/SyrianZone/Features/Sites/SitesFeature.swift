import ComposableArchitecture
import SwiftUI

/// المواقع السورية: Syrian websites, platforms and digital initiatives by
/// type, searchable, in a grid or a list (the web's /sites).
@Reducer
struct SitesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var sites: [SiteEntry] = []
    var loading: LoadingState = .idle
    var query = ""
    var category: String?
    var tag: String?
    /// The website opens on its grid; the list is the other view.
    var showsGrid = true

    var categories: [String] {
      SiteRules.types(sites.map(\.category))
    }

    var tags: [String] {
      SiteRules.tags(sites.flatMap(\.tags))
    }

    var matching: [SiteEntry] {
      let filter = SiteFilter(query: query, type: category, tag: tag)
      return sites.filter { filter.admits(text: $0.searchText, type: $0.category, tags: $0.tags) }
    }
  }

  static let cacheKey = "sites"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case categorySelected(String?)
    case layoutToggled
    case clearTapped
    case loaded([SiteEntry])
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
        guard state.sites.isEmpty, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .categorySelected(let category):
        state.category = category
        return .none

      case .layoutToggled:
        state.showsGrid.toggle()
        return .none

      case .clearTapped:
        state.query = ""
        state.category = nil
        state.tag = nil
        return .none

      case .loaded(let sites):
        state.loading = .idle
        state.sites = sites.sorted { $0.sortOrder < $1.sortOrder }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(Self.cacheKey, policy: .daily, force: force, fetch: apiClient.sites) { .loaded($0) } failed: { .failed }
  }
}

extension SiteEntry {
  /// `example.sy`, without the scheme or `www.`.
  var host: String {
    let host = URL(string: url)?.host() ?? url
    return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
  }

  var searchText: String {
    SiteRules.searchText(name: name, description: description, url: url, tags: tags)
  }
}

// MARK: - View

struct SitesView: View {
  @Bindable var store: StoreOf<SitesFeature>
  @Environment(\.openWebPage) private var openWebPage
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.sites.isEmpty) {
      store.send(.refresh)
    } content: {
      Group {
        if store.showsGrid {
          grid
        } else {
          list
        }
      }
      .sensoryFeedback(.selection, trigger: store.category)
      .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث في المواقع السورية")
      .refreshable { await store.send(.refresh).finish() }
      .toolbar {
        ToolbarItem(placement: .primaryAction) {
          Button(
            store.showsGrid ? "عرض القائمة" : "عرض الشبكة",
            systemImage: store.showsGrid ? "list.bullet" : "square.grid.2x2"
          ) {
            store.send(.layoutToggled)
          }
        }
      }
    }
    .navigationTitle("المواقع السورية")
    .freshness(SitesFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }

  private var list: some View {
    List {
      Section {
        filters
      }
      .chipRowSection()

      Section {
        if store.matching.isEmpty {
          noResults
        }
        ForEach(store.matching, id: \.id) { site in
          RouteLink(state: .site(SiteDetailFeature.State(site: site))) {
            SiteRow(site: site)
          }
          .swipeActions {
            if let url = SiteRules.safeURL(site.url) {
              Button("زيارة", systemImage: "safari") { openWebPage(url) }
                .tint(.blue)
            }
          }
        }
      } header: {
        if !store.matching.isEmpty {
          Text(SiteRules.total(store.matching.count))
        }
      }

      Section {
        suggestButton
      } footer: {
        about
      }
    }
  }

  private var grid: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 12) {
        filters
          .chipRowBleed(16)
        if store.matching.isEmpty {
          noResults
        } else {
          Text(SiteRules.total(store.matching.count))
            .font(.footnote)
            .foregroundStyle(.secondary)
          // One column when the text is very large, so a name is not cut.
          let column = GridItem(dynamicTypeSize.isAccessibilitySize ? .flexible() : .adaptive(minimum: 150), spacing: 12)
          LazyVGrid(columns: [column], spacing: 12) {
            ForEach(store.matching, id: \.id) { site in
              RouteLink(state: .site(SiteDetailFeature.State(site: site))) {
                SiteCard(site: site)
              }
              .buttonStyle(.plain)
            }
          }
        }
        suggestButton
          .buttonStyle(.bordered)
          .controlSize(.large)
          .frame(maxWidth: .infinity)
          .padding(.top, 8)
        about
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
      .padding(16)
    }
    .background(Color(.systemGroupedBackground))
  }

  /// The type chips, and the tag menu when the sites carry tags.
  private var filters: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        CategoryChip(title: "الكل", selected: store.category == nil) {
          store.send(.categorySelected(nil))
        }
        ForEach(store.categories, id: \.self) { category in
          CategoryChip(title: SiteRules.typeName(category), selected: store.category == category) {
            store.send(.categorySelected(store.category == category ? nil : category))
          }
        }
        if !store.tags.isEmpty {
          Menu {
            Picker("الوسوم", selection: $store.tag) {
              Text("كل الوسوم").tag(String?.none)
              ForEach(store.tags, id: \.self) { tag in
                Text(tag).tag(Optional(tag))
              }
            }
          } label: {
            Label(store.tag ?? "الوسوم", systemImage: "tag")
              .font(.subheadline)
              .padding(.horizontal, 12)
              .padding(.vertical, 6)
              .background(store.tag == nil ? Color(.tertiarySystemFill) : Color.accentColor.opacity(0.18), in: Capsule())
              .foregroundStyle(store.tag == nil ? Color.primary : Color.accentColor)
              // A 44 point tap area around the smaller capsule.
              .frame(minHeight: 44)
              .contentShape(.rect)
          }
        }
      }
      .padding(.vertical, 4)
    }
  }

  /// In place of the sites, not over them: the add-site button and the
  /// about text stay below it.
  private var noResults: some View {
    ContentUnavailableView {
      Label("لا توجد مواقع مطابقة", systemImage: "magnifyingglass")
    } description: {
      Text("جرّب تعديل كلمات البحث أو خيارات التصفية.")
    } actions: {
      Button("مسح التصفية") { store.send(.clearTapped) }
        .buttonStyle(.bordered)
        .controlSize(.large)
    }
  }

  @ViewBuilder
  private var suggestButton: some View {
    if let url = Site.url("/sites?suggest=1") {
      // Safari's view: the form needs the website's Google sign-in, which
      // Google refuses inside the app's own web view.
      Button("إضافة موقع", systemImage: "plus.bubble") { openWebPage(url, style: .safariController) }
    }
  }

  private var about: some View {
    Text("دليل شامل للمواقع السورية في مختلف المجالات، يهدف إلى تسهيل الوصول إلى المحتوى السوري الرقمي.")
  }
}

/// A site's icon on a light tile, as the website frames it, so a dark logo
/// stays visible in dark mode.
struct SiteIcon: View {
  let site: SiteEntry
  var size: CGFloat = 44

  var body: some View {
    RemoteImage(url: SiteRules.iconURL(iconUrl: site.iconUrl, url: site.url), size: size * 0.64, cornerRadius: 4, systemImage: "globe")
      // Light greys for the placeholder globe, which dark mode would draw
      // near white on the white tile.
      .environment(\.colorScheme, .light)
      .frame(width: size, height: size)
      .background(.white, in: RoundedRectangle(cornerRadius: size * 0.22, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: size * 0.22, style: .continuous)
          .strokeBorder(Color(.separator), lineWidth: 0.5)
      }
  }
}

private struct SiteRow: View {
  let site: SiteEntry

  var body: some View {
    HStack(spacing: 12) {
      SiteIcon(site: site)
      VStack(alignment: .leading, spacing: 2) {
        Text(site.name).font(.body.weight(.medium)).lineLimit(2)
        Text(site.host).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
        if let description = site.description.nonEmpty {
          Text(description).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
      }
    }
    .accessibilityElement(children: .combine)
  }
}

private struct SiteCard: View {
  let site: SiteEntry

  var body: some View {
    VStack(spacing: 8) {
      SiteIcon(site: site, size: 56)
      Text(site.name)
        .font(.subheadline.weight(.semibold))
        .lineLimit(2)
      if let type = site.category.nonEmpty {
        Pill(text: SiteRules.typeName(type))
      }
      if !site.tags.isEmpty {
        Text(site.tags.prefix(3).joined(separator: " · "))
          .font(.caption2)
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      if let description = site.description.nonEmpty {
        Text(description)
          .font(.caption)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .padding(12)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}
