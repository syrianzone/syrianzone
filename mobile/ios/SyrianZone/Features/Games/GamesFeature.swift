import ComposableArchitecture
import SwiftUI

/// A game on the hub, as the website's registry lists it
/// (`resources/data/games.json`, bundled as `Resources/games.json`).
struct GameEntry: Decodable, Equatable, Identifiable, Sendable {
  /// The URL segment under /games.
  let slug: String
  let title: String
  /// Where the game lives, when that is not `/games/<slug>`.
  let href: String?
  /// Played with someone else over the network.
  let online: Bool?
  /// Hosted on another site.
  let external: Bool?
  /// Not playable yet: the tile shows and opens nothing.
  let comingSoon: Bool?
  /// The bundled icon, `SectionIcons/<icon>`.
  let icon: String

  var id: String {
    slug
  }

  var url: URL? {
    Site.url(href ?? "/games/\(slug)")
  }

  /// The tile's one badge. A game that is not out yet says only that: "with
  /// a friend" would advertise a game nobody can start.
  var badge: String? {
    if comingSoon == true {
      "قريباً"
    } else if external == true {
      "موقع خارجي"
    } else if online == true {
      "لعب مع صديق"
    } else {
      nil
    }
  }

  static let all: [GameEntry] = Bundled.load("games")
}

/// الألعاب (the web's /games): every game the website lists. Nothing to load:
/// the registry ships with the app.
@Reducer
struct GamesFeature: Sendable {
  @ObservableState
  struct State: Equatable {}

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

struct GamesView: View {
  let store: StoreOf<GamesFeature>
  @Environment(\.openURL) private var openURL

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 20) {
        Text("ألعاب تلعبها على جهازك مباشرة، دون تحميل.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 12, alignment: .top)], spacing: 20) {
          ForEach(GameEntry.all) { game in
            // Through the app's `openURL`: a game with a native screen opens
            // it, and any other opens its page on the website.
            Button {
              if let url = game.url {
                openURL(url)
              }
            } label: {
              GameTile(game: game)
            }
            .buttonStyle(.plain)
            .hoverEffect(.highlight)
            .disabled(game.comingSoon == true)
          }
        }
      }
      .padding(16)
    }
    .navigationTitle("الألعاب")
  }
}

/// A game as the hub shows it: its icon, its title, and a badge when it is
/// not simply played here.
private struct GameTile: View {
  let game: GameEntry

  var body: some View {
    VStack(spacing: 8) {
      Image("SectionIcons/\(game.icon)")
        .resizable()
        .scaledToFit()
        .frame(width: 56, height: 56)
        .accessibilityHidden(true)
      Text(game.title)
        .font(.caption.weight(.medium))
        .multilineTextAlignment(.center)
        .lineLimit(2)
      if let badge = game.badge {
        Pill(text: badge, color: .secondary)
      }
    }
    .frame(maxWidth: .infinity)
    .opacity(game.comingSoon == true ? 0.6 : 1)
    .contentShape(Rectangle())
    .accessibilityElement(children: .combine)
  }
}
