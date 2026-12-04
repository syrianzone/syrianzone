import ComposableArchitecture
import SwiftUI

/// البحث — one search across sections (on device) and the site's content
/// (`/api/v1/search/global`): transit routes, places, phone numbers, official
/// accounts, government apps and officials' CVs.
@Reducer
struct SearchFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.continuousClock) private var clock
  @Dependency(\.uuid) private var uuid

  private enum CancelID { case search }

  /// Queries shorter than this match sections only; the server isn't asked.
  static let minimumQueryLength = 2

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// On a wide window: the result chosen, shown beside the results.
    var detail: RouteDetail.State?
    var path = StackState<Route.State>()
    var query = ""
    /// The search field is active, with the keyboard up.
    var isSearching = false
    var results: SearchResults?
    var loading: LoadingState = .idle

    @Shared(.siteNavigation) var navigation
    @Shared(.recentSectionIDs) var recents

    var trimmedQuery: String {
      query.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var matchingSections: [AppSection] {
      guard !trimmedQuery.isEmpty else { return [] }
      return SectionCatalog(navigation: navigation).sections.filter {
        $0.title.matches(trimmedQuery) || ($0.subtitle ?? "").matches(trimmedQuery)
      }
    }

    /// Nothing on screen: no matching section and no (or empty) server results.
    var showsNothing: Bool {
      guard matchingSections.isEmpty else { return false }
      guard let results else { return true }
      return results.routes.isEmpty && results.places.isEmpty && results.phonebook.isEmpty
        && results.officials.isEmpty && results.govapps.isEmpty && results.govtcvs.isEmpty
    }

    var hasNoResults: Bool {
      results != nil && loading == .idle && showsNothing
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case detail(RouteDetail.Action)
    /// A result on a wide window, shown beside the results (`RouteLink`).
    case resultTapped(Route.State)
    case path(StackActionOf<Route>)
    case loaded(SearchResults)
    case failed
    case retryTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding(\.query):
        return search(&state, debounce: true)

      case .retryTapped:
        return search(&state, debounce: false)

      case .loaded(let results):
        state.loading = .idle
        state.results = results
        return .none

      case .failed:
        state.loading = .failed
        return .none

      case .path(.push(_, let route)):
        state.$recents.recordSection(of: route)
        return .none

      case .resultTapped(let route):
        // Replaces what the detail column showed, and what it pushed.
        state.detail = RouteDetail.State(id: uuid(), route: route)
        state.path = StackState()
        state.$recents.recordSection(of: route)
        return .none

      case .binding, .detail, .path:
        return .none
      }
    }
    .ifLet(\.detail, action: \.detail) { RouteDetail() }
    .forEach(\.path, action: \.path)
  }

  /// Waits for typing to pause before asking the server, and cancels a
  /// request the next keystroke made stale: one request per pause, not per key.
  private func search(_ state: inout State, debounce: Bool) -> Effect<Action> {
    let query = state.trimmedQuery
    guard query.count >= Self.minimumQueryLength else {
      state.results = nil
      state.loading = .idle
      return .cancel(id: CancelID.search)
    }
    state.loading = .loading
    return .run { [apiClient, clock] send in
      if debounce {
        try await clock.sleep(for: .milliseconds(400))
      }
      try await send(.loaded(apiClient.search(query)))
    } catch: { error, send in
      guard !(error is CancellationError) else { return }
      await send(.failed)
    }
    .cancellable(id: CancelID.search, cancelInFlight: true)
  }
}

struct SearchView: View {
  @Bindable var store: StoreOf<SearchFeature>
  @Environment(\.usesSidebar) private var usesSidebar

  var body: some View {
    // On a wide window results sit in a column beside what they open.
    RouteStack(
      path: $store.scope(state: \.path, action: \.path),
      list: usesSidebar
        ? RouteStack.List(
          detail: store.scope(state: \.detail, action: \.detail),
          rowTapped: { store.send(.resultTapped($0)) }
        )
        : nil
    ) {
      List {
        if !store.matchingSections.isEmpty {
          Section("الأقسام") {
            ForEach(store.matchingSections) { section in
              SectionLink(section: section) { SectionRow(section: section) }
            }
          }
        }
        if let results = store.results {
          SearchResultSections(results: results)
        }
      }
      .readableWidth()
      .overlay { overlay }
      .searchable(text: $store.query, isPresented: $store.isSearching, prompt: "ابحث في المساحة السورية")
      .navigationTitle("البحث")
    }
  }

