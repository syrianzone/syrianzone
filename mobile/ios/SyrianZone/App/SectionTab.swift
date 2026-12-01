import ComposableArchitecture
import SwiftUI

/// A section in its own sidebar tab on a wide window (iPad, an unfolded
/// iPhone Duo): its native screen, the detail chosen from it, and what that
/// pushed; or its website page.
@Reducer
struct SectionTab: Sendable {
  // MARK: - Dependencies

  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable, Identifiable {
    /// The section's id (`promises`, `phonebook`, …).
    let id: String
    let title: String
    /// The native screen; nil for a section the app shows as a website page.
    var root: Route.State?
    var webURL: URL?
    /// The website page the person has reached, following links from
    /// `webURL`: where the web sheet opens if the window narrows.
    var webPageURL: URL?
    /// For a list (`Route.State.showsDetailsBeside`): the row chosen, shown
    /// beside it.
    var detail: RouteDetail.State?
    /// What the root (or the detail) pushed.
    var path = StackState<Route.State>()

    init(section: AppSection) {
      self.init(id: section.id, title: section.title, root: section.route, webURL: section.webURL)
    }

    init(
      id: String,
      title: String,
      root: Route.State?,
      webURL: URL?,
      detail: RouteDetail.State? = nil,
      path: StackState<Route.State> = StackState()
    ) {
      self.id = id
      self.title = title
      self.root = root
      self.webURL = webURL
      self.detail = detail
      self.path = path
    }

    /// Everything on screen, root first, as one stack: what the Sections tab
    /// shows when the window narrows.
    var stack: [Route.State] {
      (root.map { [$0] } ?? []) + (detail.map { [$0.route] } ?? []) + Array(path)
    }
  }

  // MARK: - Action

  enum Action {
    case detail(RouteDetail.Action)
    /// A row in the root's list (`RouteLink`), shown in the detail column.
    case listRowTapped(Route.State)
    case path(StackActionOf<Route>)
    case root(Route.Action)
    /// The website section's page moved to another page.
    case webPageChanged(URL)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .listRowTapped(let route):
        // A new screen replaces the last one, and what it pushed.
        state.detail = RouteDetail.State(id: uuid(), route: route)
        state.path = StackState()
        return .none

      case .webPageChanged(let url):
        state.webPageURL = url
        return .none

      case .detail, .path, .root:
        return .none
      }
    }
    .ifLet(\.root, action: \.root) { Route.body }
    .ifLet(\.detail, action: \.detail) { RouteDetail() }
    .forEach(\.path, action: \.path)
  }
}

struct SectionTabView: View {
  @Bindable var store: StoreOf<SectionTab>

  var body: some View {
    if let root = store.scope(state: \.root, action: \.root) {
      RouteStack(
        path: $store.scope(state: \.path, action: \.path),
        list: root.state.showsDetailsBeside
          ? RouteStack.List(
            detail: store.scope(state: \.detail, action: \.detail),
            rowTapped: { store.send(.listRowTapped($0)) }
          )
          : nil
      ) {
        RouteView(store: root)
      }
    } else if let url = store.webURL {
      NavigationStack {
        WebPageContent(url: url) { store.send(.webPageChanged($0)) }
          .navigationTitle(store.title)
          .toolbarTitleDisplayMode(.inline)
          .toolbar {
            ToolbarItem(placement: .primaryAction) {
              ShareLink(item: url) {
                Label("مشاركة", systemImage: "square.and.arrow.up")
              }
            }
          }
      }
    }
  }
}
