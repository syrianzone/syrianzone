import ComposableArchitecture
import SwiftUI

/// دليل الهاتف — emergency, enquiry and public-service numbers, by category.
@Reducer
struct PhonebookFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    var phonebook: Phonebook?
    var loading: LoadingState = .idle
    var query: String

    /// `query` pre-fills the search, as the web's `/phonebook?q=` links do.
    init(query: String = "") {
      self.query = query
    }

    /// Categories in the API's order, each with its entries matching the query.
    var sections: [(category: PhonebookCategory, entries: [PhonebookEntry])] {
      guard let phonebook else { return [] }
      let entries = Dictionary(grouping: phonebook.entries.filter {
        $0.nameAr.matches(query) || $0.nameEn.matches(query) || $0.number.contains(query)
      }, by: \.categoryId)
      return phonebook.categories
        .sorted { $0.orderColumn < $1.orderColumn }
        .compactMap { category in
          entries[category.id].map { (category, $0) }
        }
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(Phonebook)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard state.phonebook == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let phonebook):
        state.loading = .idle
        state.phonebook = phonebook
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("phonebook", policy: .daily, force: force) { [apiClient] in
      try await apiClient.phonebook()
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct PhonebookView: View {
  @Bindable var store: StoreOf<PhonebookFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.phonebook == nil) {
      store.send(.retryTapped)
    } content: {
      List {
        ForEach(store.sections, id: \.category.id) { section in
          Section(section.category.labelAr) {
            ForEach(section.entries, id: \.id) { entry in
              let saved = SavedItem(kind: .phone(entry), title: entry.nameAr, subtitle: entry.number)
              PhonebookRow(entry: entry)
                .swipeActions(edge: .leading) {
                  SaveItemButton(item: saved).tint(.blue)
                }
                .contextMenu {
                  SaveItemButton(item: saved)
                }
            }
          }
        }
      }
      .searchable(text: $store.query, prompt: "ابحث عن جهة أو رقم")
      .refreshable { await store.send(.retryTapped).finish() }
    }
    .navigationTitle("دليل الهاتف")
    .freshness("phonebook")
    .task { await store.send(.task).finish() }
  }
}

private struct PhonebookRow: View {
  let entry: PhonebookEntry

  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text(entry.nameAr)
        Text(entry.number)
          .font(.subheadline.monospacedDigit())
          .foregroundStyle(.secondary)
          .environment(\.layoutDirection, .leftToRight)
      }
      Spacer()
      if let url = entry.callURL {
        Link(destination: url) {
          Image(systemName: entry.isWhatsapp ? "message.fill" : "phone.fill")
            .legibleTint()
            .padding(10)
            .background(.tint.opacity(0.18), in: Circle())
        }
        .accessibilityLabel(entry.isWhatsapp ? "مراسلة \(entry.nameAr) عبر واتساب" : "اتصال بـ \(entry.nameAr)")
      }
    }
  }
}

extension PhonebookEntry {
  /// `tel:` for a phone number, `wa.me` for a WhatsApp one.
  var callURL: URL? {
    let digits = number.filter { $0.isNumber || $0 == "+" }
    return isWhatsapp ? URL(string: "https://wa.me/\(Self.whatsAppNumber(digits))") : URL(string: "tel:\(digits)")
  }

  /// `wa.me` takes international digits only: no `+` or `00`, and a local
  /// Syrian mobile (`09…`, ten digits) gains the 963 code. The web's rule.
  static func whatsAppNumber(_ digits: String) -> String {
    var cleaned = digits
    if cleaned.hasPrefix("00") {
      cleaned.removeFirst(2)
    } else if cleaned.hasPrefix("+") {
      cleaned.removeFirst()
    }
    if cleaned.hasPrefix("09"), cleaned.count == 10 {
      cleaned = "963" + cleaned.dropFirst()
    }
    return cleaned
  }
}
