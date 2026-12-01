import ComposableArchitecture
import SwiftUI

/// One host country: its Syrian missions first, then the official bodies,
/// organisations and media that help Syrians there, each with its languages,
/// topics and channels. `global` is the sources for Syrians anywhere.
@Reducer
struct AbroadCountryFeature: Sendable {
  static let globalSlug = "global"

  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    var name: String
    var iso2: String?
    var resources: [AbroadResource] = []
    var hasLoaded = false
    var loading: LoadingState = .idle

    init(slug: String, name: String = "", iso2: String? = nil) {
      self.slug = slug
      self.name = name
      self.iso2 = iso2
    }

    var cacheKey: String {
      "abroad/countries/\(slug)"
    }

    var isGlobal: Bool {
      slug == AbroadCountryFeature.globalSlug
    }

    /// Resources by kind, in the order the website lists the kinds.
    var groups: [(kind: String, resources: [AbroadResource])] {
      let vocabulary = AbroadVocabulary.shared
      return Dictionary(grouping: resources, by: \.kind)
        .sorted { vocabulary.order($0.key) < vocabulary.order($1.key) }
        .map { (kind: $0.key, resources: $0.value) }
    }

    var lastVerified: Date? {
      resources.compactMap { SyriaCalendar.parseISODay($0.verifiedAt) }.max()
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case refresh
    case loaded(name: String?, iso2: String?, resources: [AbroadResource])
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard !state.hasLoaded, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let name, let iso2, let resources):
        state.loading = .idle
        state.hasLoaded = true
        state.resources = resources
        if let name {
          state.name = name
        }
        if let iso2 {
          state.iso2 = iso2
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    if state.isGlobal {
      return .cached(state.cacheKey, policy: .daily, force: force, fetch: apiClient.abroadGlobalResources) {
        .loaded(name: nil, iso2: nil, resources: $0)
      } failed: {
        .failed
      }
    }
    return .cached(state.cacheKey, policy: .daily, force: force) { [apiClient, slug = state.slug] in
      try await apiClient.abroadCountry(slug)
    } loaded: {
      .loaded(name: $0.nameAr, iso2: $0.iso2, resources: $0.resources)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct AbroadCountryView: View {
  let store: StoreOf<AbroadCountryFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: !store.hasLoaded) {
      store.send(.refresh)
    } content: {
      List {
        if store.resources.isEmpty {
          ContentUnavailableView("لا مصادر لهذا البلد بعد", systemImage: "tray")
        }
        if !store.isGlobal, !store.resources.contains(where: { $0.kind == "mission" }) {
          Section {
            Label("لا توجد بعثة سورية في هذا البلد حسب صفحة البعثات في وزارة الخارجية.", systemImage: "info.circle")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
        }
        ForEach(store.groups, id: \.kind) { group in
          Section(AbroadVocabulary.shared.kindLabel(group.kind)) {
            ForEach(group.resources, id: \.slug) { resource in
              AbroadResourceRow(resource: resource)
            }
          }
        }
        if let verified = store.lastVerified {
          Section {} footer: {
            Text("روجعت المصادر حتى \(SyriaCalendar.label(verified)). تحقّق من المصدر قبل أي إجراء رسمي.")
          }
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle(navigationTitle)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }

  private var navigationTitle: String {
    guard let iso2 = store.iso2, !store.isGlobal else { return store.name }
    return "\(iso2.flagEmoji) \(store.name)"
  }
}

/// A source: who runs it, what it is, its languages and channels. Tapping it
/// opens its page in the in-app browser.
private struct AbroadResourceRow: View {
  let resource: AbroadResource
  @Environment(\.openURL) private var openURL

  var body: some View {
    let vocabulary = AbroadVocabulary.shared
    VStack(alignment: .leading, spacing: 6) {
      Button {
        if let url = URL(string: resource.url) {
          openURL(url)
        }
      } label: {
        VStack(alignment: .leading, spacing: 4) {
          HStack(alignment: .firstTextBaseline) {
            Text(resource.nameAr).font(.body.weight(.semibold)).multilineTextAlignment(.leading)
            Spacer(minLength: 4)
            Image(systemName: "arrow.up.forward.square").foregroundStyle(.tertiary).accessibilityHidden(true)
          }
          if let original = resource.nameOriginal.nonEmpty, original != resource.nameAr {
            Text(original).font(.caption).foregroundStyle(.secondary)
          }
          if let publisher = resource.publisher.nonEmpty {
            Text(publisher).font(.subheadline).foregroundStyle(.secondary)
          }
          Text(resource.descriptionAr).font(.subheadline).foregroundStyle(.primary.opacity(0.85))
        }
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityHint("يفتح صفحة المصدر")

      if resource.sensitive {
        Label("موضوع حسّاس: راجع المصدر بنفسك قبل مشاركة بياناتك.", systemImage: "exclamationmark.shield")
          .font(.caption)
          .foregroundStyle(.orange)
      }

      FlowTags(tags: resource.topics.map(vocabulary.topicLabel) + resource.languages.map(vocabulary.languageLabel))

      if !resource.channels.isEmpty {
        HStack(spacing: 8) {
          ForEach(resource.channels, id: \.url) { channel in
            if let url = URL(string: channel.url) {
              Button { openURL(url) } label: {
                Image(systemName: SocialLinks.symbol(channel.platform))
                  .font(.footnote)
                  .legibleTint()
                  .frame(width: 30, height: 30)
                  .background(.tint.opacity(0.18), in: Circle())
              }
              .buttonStyle(.plain)
              .accessibilityLabel(SocialLinks.label(channel.platform))
            }
          }
        }
      }
    }
    .padding(.vertical, 4)
  }
}

// MARK: - Shared bits

/// Small grey tags that wrap onto as many lines as they need.
struct FlowTags: View {
  let tags: [String]

  var body: some View {
    if !tags.isEmpty {
      FlowLayout(spacing: 6) {
        ForEach(tags, id: \.self) { tag in
          Text(tag)
            .font(.caption2.weight(.medium))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color(.tertiarySystemFill), in: Capsule())
            .foregroundStyle(.secondary)
        }
      }
    }
  }
}

/// Lays its children out left to right (right to left in Arabic), wrapping.
struct FlowLayout: Layout {
  var spacing: CGFloat = 8

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache _: inout ()) -> CGSize {
    let rows = rows(for: subviews, width: proposal.width ?? .infinity)
    let height = rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(rows.count - 1, 0))
    let width = rows.map(\.width).max() ?? 0
    return CGSize(width: proposal.width ?? width, height: height)
  }

  func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout ()) {
    var y = bounds.minY
    for row in rows(for: subviews, width: bounds.width) {
      var x = bounds.minX
      for index in row.indices {
        let size = subviews[index].sizeThatFits(.unspecified)
        subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
        x += size.width + spacing
      }
      y += row.height + spacing
    }
  }

  private struct Row {
    var indices: [Int] = []
    var width: CGFloat = 0
    var height: CGFloat = 0
  }

  private func rows(for subviews: Subviews, width: CGFloat) -> [Row] {
    var rows: [Row] = [Row()]
    for index in subviews.indices {
      let size = subviews[index].sizeThatFits(.unspecified)
      if !rows[rows.count - 1].indices.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
        rows.append(Row())
      }
      var row = rows[rows.count - 1]
      row.width += (row.indices.isEmpty ? 0 : spacing) + size.width
      row.height = max(row.height, size.height)
      row.indices.append(index)
      rows[rows.count - 1] = row
    }
    return rows
  }
}
