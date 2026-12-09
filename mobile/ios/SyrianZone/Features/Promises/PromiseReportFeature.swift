import ComposableArchitecture
import SwiftUI

/// Tells the editors what has happened to a promise, or what its page gets
/// wrong (the website's report dialog). Signed-in only. A report goes to the
/// review queue, and nothing is published before an editor accepts it.
@Reducer
struct PromiseReportFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.promisesClient) private var promisesClient
  @Dependency(\.dismiss) private var dismiss

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let number: Int
    let kind: PromiseReportKind
    var text = ""
    var sourceURL = ""
    var isSending = false
    var error: String?
    /// The server's errors by the field they are about (`body`, `source_url`).
    var fieldErrors: [String: String] = [:]

    @Shared(.account) var account

    init(number: Int, kind: PromiseReportKind) {
      self.number = number
      self.kind = kind
    }

    /// The screen moved to another stack and took the send with it. The
    /// request can still have reached the server, so the form says so: a
    /// second send would be a duplicate in the editors' queue.
    mutating func abandonInFlight() {
      guard isSending else { return }
      isSending = false
      error = "انقطع الإرسال قبل وصول الردّ، وربما وصلت رسالتك. لا تُعد إرسالها الآن حتى لا تتكرر."
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case cancelTapped
    case sendTapped
    /// With the server's thanks.
    case sent(String)
    case refused(message: String, fields: [String: String])
    /// The server no longer accepts this account's token.
    case sessionEnded(String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding, .sent:
        return .none

      case .cancelTapped:
        // Closing now would drop the answer of a send on its way.
        guard !state.isSending else { return .none }
        return .run { [dismiss] _ in await dismiss() }

      case .sendTapped:
        guard !state.isSending, state.account != nil else { return .none }
        state.isSending = true
        state.error = nil
        state.fieldErrors = [:]
        // The body the website sends: the text as written, and no link as null.
        let sourceURL = state.sourceURL.isEmpty ? nil : state.sourceURL
        return .run { [promisesClient, dismiss, number = state.number, kind = state.kind, text = state.text] send in
          let thanks = try await promisesClient.report(number, kind, text, sourceURL)
          await send(.sent(thanks))
          await dismiss()
        } catch: { error, send in
          if let ended = error as? AccountError, ended == .signedOut || ended == .banned {
            await send(.sessionEnded(ended.errorDescription ?? "انتهت جلستك. سجّل الدخول من جديد."))
          } else {
            let refusal = error as? PromiseReportRefusal
            await send(.refused(message: refusal?.message ?? "تعذّر الإرسال. تحقّق من اتصالك ثم أعد المحاولة.", fields: refusal?.fields ?? [:]))
          }
        }

      case .refused(let message, let fields):
        state.isSending = false
        state.fieldErrors = fields
        // A field's error is said under the field, not twice. An error
        // about anything else has no field to sit under.
        state.error = fields.keys.contains { $0 == "body" || $0 == "source_url" } ? nil : message
        return .none

      case .sessionEnded(let message):
        // Signed out here too: the send button goes, so a retry cannot loop
        // on a refused token. The sheet stays open with what was written.
        state.isSending = false
        state.error = message
        state.$account.withLock { $0 = nil }
        return .none
      }
    }
  }
}

extension PromiseReportKind {
  var title: String {
    self == .progress ? "أرسل تحديثاً" : "أبلغ عن خطأ"
  }

  var symbol: String {
    self == .progress ? "plus.bubble" : "flag"
  }

  fileprivate var sheetTitle: String {
    self == .progress ? "أرسل تحديثاً عن هذا الوعد" : title
  }

  fileprivate var explanation: String {
    self == .progress
      ? "هل تحقق شيء منه، أو أُعلن عن تأجيله، أو صدر ردّ رسمي؟ أرفق رابطاً يثبت ذلك، وسيراجعه المحررون قبل إضافته إلى سجل الوعد."
      : "تاريخ خاطئ، أو اقتباس غير دقيق، أو رابط لا يعمل؟ أخبرنا وسنصححه."
  }

  fileprivate var textLabel: String {
    self == .progress ? "ما الذي حدث؟" : "ما الخطأ؟"
  }

  fileprivate var sourceLabel: String {
    self == .progress ? "رابط المصدر (مطلوب)" : "رابط يوضّح التصحيح (اختياري)"
  }
}

struct PromiseReportSheet: View {
  @Bindable var store: StoreOf<PromiseReportFeature>
  @FocusState private var writing: Bool

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField(store.kind.textLabel, text: $store.text, axis: .vertical)
            .lineLimit(4...10)
            .focused($writing)
        } header: {
          Text(store.kind.explanation).textCase(nil)
        } footer: {
          fieldError("body")
        }

        Section {
          TextField("https://", text: $store.sourceURL)
            .keyboardType(.URL)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.send)
            .onSubmit { store.send(.sendTapped) }
            .environment(\.layoutDirection, .leftToRight)
        } header: {
          Text(store.kind.sourceLabel)
        } footer: {
          fieldError("source_url")
        }

        if let error = store.error {
          Section {
            Text(error).foregroundStyle(.red)
          }
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .navigationTitle(store.kind.sheetTitle)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("إلغاء") { store.send(.cancelTapped) }
            .disabled(store.isSending)
        }
        ToolbarItem(placement: .confirmationAction) {
          if store.isSending {
            ProgressView()
          } else {
            Button("إرسال") { store.send(.sendTapped) }
              .disabled(store.text.isEmpty || store.account == nil)
          }
        }
      }
      .task { writing = true }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .interactiveDismissDisabled(store.isSending)
  }

  @ViewBuilder
  private func fieldError(_ field: String) -> some View {
    if let error = store.fieldErrors[field] {
      Text(error).font(.caption).foregroundStyle(.red)
    }
  }
}
