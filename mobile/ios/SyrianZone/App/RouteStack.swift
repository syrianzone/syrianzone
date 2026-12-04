import ComposableArchitecture
import SwiftUI

// How a screen and what it opens are laid out.
//
// On a narrow window (iPhone, a folded iPhone Duo) everything pushes onto one
// stack. On a wide one (iPad, an unfolded iPhone Duo) a list whose rows open
// details — Promises, Ministries, Search results… — stays in a column with
// the chosen row's screen beside it, as Mail and Settings do.
//
// For a new list screen: open its rows with `RouteLink(state:)` instead of
// `NavigationLink(state:)`, and add the screen to
// `Route.State.showsDetailsBeside`.

// MARK: - Detail

/// The screen shown beside a list. A new `id` for every pick makes choosing
/// another row a fresh screen, and cancels whatever the last one was still
/// loading (`ifLet` cancels a child's effects when its identity changes).
@Reducer
struct RouteDetail: Sendable {
  @ObservableState
  struct State: Equatable, Identifiable {
    let id: UUID
    var route: Route.State
  }

  enum Action {
    case route(Route.Action)
  }

  var body: some ReducerOf<Self> {
    Scope(state: \.route, action: \.route) { Route.body }
  }
}

// MARK: - Stack

/// A screen and the screens it opens. Given a `list`, the screen is a list
/// whose rows (`RouteLink`s) open details: it sits in a column with the chosen
/// row's screen beside it, and that screen's own links push on top of it. A
/// narrow window collapses the split view, and details push over the list.
struct RouteStack<Root: View>: View {
  /// The detail column of a list.
  struct List {
    /// The row chosen, shown beside the list; nil before anything is chosen.
    let detail: StoreOf<RouteDetail>?
    let rowTapped: @MainActor (Route.State) -> Void
  }

  @Binding var path: Store<StackState<Route.State>, StackAction<Route.State, Route.Action>>
  let list: List?
  @ViewBuilder let root: () -> Root

  var body: some View {
    if let list {
      NavigationSplitView {
        NavigationStack {
          root()
        }
        .environment(\.routeLinkBeside, RouteLinkBeside(selection: list.detail?.route, open: list.rowTapped))
        .navigationSplitViewColumnWidth(min: 320, ideal: 380, max: 460)
      } detail: {
        NavigationStack(path: $path) {
          if let detail = list.detail {
            RouteView(store: detail.scope(state: \.route, action: \.route))
              .id(detail.id)
          } else {
            DetailPlaceholder()
          }
        } destination: { store in
          RouteView(store: store)
        }
      }
    } else {
      NavigationStack(path: $path) {
        root()
      } destination: { store in
        RouteView(store: store)
      }
    }
  }
}

/// The detail column before anything is chosen in the list beside it.
private struct DetailPlaceholder: View {
  var body: some View {
    ContentUnavailableView(
      "اختر من القائمة",
      systemImage: "sidebar.leading",
      description: Text("تظهر التفاصيل هنا.")
    )
  }
}

// MARK: - Link

/// A row that opens a screen: use it for a list's rows instead of
/// `NavigationLink(state:)`. Beside its details (a wide window, `RouteStack`)
/// it shows its screen in the detail column and marks itself as chosen;
/// anywhere else it is `NavigationLink(state:)`. Either way a long press
/// offers to save the item and share its page.
struct RouteLink<Label: View>: View {
  let state: Route.State
  @ViewBuilder let label: () -> Label
  @Environment(\.routeLinkBeside) private var beside

  var body: some View {
    if let beside {
      let isSelected = beside.isSelected(state)
      Button {
        beside.open(state)
      } label: {
        label()
          .frame(maxWidth: .infinity, alignment: .leading)
          .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .listRowBackground(isSelected ? Color.accentColor.opacity(0.18) : nil)
      .accessibilityAddTraits(isSelected ? .isSelected : [])
      .contextMenu { RouteLinkMenu(route: state) }
    } else {
      NavigationLink(state: state, label: label)
        .contextMenu { RouteLinkMenu(route: state) }
    }
  }
}

/// What a `RouteLink` does in a list column beside its details.
struct RouteLinkBeside {
  let selection: Route.State?
  let open: @MainActor (Route.State) -> Void

  func isSelected(_ state: Route.State) -> Bool {
    selection.map { $0.identity.map { $0 == state.identity } ?? ($0 == state) } ?? false
  }
}

extension EnvironmentValues {
  @Entry var routeLinkBeside: RouteLinkBeside?
}

/// A row's long-press (or secondary-click) menu: save the item and share its
/// website page, the same actions as the screen's toolbar.
struct RouteLinkMenu: View {
  let route: Route.State

  var body: some View {
    if let item = route.savedItem {
      SaveItemButton(item: item)
    }
    if let url = route.webURL {
      ShareLink(item: url) {
        Label("مشاركة", systemImage: "square.and.arrow.up")
      }
    }
  }
}
