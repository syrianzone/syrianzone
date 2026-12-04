import ComposableArchitecture
import SwiftUI

// MARK: - Custom link form

/// Adds or edits one of the person's links (the website's `AddLinkDialog`
/// and `EditLinkDialog`). Home saves what it hands back.
@Reducer
struct CustomLinkFormFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.dismiss) private var dismiss
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// The link being edited; nil while adding one.
    var original: CustomLink?
    var draft = CustomLinkDraft()
    var urlError: String?
    var confirmsDelete = false

    init(link: CustomLink? = nil) {
      original = link
      draft = link.map(CustomLinkDraft.init(link:)) ?? CustomLinkDraft()
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case cancelTapped
    case saveTapped
    case deleteTapped
    case deleteConfirmed
    case delegate(Delegate)

    @CasePathable
    enum Delegate {
      case save(CustomLink)
      case delete(String)
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        // An edit clears the address's error, as on the website.
        state.draft.icon = String(state.draft.icon.prefix(CustomLinkDraft.iconLength))
        state.urlError = nil
        return .none

      case .cancelTapped:
        return .run { [dismiss] _ in await dismiss() }

      case .saveTapped:
        guard state.draft.isComplete else { return .none }
        if let problem = state.draft.urlProblem {
          state.urlError = problem
          return .none
        }
        let link = state.original ?? CustomLink(id: uuid().uuidString.lowercased(), url: "")
        return .send(.delegate(.save(state.draft.applied(to: link))))

      case .deleteTapped:
        state.confirmsDelete = true
        return .none

      case .deleteConfirmed:
        guard let id = state.original?.id else { return .none }
        return .send(.delegate(.delete(id)))

      case .delegate:
        return .none
      }
    }
  }
}

// MARK: - View

struct CustomLinkFormView: View {
  @Bindable var store: StoreOf<CustomLinkFormFeature>
  @FocusState private var focus: Field?

  private enum Field {
    case name, url, icon
  }

  var body: some View {
    NavigationStack {
      Form {
        Section("الاسم") {
          TextField("اسم الرابط", text: $store.draft.name)
            .focused($focus, equals: .name)
            .submitLabel(.next)
            .onSubmit { focus = .url }
        }
        Section {
          TextField("https://example.com", text: $store.draft.url)
            .keyboardType(.URL)
            .textContentType(.URL)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .environment(\.layoutDirection, .leftToRight)
            .focused($focus, equals: .url)
            .submitLabel(.next)
            .onSubmit { focus = .icon }
          if let error = store.urlError {
            Text(error).font(.caption).foregroundStyle(.red)
          }
        } header: {
          Text("الرابط (URL)")
        }
        Section {
          TextField("تلقائي (Favicon)", text: $store.draft.icon)
            .focused($focus, equals: .icon)
            .submitLabel(.done)
            .onSubmit { store.send(.saveTapped) }
        } header: {
          Text("أيقونة أو Emoji (اختياري)")
        } footer: {
          Text("اتركها فارغة لجلب أيقونة الموقع تلقائياً.")
        }
        if store.original != nil {
          Section {
            Button("حذف الرابط", systemImage: "trash", role: .destructive) {
              store.send(.deleteTapped)
            }
          }
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .navigationTitle(store.original == nil ? "إضافة رابط مخصص" : "تعديل الرابط المخصص")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("إلغاء") { store.send(.cancelTapped) }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button(store.original == nil ? "حفظ" : "حفظ التعديلات") { store.send(.saveTapped) }
            .disabled(!store.draft.isComplete)
        }
      }
      .confirmationDialog("حذف هذا الرابط؟", isPresented: $store.confirmsDelete, titleVisibility: .visible) {
        Button("حذف", role: .destructive) { store.send(.deleteConfirmed) }
        Button("إلغاء", role: .cancel) {}
      }
      .sensoryFeedback(.error, trigger: store.urlError) { $1 != nil }
      .onAppear {
        if store.original == nil {
          focus = .name
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }
}

// MARK: - Home settings

/// The website's home settings: which widgets show, the place for the times
/// and the weather, and the governorate for the events. Every change saves
/// at once, so the sheet has only a done button.
struct HomeSettingsView: View {
  let store: StoreOf<HomeFeature>
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section("عرض وإخفاء الودجات") {
          toggle("الطقس", .weather, isOn: store.showsWeather)
          toggle("الصلاة", .prayerTimes, isOn: store.showsPrayerTimes)
          toggle("الفعاليات", .events, isOn: store.showsEvents)
        }
        Section {
          Picker("مدينة المواقيت والطقس", selection: Binding(
            get: { store.governorate },
            set: { store.send(.governorateSelected($0)) }
          )) {
            ForEach(SyrianGovernorate.allCases) { governorate in
              Text(governorate.nameAr).tag(governorate)
            }
          }
        } header: {
          Text("موقع مواقيت الصلاة والطقس")
        } footer: {
          Text("تُستخدم للمواقيت والطقس معاً، هنا وفي الروزنامة.")
        }
        Section {
          Picker("محافظة الفعاليات", selection: Binding(
            get: { store.eventsGovernorate },
            set: { store.send(.eventsGovernorateSelected($0)) }
          )) {
            Text("كل المحافظات").tag("all")
            ForEach(SyrianGovernorate.allCases) { governorate in
              Text(governorate.nameAr).tag(governorate.rawValue)
            }
          }
        } header: {
          Text("محافظة الفعاليات")
        } footer: {
          Text("تُستخدم لعرض فعاليات محافظتك في الصفحة الرئيسية.")
        }
      }
      .navigationTitle("إعدادات الرئيسية")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { dismiss() }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }

  private func toggle(_ title: String, _ widget: HomeFeature.Widget, isOn: Bool) -> some View {
    Toggle(title, isOn: Binding(
      get: { isOn },
      set: { store.send(.widgetToggled(widget, $0)) }
    ))
  }
}
