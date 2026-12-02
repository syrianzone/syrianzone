import ComposableArchitecture
import SwiftUI

/// المساهمون: the website's leaderboard of Syrian contributors on GitHub
/// (/syrian-contributors), ranked by today, this month, this year or in all.
@Reducer
struct ContributorsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.contributorsClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var board = ContributorBoard()
    /// The website opens on the all-time tab.
    var period = ContributorPeriod.total
    var loading: LoadingState = .idle
  }

  /// The website's own file, so the app ranks what the website ranks.
  static let cacheKey = "contributors.json"

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case refresh
    case loaded([ContributorStanding])
    case failed
  }

  private enum CancelID {
    case load
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        // A load that stopped when the screen went away starts again.
        guard state.board.isEmpty else { return .none }
        return load(&state, force: false)

      case .refresh:
        return load(&state, force: true)

      case .loaded(let standings):
        state.board = ContributorBoard(standings)
        state.loading = .idle
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    // The website asks again every hour.
    return .cached(Self.cacheKey, policy: .hourly, force: force) { [client] in
      try await client.leaderboard()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }
}

// MARK: - View

struct ContributorsView: View {
  @Bindable var store: StoreOf<ContributorsFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.board.isEmpty, emptyTitle: "لا توجد بيانات لعرضها حالياً") {
      store.send(.refresh)
    } content: {
      let period = store.period
      let ranked = store.board.ranked(by: period)
      List {
        Section {
          Picker("الفترة", selection: $store.period) {
            ForEach(ContributorPeriod.allCases, id: \.self) { period in
              Text(period.tab).tag(period)
            }
          }
          .pickerStyle(.segmented)
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
        } header: {
          Text("تكريم المطورين السوريين المساهمين في المصادر المفتوحة")
        } footer: {
          Text("صنع بـ ❤️ بواسطة [@z44d](https://github.com/z44d)")
        }

        Section(period.heading) {
          ForEach(Array(ranked.prefix(3).enumerated()), id: \.element.id) { index, standing in
            row(place: index + 1, standing, period)
          }
        }

        if ranked.count > 3 {
          Section("باقي المساهمين") {
            ForEach(Array(ranked.dropFirst(3).enumerated()), id: \.element.id) { index, standing in
              row(place: index + 4, standing, period)
            }
          }
        }
      }
      .refreshable { await store.send(.refresh).finish() }
    }
    .navigationTitle("المساهمون")
    .freshness(ContributorsFeature.cacheKey)
    .task { await store.send(.task).finish() }
  }

  private func row(place: Int, _ standing: ContributorStanding, _ period: ContributorPeriod) -> some View {
    let detail = ContributorDetailFeature.State(contributor: standing, places: store.board.places(of: standing.username))
    return RouteLink(state: .contributor(detail)) {
      ContributorRow(place: place, standing: standing, period: period)
    }
  }
}

/// A GitHub avatar, asked for at the size it shows.
struct ContributorAvatar: View {
  let standing: ContributorStanding
  let size: CGFloat
  @Environment(\.displayScale) private var displayScale

  var body: some View {
    RemoteImage(url: standing.avatarURL(pixels: Int(size * displayScale)), size: size, cornerRadius: size / 2, systemImage: "person.fill")
  }
}

/// A row of the board. The first three carry the website's trophy, medal and
/// award, and the leader also its count in large type.
private struct ContributorRow: View {
  let place: Int
  let standing: ContributorStanding
  let period: ContributorPeriod

  var body: some View {
    HStack(spacing: 12) {
      mark
        .frame(minWidth: 36)
      ContributorAvatar(standing: standing, size: place == 1 ? 64 : 44)
      VStack(alignment: .leading, spacing: 4) {
        Text(standing.username)
          .font(place <= 3 ? .headline : .body.weight(.medium))
          .lineLimit(1)
          .environment(\.layoutDirection, .leftToRight)
        if place == 1 {
          Pill(text: "🏆 المتصدر الأول", color: .orange)
            .fixedSize()
          HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(count)
              .font(.system(size: 28, weight: .bold, design: .rounded).monospacedDigit())
              .lineLimit(1)
              .minimumScaleFactor(0.6)
            Text(period.label)
              .font(.caption)
              .foregroundStyle(.secondary)
          }
        } else {
          Text("\(count) مساهمة")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
      }
    }
    .padding(.vertical, place == 1 ? 8 : 0)
    .accessibilityElement(children: .combine)
  }

  private var count: String {
    standing.contributions(in: period).formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))
  }

  @ViewBuilder
  private var mark: some View {
    switch place {
    case 1: medal("trophy.fill", .yellow)
    case 2: medal("medal.fill", .gray)
    case 3: medal("rosette", .orange)
    default:
      Text("#\(place)")
        .font(.callout.monospacedDigit().weight(.semibold))
        .foregroundStyle(.secondary)
    }
  }

  private func medal(_ symbol: String, _ color: Color) -> some View {
    Image(systemName: symbol)
      .font(.title2)
      .foregroundStyle(color)
      .accessibilityLabel("المرتبة \(place)")
  }
}
