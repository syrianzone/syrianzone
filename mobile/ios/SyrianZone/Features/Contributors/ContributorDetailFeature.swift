import ComposableArchitecture
import SwiftUI

/// One contributor of the leaderboard: their count and place in each period,
/// and their GitHub profile. The website has no such page (its rows link to
/// GitHub), so this screen has no link of its own.
@Reducer
struct ContributorDetailFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let username: String
    /// The board the list shows: nothing to load, and the page beside the
    /// list on a wide window follows each refresh of it.
    @Shared(.contributorsBoard) var board

    init(username: String) {
      self.username = username
    }

    var standing: ContributorStanding? {
      board.standing(username)
    }

    var places: [ContributorPeriod: Int] {
      board.places(of: username)
    }
  }

  // MARK: - Action

  enum Action {}

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

// MARK: - View

struct ContributorDetailView: View {
  let store: StoreOf<ContributorDetailFeature>
  @Environment(\.openURL) private var openURL

  var body: some View {
    Group {
      if let contributor = store.standing {
        page(contributor)
      } else {
        ContentUnavailableView(
          "لم يعد هذا المساهم في القائمة",
          systemImage: "person.crop.circle.badge.questionmark",
          description: Text("لا يذكره ملف المساهمين بعد تحديثه.")
        )
      }
    }
    .navigationTitle(store.username)
    .navigationBarTitleDisplayMode(.inline)
  }

  private func page(_ contributor: ContributorStanding) -> some View {
    List {
      Section {
        VStack(spacing: 12) {
          ContributorAvatar(standing: contributor, size: 96)
          Text(contributor.username)
            .font(.title2.bold())
            .environment(\.layoutDirection, .leftToRight)
          if let url = contributor.profileURL {
            Button {
              openURL(url)
            } label: {
              Label("زيارة الملف الشخصي", systemImage: "arrow.up.forward.square")
            }
            .buttonStyle(.borderedProminent)
            .labelStyle(.titleAndIcon)
          }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
      }

      Section("المساهمات") {
        ForEach(ContributorPeriod.allCases, id: \.self) { period in
          let count = contributor.contributions(in: period)
          LabeledContent {
            Text("\(count.formatted(.number.locale(Locale(identifier: "ar-u-nu-latn")))) مساهمة")
          } label: {
            Text(period.label)
            // A place among people with no contributions says nothing.
            if count > 0, let place = store.places[period] {
              Text("المرتبة \(place)")
            }
          }
        }
      }
    }
  }
}

extension SharedKey where Self == InMemoryKey<ContributorBoard>.Default {
  /// The board the contributors list shows last.
  static var contributorsBoard: Self {
    Self[.inMemory("contributors-board"), default: ContributorBoard()]
  }
}
