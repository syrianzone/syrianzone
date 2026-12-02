import ComposableArchitecture
import SwiftUI

/// The two things a signed-in person can send about a place, as the website
/// offers them: a report for the moderators, or a suggested edit they review
/// before it changes the place.
@Reducer
struct PlaceFeedbackFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.mishwarClient) private var mishwarClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    enum Kind: Equatable, Sendable {
      case report, edit
    }

    let kind: Kind
    let placeID: Int
    var reason: PlaceReportReason?
    var details = ""
    var name: String
    var category: PlaceCategory?
    var description: String
    var coordinates: String
    var note = ""
    var coordinatesError: String?
    var sending = false
    var error: String?
    /// The server's thank-you text, once it accepted.
    var thanks: String?
    @Shared(.account) var account

    init(kind: Kind, place: PlaceDetail) {
      self.kind = kind
      placeID = place.id
      name = place.name
      category = PlaceCategory(rawValue: place.category)
      description = place.description
      coordinates = String(format: "%.5f, %.5f", place.lat, place.lng)
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case sendTapped
    case sent(String)
    case failed(MishwarFailure)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .sendTapped:
        guard !state.sending else { return .none }
        state.error = nil
        state.coordinatesError = nil
        let id = state.placeID
        let trimmed = { (text: String) in Optional(text.trimmingCharacters(in: .whitespacesAndNewlines)).nonEmpty }
        switch state.kind {
        case .report:
          guard let reason = state.reason else { return .none }
          let details = trimmed(state.details)
          state.sending = true
          return deliver { [mishwarClient] in
            try await mishwarClient.report(id, reason, details)
          }
        case .edit:
          let point: PlacePoint?
          switch MishwarRules.editedCoordinates(state.coordinates) {
          case .empty: point = nil
          case .point(let typed): point = typed
          case .unreadable:
            state.coordinatesError = MishwarRules.coordinatesFormatHint
            return .none
          }
          let edit = PlaceEdit(
            name: trimmed(state.name),
            category: state.category.flatMap { .init(rawValue: $0.rawValue) },
            description: trimmed(state.description),
            lat: point?.lat,
            lng: point?.lng,
            note: trimmed(state.note)
          )
          state.sending = true
          return deliver { [mishwarClient] in
            try await mishwarClient.suggestEdit(id, edit)
          }
        }

      case .sent(let thanks):
        state.sending = false
        state.thanks = thanks
        return .none

      case .failed(let failure):
        state.sending = false
        state.error = failure.message
        if failure.signedOut {
          state.$account.withLock { $0 = nil }
        }
        return .none
      }
    }
  }

  private func deliver(_ request: @escaping @Sendable () async throws -> String) -> Effect<Action> {
    .run { send in
      try await send(.sent(request()))
    } catch: { error, send in
      await send(.failed(MishwarFailure(error)))
    }
  }
}

// MARK: - View

struct PlaceFeedbackView: View {
  @Bindable var store: StoreOf<PlaceFeedbackFeature>
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Group {
        if let thanks = store.thanks {
          ContentUnavailableView(thanks, systemImage: "checkmark.circle.fill")
            .symbolRenderingMode(.multicolor)
        } else if store.account == nil {
          ContentUnavailableView("انتهت جلستك", systemImage: "person.crop.circle.badge.exclamationmark", description: Text(store.error ?? "سجّل الدخول من جديد من الإعدادات."))
        } else {
          form
        }
      }
      .navigationTitle(store.kind == .report ? "الإبلاغ عن مكان" : "اقتراح تعديل")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        let showsForm = store.thanks == nil && store.account != nil
        ToolbarItem(placement: .cancellationAction) {
          if showsForm {
            Button("إلغاء") { dismiss() }
          }
        }
        ToolbarItem(placement: .confirmationAction) {
          if store.sending {
            ProgressView()
          } else if showsForm {
            Button("إرسال") { store.send(.sendTapped) }
              .disabled(store.kind == .report && store.reason == nil)
          } else {
            Button("تم") { dismiss() }
          }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .interactiveDismissDisabled(store.sending)
    .sensoryFeedback(.success, trigger: store.thanks)
  }

  private var form: some View {
    Form {
      if let error = store.error {
        Section {
          Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
        }
      }
      switch store.kind {
      case .report:
        Section {
          Picker("سبب البلاغ", selection: $store.reason) {
            Text("اختر السبب").tag(PlaceReportReason?.none)
            ForEach(PlaceReportReason.ordered, id: \.self) { reason in
              Text(reason.labelAr).tag(Optional(reason))
            }
          }
          TextField("تفاصيل (اختياري)", text: $store.details, axis: .vertical)
            .lineLimit(3...6)
        } footer: {
          Text("يراجع فريق الإشراف البلاغ ويخفي المكان إن خالف الشروط.")
        }
      case .edit:
        Section {
          TextField("اسم المكان", text: $store.name)
          Picker("التصنيف", selection: $store.category) {
            ForEach(PlaceCategory.allCases, id: \.self) { category in
              Text(category.labelAr).tag(Optional(category))
            }
          }
          TextField("الوصف", text: $store.description, axis: .vertical)
            .lineLimit(3...8)
        } footer: {
          Text("عدّل المعلومات التي تحتاج تصحيحاً أو تحديثاً، وسيراجعها المشرفون قبل تطبيقها على المكان.")
        }
        Section {
          TextField("33.51380, 36.27650", text: $store.coordinates)
            .keyboardType(.numbersAndPunctuation)
            .environment(\.layoutDirection, .leftToRight)
          if let error = store.coordinatesError {
            Text(error).font(.caption).foregroundStyle(.red)
          }
        } header: {
          Text("الإحداثيات (خط العرض، خط الطول)")
        }
        Section("ملاحظة للمشرفين (اختياري)") {
          TextField("مثال: تغيّر اسم المكان أو انتقل إلى شارع آخر", text: $store.note, axis: .vertical)
            .lineLimit(2...4)
        }
      }
    }
    .scrollDismissesKeyboard(.interactively)
    .disabled(store.sending)
  }
}
