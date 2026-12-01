import ComposableArchitecture
import SwiftUI

/// وزارات سوريا — the cabinet, sovereign bodies and former portfolios, with who holds each office.
@Reducer
struct MinistriesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  /// Which part of the government the list shows.
  enum Group: String, CaseIterable, Equatable, Sendable {
    case ministries
    case sovereign
    case former

    var label: String {
      switch self {
      case .ministries: "الوزارات"
      case .sovereign: "الهيئات السيادية"
      case .former: "السابقة"
      }
    }

    func contains(_ ministry: Ministry) -> Bool {
      switch self {
      case .ministries: ministry.status == "current" && ministry.kind != "sovereign"
      case .sovereign: ministry.status == "current" && ministry.kind == "sovereign"
      case .former: ministry.status != "current"
      }
    }
  }

  @ObservableState
  struct State: Equatable {
    var ministries: [Ministry] = []
    var meta: MinistriesIndex.MetaPayload?
    var loading: LoadingState = .idle
    var query = ""
    var group: Group = .ministries

    var filtered: [Ministry] {
      ministries.filter { ministry in
        group.contains(ministry)
          && (ministry.nameAr.matches(query)
            || ministry.nameEn.matches(query)
            || (ministry.currentHolder?.name.matches(query) ?? false))
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(MinistriesIndex)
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
        guard state.ministries.isEmpty, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let index):
        state.loading = .idle
        state.ministries = index.allMinistries.sorted { $0.sortOrder < $1.sortOrder }
        state.meta = index.meta
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("ministries", policy: .daily, force: force) { [apiClient] in
      try await apiClient.ministries()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct MinistriesView: View {
  @Bindable var store: StoreOf<MinistriesFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.ministries.isEmpty) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          Picker("القسم", selection: $store.group) {
            ForEach(MinistriesFeature.Group.allCases, id: \.self) { group in
              Text(group.label).tag(group)
            }
          }
          .pickerStyle(.segmented)
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets())
        }

        Section {
          if store.filtered.isEmpty {
            Text("لا توجد نتائج").foregroundStyle(.secondary)
          }
          ForEach(store.filtered, id: \.slug) { ministry in
            RouteLink(
              state: Route.State.ministry(MinistryDetailFeature.State(slug: ministry.slug, name: ministry.nameAr))
            ) {
              MinistryRow(ministry: ministry)
            }
          }
        }

        if let meta = store.meta, let url = URL(string: meta.sourceUrl) {
          Section {
            Link(destination: url) {
              Label("المصدر: \(meta.sourceNameAr)", systemImage: "link")
                .font(.footnote)
            }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن وزارة أو مسؤول")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("وزارات سوريا")
    .freshness("ministries")
    .task { await store.send(.task).finish() }
  }
}

private struct MinistryRow: View {
  let ministry: Ministry

  var body: some View {
    HStack(spacing: 12) {
      RemoteImage(
        url: MinistryImage.url(portrait: ministry.currentHolder?.portraitUrl, entity: ministry.entityImage),
        cornerRadius: 22,
        systemImage: ministry.currentHolder == nil ? "building.columns" : "person.fill"
      )
      VStack(alignment: .leading, spacing: 4) {
        Text(ministry.nameAr).font(.body.weight(.medium))
        if let holder = ministry.currentHolder {
          Text(holder.name).font(.subheadline).foregroundStyle(.secondary)
        }
        if ministry.status != "current" {
          Pill(text: MinistryStatus.label(ministry.status), color: MinistryStatus.color(ministry.status))
        }
      }
    }
    .padding(.vertical, 2)
    .accessibilityElement(children: .combine)
  }
}

/// How the directory names and colours a ministry's status.
enum MinistryStatus {
  static func label(_ status: String) -> String {
    switch status {
    case "current": "قائمة حالياً"
    case "merged": "مُدمجة"
    case "split": "مُقسّمة"
    case "abolished": "مُلغاة"
    default: status
    }
  }

  static func color(_ status: String) -> Color {
    switch status {
    case "current": .green
    case "merged": .blue
    case "split": .purple
    case "abolished": .red
    default: .secondary
    }
  }
}

/// Picks a small image the app can actually draw. Most entity images are SVG
/// emblems, which `AsyncImage` can't decode, so those are skipped instead of
/// downloading bytes that only end up as a placeholder.
enum MinistryImage {
  static func url(portrait: String?, entity: String? = nil) -> URL? {
    for candidate in [portrait, entity] {
      if let string = candidate.nonEmpty, !string.lowercased().hasSuffix(".svg"), let url = URL(string: string) {
        return url
      }
    }
    return nil
  }
}
