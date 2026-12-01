import ComposableArchitecture
import NukeUI
import SwiftUI

/// One species: photo, names, summary, sourced facts and threats, and its
/// standing in Syria.
@Reducer
struct SpeciesDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    /// Shown as the title while the full record loads.
    var name: String
    var detail: SpeciesDetail?
    var loading: LoadingState = .idle

    init(slug: String, name: String = "") {
      self.slug = slug
      self.name = name
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(SpeciesDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.species.nameAr
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("wildlife/\(state.slug)", policy: .daily, force: force) { [apiClient, slug = state.slug] in
      try await apiClient.species(slug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct SpeciesDetailView: View {
  let store: StoreOf<SpeciesDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.retryTapped)
    } content: {
      if let detail = store.detail {
        content(detail)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  private func content(_ detail: SpeciesDetail) -> some View {
    let species = detail.species
    return List {
      Section {
        SpeciesPhoto(image: species.image)
          .listRowInsets(EdgeInsets())
        VStack(alignment: .leading, spacing: 8) {
          Text(species.nameAr).font(.title2.bold())
          if !species.altNamesAr.isEmpty {
            Text(species.altNamesAr.joined(separator: "، "))
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
          Text(species.subspecies.nonEmpty ?? species.scientific)
            .font(.subheadline)
            .italic()
            .environment(\.layoutDirection, .leftToRight)
          Text(species.nameEn)
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .environment(\.layoutDirection, .leftToRight)
          HStack {
            IucnPill(category: species.iucn.category)
            Pill(text: WildlifeLabels.syriaStatus(species.syriaStatus), color: .secondary)
              .accessibilityLabel("في سوريا: \(WildlifeLabels.syriaStatus(species.syriaStatus))")
          }
        }
        .padding(.vertical, 4)
      }

      if let summary = Optional(species.summaryAr).nonEmpty {
        Section {
          VStack(alignment: .leading, spacing: 6) {
            Text(summary)
            SourceRefs(indexes: species.summarySources)
          }
        }
      }

      Section("في سوريا") {
        InfoRow("الوضع", WildlifeLabels.syriaStatus(species.syriaStatus))
        if let note = species.statusNoteAr.nonEmpty {
          Text(note).font(.callout)
        }
        if !species.habitats.isEmpty {
          InfoRow("الموائل", species.habitats.map(WildlifeLabels.habitat).joined(separator: "، "))
        }
        if !species.governorates.isEmpty {
          InfoRow("المحافظات", species.governorates.map(WildlifeLabels.governorate).joined(separator: "، "))
        }
      }

      Section("التصنيف العالمي") {
        InfoRow("القائمة الحمراء", "\(WildlifeLabels.iucn(species.iucn.category)) (\(species.iucn.category))")
        if let note = species.iucnNoteAr.nonEmpty {
          Text(note).font(.callout)
        }
        if let url = URL(string: species.iucn.url) {
          Link(destination: url) {
            Label("صفحة النوع في القائمة الحمراء", systemImage: "link")
          }
        }
      }

      if !species.factsAr.isEmpty {
        Section("حقائق") {
          ForEach(Array(species.factsAr.enumerated()), id: \.offset) { _, fact in
            CitedText(text: fact.text, sources: fact.sources)
          }
        }
      }

      if !species.threatsAr.isEmpty {
        Section("التهديدات") {
          ForEach(Array(species.threatsAr.enumerated()), id: \.offset) { _, threat in
            CitedText(text: threat.text, sources: threat.sources)
          }
        }
      }

      if !detail.related.isEmpty {
        Section("أنواع ذات صلة") {
          ForEach(detail.related, id: \.slug) { item in
            NavigationLink(state: Route.State.species(SpeciesDetailFeature.State(slug: item.slug, name: item.nameAr))) {
              SpeciesRow(
                nameAr: item.nameAr,
                scientific: item.scientific,
                category: item.iucn.category,
                commonsFile: item.image.commonsFile
              )
            }
          }
        }
      }

      if !species.sources.isEmpty {
        Section {
          ForEach(Array(species.sources.enumerated()), id: \.offset) { index, source in
            SourceLink(number: index + 1, title: source.title, url: source.url)
          }
        } header: {
          Text("المصادر")
        } footer: {
          Text("آخر مراجعة: \(species.lastReviewed)")
        }
      }
    }
  }
}

/// The species photo at a small width, with its caption and credit.
private struct SpeciesPhoto: View {
  let image: SpeciesDetail.SpeciesPayload.ImagePayload

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      LazyImage(url: WildlifeImage.url(image.commonsFile, width: 800)) { state in
        if let loaded = state.image {
          loaded.resizable().scaledToFill()
        } else {
          Image(systemName: "pawprint")
            .font(.largeTitle)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(.quaternary)
        }
      }
      .frame(height: 240)
      .frame(maxWidth: .infinity)
      .clipped()
      .accessibilityLabel(Optional(image.captionAr).nonEmpty ?? "صورة النوع")

      VStack(alignment: .leading, spacing: 2) {
        if let caption = Optional(image.captionAr).nonEmpty {
          Text(caption).font(.caption)
        }
        credit
      }
      .padding(.horizontal)
      .padding(.bottom, 8)
    }
  }

  @ViewBuilder
  private var credit: some View {
    let text = "صورة: \(image.author) · \(image.license)"
    if let url = image.licenseUrl.flatMap(URL.init(string:)) {
      Link(destination: url) {
        Text(text).font(.caption2)
      }
    } else {
      Text(text).font(.caption2).foregroundStyle(.secondary)
    }
  }
}

/// A sourced statement with its source numbers below it.
private struct CitedText: View {
  let text: String
  let sources: [Int]

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(text)
      SourceRefs(indexes: sources)
    }
    .padding(.vertical, 2)
  }
}

/// "المصادر: 1، 3" — numbers match the sources section (indexes are 0-based).
private struct SourceRefs: View {
  let indexes: [Int]

  var body: some View {
    if !indexes.isEmpty {
      Text("المصادر: " + indexes.map { String($0 + 1) }.joined(separator: "، "))
        .font(.caption)
        .foregroundStyle(.secondary)
    }
  }
}
