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
    var categoryID: String?

    /// `query` pre-fills the search, as the web's `/phonebook?q=` links do.
    init(query: String = "") {
      self.query = query
    }

    var categories: [PhonebookCategory] {
      (phonebook?.categories ?? []).sorted { $0.orderColumn < $1.orderColumn }
    }

    var results: [PhonebookEntry] {
      PhonebookDirectory.results(phonebook?.entries ?? [], categoryID: categoryID, query: query)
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

extension PhonebookEntry: PhonebookListing {}

struct PhonebookView: View {
  @Bindable var store: StoreOf<PhonebookFeature>

  var body: some View {
    let results = store.results
    LoadingContainer(
      state: store.loading,
      isEmpty: store.phonebook?.entries.isEmpty ?? true,
      emptyTitle: "لا توجد أرقام في الدليل بعد"
    ) {
      store.send(.retryTapped)
    } content: {
      List {
        Section {
          ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
              CategoryChip(title: "الكل", selected: store.categoryID == nil) { store.categoryID = nil }
              ForEach(store.categories, id: \.id) { category in
                CategoryChip(title: category.labelAr, selected: store.categoryID == category.id) {
                  store.categoryID = store.categoryID == category.id ? nil : category.id
                }
              }
            }
            .padding(.vertical, 4)
          }
        }
        .chipRowSection()

        if results.isEmpty {
          ContentUnavailableView {
            Label("لا توجد أرقام مطابقة", systemImage: "magnifyingglass")
          } description: {
            Text("جرّب تعديل كلمات البحث أو خيارات التصفية.")
          } actions: {
            Button("مسح التصفية") {
              store.query = ""
              store.categoryID = nil
            }
            .buttonStyle(.bordered)
          }
          .listRowBackground(Color.clear)
        } else {
          Section(PhonebookDirectory.count(results.count)) {
            ForEach(results, id: \.id) { entry in
              let saved = SavedItem(kind: .phone(entry), title: entry.nameAr, subtitle: entry.number)
              PhonebookRow(entry: entry)
                .swipeActions(edge: .leading) {
                  SaveItemButton(item: saved).tint(.blue)
                }
                .contextMenu {
                  Button("نسخ الرقم", systemImage: "doc.on.doc") {
                    UIPasteboard.general.string = entry.number
                  }
                  if let source = Site.url(entry.sourceUrl) {
                    Link(destination: source) {
                      Label("المصدر", systemImage: "arrow.up.forward.square")
                    }
                  }
                  SaveItemButton(item: saved)
                }
            }
          }
        }

        PhonebookNotes()
      }
    }
    .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "ابحث بالجهة أو القسم أو الرقم…")
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("دليل الهاتف")
    .freshness("phonebook")
    .task { await store.send(.task).finish() }
  }
}

private struct PhonebookRow: View {
  let entry: PhonebookEntry
  @Environment(\.dynamicTypeSize) private var typeSize

  var body: some View {
    // At the accessibility sizes the buttons go under the text, so the
    // number has the width of the row. It can wrap, and is never cut.
    if typeSize.isAccessibilitySize {
      VStack(alignment: .leading, spacing: 8) {
        text
        buttons
      }
    } else {
      HStack(spacing: 8) {
        text
        Spacer(minLength: 0)
        buttons
      }
    }
  }

  private var text: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(entry.nameAr).font(.body.weight(.medium)).lineLimit(3)
      Text(entry.categoryAr).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      Text(PhoneNumber.isolated(entry.number))
        .font(.subheadline.monospacedDigit().weight(.semibold))
    }
    .accessibilityElement(children: .combine)
  }

  private var buttons: some View {
    HStack(spacing: 8) {
      ContactButton(
        url: entry.telURL,
        symbol: "phone.fill",
        label: "اتصال هاتفي بـ \(entry.nameAr)",
        color: .accentColor
      )
      if entry.isWhatsapp {
        ContactButton(
          url: entry.whatsAppURL,
          symbol: "message.fill",
          label: "مراسلة \(entry.nameAr) عبر واتساب",
          color: .green
        )
      }
    }
  }
}

/// One round call or message button. Borderless, so a row with two keeps
/// each tap its own.
private struct ContactButton: View {
  let url: URL?
  let symbol: String
  let label: String
  let color: Color
  @Environment(\.openURL) private var openURL

  var body: some View {
    if let url {
      Button {
        openURL(url)
      } label: {
        Image(systemName: symbol)
          .foregroundStyle(color)
          // The circle does not grow, so the glyph stops growing inside it.
          .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
          .frame(width: 44, height: 44)
          .background(color.opacity(0.15), in: Circle())
      }
      .buttonStyle(.borderless)
      .accessibilityLabel(label)
    }
  }
}

/// The web's notes on where the numbers come from, and its links to each
/// governorate's emergency numbers.
private struct PhonebookNotes: View {
  @Environment(\.openURL) private var openURL

  var body: some View {
    Section {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(GovernorateFacts.all) { governorate in
            CategoryChip(title: "طوارئ \(governorate.nameAr)", selected: false) {
              if let url = Site.url("/governorates/\(governorate.id)") {
                openURL(url)
              }
            }
          }
        }
        .padding(.vertical, 4)
      }
      .chipRowSection()
    } header: {
      Text("أرقام الطوارئ والخدمات حسب المحافظة")
    }

    Section {
      if let url = Site.url("/governorates") {
        Link("دليل المحافظات السورية", destination: url)
      }
    } footer: {
      VStack(alignment: .leading, spacing: 4) {
        Text("ملاحظات حول أرقام الدليل الخدمي").bold()
        Text("جُمع هذا الدليل ودُقّق من القرارات والبيانات الرسمية الصادرة عن الوزارات ومجالس المحافظات السورية. يرجى الملاحظة أن بعض الأرقام مخصصة للتواصل عبر قنوات المراسلة الفورية (مثل واتساب)، بينما تعمل الأرقام المختصرة وخطوط الهاتف الأرضي للاستجابة السريعة على مستوى الشبكات المحلية.")
      }
    }
  }
}

extension PhonebookEntry {
  /// What a saved number opens from Home: WhatsApp for a WhatsApp number,
  /// otherwise the phone app.
  var callURL: URL? {
    isWhatsapp ? whatsAppURL : telURL
  }

  var telURL: URL? {
    URL(string: "tel:\(PhoneNumber.dialable(number))")
  }

  var whatsAppURL: URL? {
    URL(string: "https://wa.me/\(PhoneNumber.whatsApp(number))")
  }
}
