import ComposableArchitecture
import SwiftUI

/// الأقسام — every section of Syrian Zone, grouped as the website groups them.
/// Swipe or long-press a section to pin it to Home.
@Reducer
struct SectionsFeature: Sendable {
  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var path = StackState<Route.State>()
    var query = ""

    @Shared(.siteNavigation) var navigation
    @Shared(.recentSectionIDs) var recents

    var groups: [SectionCatalog.Group] {
      SectionCatalog(navigation: navigation).groups.compactMap { group in
        let sections = group.sections.filter {
          $0.title.matches(query) || ($0.subtitle ?? "").matches(query)
        }
        return sections.isEmpty ? nil : .init(id: group.id, title: group.title, sections: sections)
      }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case path(StackActionOf<Route>)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .path(.push(_, let route)):
        state.$recents.recordSection(of: route)
        return .none

      case .binding, .path:
        return .none
      }
    }
    .forEach(\.path, action: \.path)
  }
}

struct SectionsView: View {
  @Bindable var store: StoreOf<SectionsFeature>

  var body: some View {
    NavigationStack(path: $store.scope(state: \.path, action: \.path)) {
      List {
        ForEach(store.groups) { group in
          Section(group.title) {
            ForEach(group.sections) { section in
              SectionLink(section: section) { SectionRow(section: section) }
                .swipeActions(edge: .leading) {
                  FavoriteSectionButton(sectionID: section.id)
                    .tint(.yellow)
                }
                .contextMenu {
                  FavoriteSectionButton(sectionID: section.id)
                }
            }
          }
        }
      }
      .overlay {
        if store.groups.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .readableWidth()
      .searchable(text: $store.query, prompt: "ابحث عن قسم")
      .navigationTitle("الأقسام")
    } destination: { store in
      RouteView(store: store)
    }
  }
}
