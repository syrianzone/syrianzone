import ComposableArchitecture
import SwiftUI

/// One promise: the statement, its sources and the timeline of updates.
@Reducer
struct PromiseDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let number: Int
    /// Shown as the title while the full promise loads.
    var title: String
    var promise: PromiseDetail?
    var loading: LoadingState = .idle

    init(number: Int, title: String = "") {
      self.number = number
      self.title = title
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(PromiseDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.promise == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let promise):
        state.loading = .idle
        state.promise = promise
        state.title = promise.title
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("promises/\(state.number)", policy: .hourly, force: force) { [apiClient, number = state.number] in
      try await apiClient.promise(number)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PromiseDetailView: View {
  let store: StoreOf<PromiseDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.promise == nil) {
      store.send(.retryTapped)
    } content: {
      if let promise = store.promise {
        content(promise)
      }
    }
    .navigationTitle("وعد رقم \(store.number)")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  private func content(_ promise: PromiseDetail) -> some View {
    List {
      Section {
        VStack(alignment: .leading, spacing: 10) {
          Pill(text: PromiseState.label(promise.state), color: PromiseState.color(promise.state))
          Text(promise.title).font(.title3.bold())
          if let summary = promise.summary.nonEmpty {
            Text(summary).foregroundStyle(.secondary)
          }
        }
        .padding(.vertical, 4)
      }

      Section("المتحدث") {
        ItemRow(
          title: promise.speaker.name,
          subtitle: promise.speaker.title,
          imageURL: promise.speaker.image.flatMap(URL.init(string:)),
          systemImage: "person.fill"
        )
        InfoRow("الجهة", promise.institution?.name)
        InfoRow("القطاع", promise.sector?.label)
      }

      if !promise.quote.isEmpty {
        Section("نص الوعد") {
          Text("«\(promise.quote)»").italic()
        }
      }

      Section("المواعيد") {
        InfoRow("تاريخ التصريح", promise.statementDate)
        InfoRow("الموعد المحدد", promise.deadlineDate)
        InfoRow("صيغة الموعد", promise.deadlineWording)
      }

      if !promise.updates.isEmpty {
        Section("التحديثات") {
          ForEach(promise.updates, id: \.id) { update in
            VStack(alignment: .leading, spacing: 4) {
              HStack {
                Text(update.happenedOn).font(.caption).foregroundStyle(.secondary)
                if let status = update.statusTo {
                  Pill(text: PromiseState.label(status), color: PromiseState.color(status))
                }
              }
              if let body = update.body.nonEmpty {
                Text(body)
              }
            }
          }
        }
      }

      if !promise.sources.isEmpty {
        Section("المصادر") {
          ForEach(promise.sources, id: \.id) { source in
            if let url = URL(string: source.url) {
              Link(destination: url) {
                Label(source.outlet ?? source.url, systemImage: "link")
              }
            }
          }
        }
      }

      let related = promise.relatedPromises.filter { $0.number != nil }
      if !related.isEmpty {
        Section("وعود ذات صلة") {
          ForEach(related, id: \.number) { item in
            NavigationLink(state: Route.State.promise(PromiseDetailFeature.State(number: item.number!, title: item.title))) {
              VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                Pill(text: PromiseState.label(item.state), color: PromiseState.color(item.state))
              }
            }
          }
        }
      }
    }
  }
}
