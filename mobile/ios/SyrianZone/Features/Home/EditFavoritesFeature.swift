import ComposableArchitecture
import SwiftUI

/// Reorder, remove and add pinned sections.
@Reducer
struct EditFavoritesFeature: Sendable {
  @Dependency(\.dismiss) private var dismiss

  @ObservableState
  struct State: Equatable {
    @Shared(.siteNavigation) var navigation
    @Shared(.favoriteSectionIDs) var favoriteIDs

    var catalog: SectionCatalog {
      SectionCatalog(navigation: navigation)
    }

    var ids: [String] {
      favoriteIDs ?? catalog.defaultFavoriteIDs
    }

    var favorites: [AppSection] {
      ids.compactMap(catalog.section)
    }

    var others: [SectionCatalog.Group] {
      let pinned = Set(ids)
      return catalog.groups.compactMap { group in
        let sections = group.sections.filter { !pinned.contains($0.id) }
        return sections.isEmpty ? nil : .init(id: group.id, title: group.title, sections: sections)
      }
    }
  }

  enum Action {
    case move(IndexSet, Int)
    case delete(IndexSet)
    case add(String)
    case doneTapped
  }

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .move(let offsets, let destination):
        var ids = state.favorites.map(\.id)
        ids.move(fromOffsets: offsets, toOffset: destination)
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .delete(let offsets):
        var ids = state.favorites.map(\.id)
        ids.remove(atOffsets: offsets)
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .add(let id):
        let ids = state.favorites.map(\.id) + [id]
        state.$favoriteIDs.withLock { $0 = ids }
        return .none

      case .doneTapped:
        return .run { [dismiss] _ in await dismiss() }
      }
    }
  }
}

struct EditFavoritesView: View {
  let store: StoreOf<EditFavoritesFeature>

  var body: some View {
    NavigationStack {
      List {
        Section {
          ForEach(store.favorites) { section in
            SectionRow(section: section)
          }
          .onMove { store.send(.move($0, $1)) }
          .onDelete { store.send(.delete($0)) }
        } header: {
          Text("المفضلة")
        } footer: {
          Text("اسحب لإعادة الترتيب.")
        }

        ForEach(store.others) { group in
          Section(group.title) {
            ForEach(group.sections) { section in
              Button {
                store.send(.add(section.id))
              } label: {
                HStack {
                  SectionRow(section: section)
                  Spacer()
                  Image(systemName: "plus.circle.fill").foregroundStyle(.green)
                }
              }
              .foregroundStyle(.primary)
              .accessibilityLabel("أضف \(section.title) إلى المفضلة")
            }
          }
        }
      }
      .environment(\.editMode, .constant(.active))
      .navigationTitle("تعديل المفضلة")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { store.send(.doneTapped) }
            .keyboardShortcut(.defaultAction)
        }
      }
    }
  }
}