  @ViewBuilder
  private var overlay: some View {
    if store.trimmedQuery.isEmpty {
      ContentUnavailableView(
        "ابحث في كل الأقسام",
        systemImage: "magnifyingglass",
        description: Text("خطوط النقل، الأماكن، أرقام الهاتف، الحسابات الرسمية، التطبيقات الحكومية والمسؤولون.")
      )
    } else if store.loading == .loading, store.showsNothing {
      ProgressView()
    } else if store.loading == .failed {
      ContentUnavailableView {
        Label("تعذّر البحث", systemImage: "wifi.exclamationmark")
      } description: {
        Text("تحقّق من اتصالك بالإنترنت ثم أعد المحاولة.")
      } actions: {
        Button("إعادة المحاولة") { store.send(.retryTapped) }
          .buttonStyle(.borderedProminent)
          .labelStyle(.titleAndIcon)
      }
    } else if store.hasNoResults {
      ContentUnavailableView.search(text: store.trimmedQuery)
    }
  }
}

/// The server's results, each kind in its own section. Results the app has a
/// screen for push it; the rest open their website page in the web sheet.
private struct SearchResultSections: View {
  let results: SearchResults

  var body: some View {
    if !results.routes.isEmpty {
      Section("خطوط النقل") {
        ForEach(results.routes, id: \.id) { route in
          RouteLink(state: Route.State.transitCity(TransitCityFeature.State(cityID: route.cityId, nameAr: ""))) {
            Label(route.nameAr, systemImage: "bus.fill")
          }
        }
      }
    }
    if !results.govapps.isEmpty {
      Section("التطبيقات الحكومية") {
        ForEach(results.govapps, id: \.id) { app in
          RouteLink(state: Route.State.govApp(GovAppDetailFeature.State(id: app.id, name: app.nameAr))) {
            Label(app.nameAr, systemImage: "apps.iphone")
          }
        }
      }
    }
    if !results.phonebook.isEmpty {
      Section("دليل الهاتف") {
        ForEach(results.phonebook, id: \.id) { entry in
          if let url = URL(string: "tel:\(entry.number.filter { $0.isNumber || $0 == "+" })") {
            Link(destination: url) {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text(entry.nameAr)
                  Text(entry.number)
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .environment(\.layoutDirection, .leftToRight)
                }
              } icon: {
                Image(systemName: "phone.fill")
              }
            }
            .foregroundStyle(.primary)
            .accessibilityHint("اتصال")
          }
        }
      }
    }
    if !results.govtcvs.isEmpty {
      Section("المسؤولون") {
        ForEach(results.govtcvs, id: \.id) { official in
          WebResultRow(
            title: [official.honorificAr, official.nameAr].compactMap(\.self).joined(separator: " "),
            subtitle: official.roleTitleAr,
            systemImage: "person.text.rectangle",
            path: "/govtcvs/\(official.slug)"
          )
        }
      }
    }
    if !results.officials.isEmpty {
      Section("الحسابات الرسمية") {
        ForEach(results.officials, id: \.id) { entity in
          // The directory filters by `?q=`, so the result opens on this account.
          WebResultRow(title: entity.nameAr, subtitle: nil, systemImage: "checkmark.seal", path: "/syofficial?q=\(Self.queryValue(entity.nameAr))")
        }
      }
    }
    if !results.places.isEmpty {
      Section("مشوار") {
        ForEach(results.places, id: \.id) { place in
          WebResultRow(title: place.name, subtitle: nil, systemImage: "mappin.and.ellipse", path: "/mishwar/\(place.id)")
        }
      }
    }
  }
}

extension SearchResultSections {
  /// A query-string value: `+`, `&` and `=` are escaped so a name can't end
  /// the parameter early (the router reads `+` as a space).
  static func queryValue(_ text: String) -> String {
    var allowed = CharacterSet.urlQueryAllowed
    allowed.remove(charactersIn: "+&=")
    return text.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
  }
}

private struct WebResultRow: View {
  let title: String
  let subtitle: String?
  let systemImage: String
  let path: String
  @Environment(\.openURL) private var openURL

  var body: some View {
    if let url = Site.url(path) {
      Button { openURL(url) } label: {
        Label {
          VStack(alignment: .leading, spacing: 2) {
            Text(title)
            if let subtitle = subtitle.nonEmpty {
              Text(subtitle).font(.caption).foregroundStyle(.secondary)
            }
          }
        } icon: {
          Image(systemName: systemImage)
        }
      }
      .foregroundStyle(.primary)
    }
  }
}
