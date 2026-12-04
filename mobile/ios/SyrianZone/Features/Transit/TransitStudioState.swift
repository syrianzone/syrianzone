import ComposableArchitecture
import MapKit

// The studio's state changes that need no dependency, and its dialogs, kept
// apart from the reducer so that each file stays short.

extension TransitStudioFeature {
  enum Mode: Equatable, Sendable {
    case idle
    /// A tap adds a point to the line; each point can be dragged or removed.
    case line
    /// A tap adds a stop on the line.
    case stops
  }

  /// What the success panel says about the draft just sent.
  struct Submitted: Equatable, Sendable {
    let id: Int?
    let wasEdit: Bool
  }
}

extension TransitStudioFeature.State {
  /// Ends drawing. A line needs two points. Each stop goes to its nearest
  /// point of the finished line, which is checked against the published
  /// ones, as the website does.
  mutating func finishMode() {
    if mode == .line {
      guard draft.line.count >= 2 else {
        problems[.line] = "يجب رسم نقطتين على الأقل"
        return
      }
      draft.snapStops()
      let published = (reference?.lines ?? [])
        .filter { $0.id != draft.editingRouteID }
        .map { $0.paths.joined().map(StudioPoint.init) }
      overlapsPublished = StudioGeometry.overlapsPublished(draft.line, routes: published)
    }
    mode = .idle
  }

  /// Shows another draft as it is. A send still out answers to nothing.
  mutating func take(_ draft: TransitStudioDraft) {
    self.draft = draft
    draftSerial += 1
    submitted = nil
    closedDraft = false
    mode = .idle
  }

  /// Starts a new route in the same city.
  mutating func reset() {
    var blank = TransitStudioDraft()
    blank.cityID = draft.cityID
    take(blank)
    problems = [:]
    message = nil
    notice = nil
    overlapsPublished = false
  }
}

extension ConfirmationDialogState {
  /// Asks before another draft takes the place of one with work in it. The
  /// draft is stored on the device only, so the replaced one is gone.
  static func replacing(_ action: Action) -> Self {
    ConfirmationDialogState {
      TextState("استبدال المسودة الحالية؟")
    } actions: {
      ButtonState(role: .destructive, action: action) { TextState("استبدال") }
      ButtonState(role: .cancel) { TextState("إلغاء") }
    } message: {
      TextState("سيُحذف من هذا الجهاز ما في المسودة الحالية من خط ومحطات وتفاصيل. ما أرسلته يبقى في «مساهماتي».")
    }
  }
}

extension ConfirmationDialogState where Action == TransitStudioFeature.Action.Confirmation {
  static var redrawing: Self {
    ConfirmationDialogState {
      TextState("إعادة رسم المسار؟")
    } actions: {
      ButtonState(role: .destructive, action: .redraw) { TextState("إعادة الرسم") }
      ButtonState(role: .cancel) { TextState("إلغاء") }
    } message: {
      TextState("سيُحذف الخط المرسوم حالياً وتبدأ الرسم من جديد.")
    }
  }

  static var resetting: Self {
    ConfirmationDialogState {
      TextState("إعادة ضبط المسودة؟")
    } actions: {
      ButtonState(role: .destructive, action: .reset) { TextState("إعادة الضبط") }
      ButtonState(role: .cancel) { TextState("إلغاء") }
    } message: {
      TextState("سيُحذف الخط والمحطات والتفاصيل التي أدخلتها.")
    }
  }
}
