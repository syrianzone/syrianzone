import ComposableArchitecture
import SwiftUI

// The widgets that read nothing from the network: clock, notes, to-do and
// pomodoro. What a person types lives in the widget's settings in the
// document, so it is stored with every change and travels with the board.

// MARK: - Clock

/// The time on this device's clock, and the date in Syria's month names.
struct BoardClockWidget: View {
  let config: [String: BoardJSON]

  var body: some View {
    BoardTile(title: "الساعة", systemImage: "clock", alignment: .center, scrolls: false) {
      TimelineView(.everyMinute) { context in
        let time = Text(Self.time(context.date, twelveHour: config["format"]?.text == "12")).monospacedDigit()
        // One row high there is room for the time alone.
        ViewThatFits(in: .vertical) {
          if config["showDate"]?.bool ?? true {
            VStack(spacing: 4) {
              time.font(.system(.largeTitle, design: .rounded).weight(.semibold))
              Text(Self.date(context.date)).font(.caption).foregroundStyle(.secondary)
            }
            .padding(8)
          }
          time.font(.system(.largeTitle, design: .rounded).weight(.semibold))
          time.font(.system(.title2, design: .rounded).weight(.semibold))
        }
      }
    }
  }

  private static func time(_ date: Date, twelveHour: Bool) -> String {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "ar@numbers=latn")
    formatter.dateFormat = twelveHour ? "h:mm a" : "HH:mm"
    return formatter.string(from: date)
  }

  /// `الخميس، 10 أيلول 2026`, as the website's clock writes it.
  private static func date(_ date: Date) -> String {
    let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .weekday], from: date)
    return "\(SyriaCalendar.weekdays[(parts.weekday ?? 1) - 1])، \(parts.day ?? 1) \(SyriaCalendar.months[(parts.month ?? 1) - 1]) \(parts.year ?? 0)"
  }
}

// MARK: - Notes

/// Plain text, as long as the website's note may be.
struct BoardNotesWidget: View {
  let store: StoreOf<BoardFeature>
  let widget: BoardWidget
  /// What is in the editor. The document holds the same text, unless the
  /// last change was refused.
  @State private var draft = ""

  private static let length = 4000

  var body: some View {
    let stored = widget.c["text"]?.string ?? ""
    BoardTile(title: "ملاحظات", systemImage: "note.text", scrolls: false) {
      TextEditor(text: $draft)
        .font(.subheadline)
        .scrollContentBackground(.hidden)
        .padding(.horizontal, 8)
        .overlay(alignment: .topLeading) {
          if draft.isEmpty {
            Text("اكتب ملاحظاتك هنا")
              .font(.subheadline)
              .foregroundStyle(.tertiary)
              .padding(.horizontal, 12)
              .padding(.top, 8)
              .allowsHitTesting(false)
          }
        }
        .accessibilityLabel("ملاحظات")
    }
    // The account's board, or a restore, can change the text under the editor.
    .onChange(of: stored, initial: true) { _, text in
      if text != draft {
        draft = text
      }
    }
    .onChange(of: draft) { old, new in
      guard new != stored else { return }
      // Text that would pass the limit is refused whole. Cutting it would
      // delete the end of the note that was already there.
      if new.utf16.count > Self.length, new.utf16.count > old.utf16.count {
        draft = old
        return
      }
      store.send(.widgetConfigured(widget.i, ["text": .string(new)]))
      // The board is at the size an account stores: the text was not taken.
      if store.isFull {
        draft = old
      }
    }
  }
}

// MARK: - To-do

struct BoardTodoWidget: View {
  let store: StoreOf<BoardFeature>
  let widget: BoardWidget
  @State private var draft = ""
  @FocusState private var isAdding: Bool

  var body: some View {
    let items = BoardTodoItem.items(in: widget.c)
    let visible = widget.c["hideCompleted"]?.bool == true ? items.filter { !$0.done } : items
    let isFull = items.count >= BoardTodoItem.limit
    BoardTile(title: "مهامي", systemImage: "checklist", scrolls: false) {
      VStack(spacing: 0) {
        HStack(spacing: 8) {
          TextField(isFull ? "بلغت الحد الأقصى للمهام" : "أضف مهمة", text: $draft)
            .font(.subheadline)
            .focused($isAdding)
            .submitLabel(.done)
            .onSubmit { add() }
            .disabled(isFull)
            // The field holds no more than a task may: nothing is cut on adding.
            .onChange(of: draft) { _, text in
              if text.utf16.count > BoardTodoItem.textLength {
                draft = text.clipped(toUTF16: BoardTodoItem.textLength)
              }
            }
          Text("متبقّي \(items.filter { !$0.done }.count)")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        Divider()
        ScrollView {
          if visible.isEmpty {
            BoardTileNote(text: "لا توجد مهام")
          }
          ForEach(visible) { item in
            row(item)
          }
        }
      }
    }
  }

  private func row(_ item: BoardTodoItem) -> some View {
    HStack(spacing: 0) {
      Button {
        store.send(.widgetConfigured(widget.i, BoardTodoItem.toggling(item.id, in: widget.c)))
      } label: {
        Label {
          Text(item.text)
            .strikethrough(item.done)
            .foregroundStyle(item.done ? .secondary : .primary)
            .multilineTextAlignment(.leading)
        } icon: {
          Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
            .foregroundStyle(item.done ? Color.accentColor : Color.secondary)
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityAddTraits(item.done ? .isSelected : [])
      Button {
        store.send(.widgetConfigured(widget.i, BoardTodoItem.removing(item.id, from: widget.c)))
      } label: {
        Label("حذف المهمة", systemImage: "xmark")
          .labelStyle(.iconOnly)
          .frame(width: 44, height: 44)
          .contentShape(.rect)
      }
      .buttonStyle(.borderless)
      .foregroundStyle(.secondary)
    }
    .font(.subheadline)
    .padding(.leading, 12)
  }

  private func add() {
    let id = String(UUID().uuidString.prefix(6)).lowercased()
    guard let patch = BoardTodoItem.adding(draft, id: id, to: widget.c) else { return }
    store.send(.widgetConfigured(widget.i, patch))
    // The board is at the size an account stores: the task was not taken,
    // and its text stays in the field.
    guard !store.isFull else { return }
    draft = ""
    // The next task is usually typed straight after this one.
    isAdding = true
  }
}

// MARK: - Pomodoro

/// A work and rest timer. Only the two lengths are settings: the countdown
/// stays on this screen, as on the website, so a half-run timer is never
/// written into the document.
struct BoardPomodoroWidget: View {
  let config: [String: BoardJSON]
  @State private var isRest = false
  /// When the running countdown ends; nil while it is stopped.
  @State private var endsAt: Date?
  /// What was left when it was paused; nil for a whole phase.
  @State private var left: TimeInterval?
  @State private var finished = 0

  var body: some View {
    let minutes = isRest ? min(max(config["rest"]?.int ?? 5, 1), 30) : min(max(config["work"]?.int ?? 25, 5), 90)
    let total = TimeInterval(minutes * 60)
    BoardTile(title: "مؤقّت بومودورو", systemImage: "timer", alignment: .center, scrolls: false) {
      VStack(spacing: 8) {
        Picker("المرحلة", selection: $isRest) {
          Text("عمل").tag(false)
          Text("راحة").tag(true)
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        TimelineView(.periodic(from: .now, by: 1)) { context in
          let seconds = max(0, endsAt.map { $0.timeIntervalSince(context.date) } ?? left ?? total)
          HStack(spacing: 8) {
            Text(String(format: "%02d:%02d", Int(seconds.rounded(.up)) / 60, Int(seconds.rounded(.up)) % 60))
              .font(.system(.title, design: .rounded).weight(.semibold))
              .monospacedDigit()
              .lineLimit(1)
              .minimumScaleFactor(0.6)
            Spacer(minLength: 0)
            Button(endsAt == nil ? "ابدأ" : "إيقاف مؤقت", systemImage: endsAt == nil ? "play.fill" : "pause.fill") {
              toggle(total)
            }
            .buttonStyle(.borderedProminent)
            .disabled(endsAt == nil && left == 0)
            Button("إعادة ضبط", systemImage: "arrow.counterclockwise") { reset() }
              .buttonStyle(.bordered)
          }
          .labelStyle(.iconOnly)
          if left == 0 {
            // In the bar's place: a card two rows high has no room for both.
            Text(endNote)
              .font(.caption)
              .foregroundStyle(.secondary)
              .lineLimit(1)
              .minimumScaleFactor(0.7)
          } else {
            ProgressView(value: total > 0 ? min(1, (total - seconds) / total) : 0)
              .accessibilityHidden(true)
          }
        }
      }
      .padding(.horizontal, 12)
      .padding(.vertical, 8)
    }
    .onChange(of: isRest) { reset() }
    .onChange(of: total) { reset() }
    .task(id: endsAt) {
      guard let endsAt else { return }
      try? await Task.sleep(for: .seconds(max(0, endsAt.timeIntervalSinceNow)))
      guard !Task.isCancelled else { return }
      self.endsAt = nil
      left = 0
      finished += 1
      // Spoken, as the website's notice is: the countdown itself is silent.
      AccessibilityNotification.Announcement(endNote).post()
    }
    .sensoryFeedback(.success, trigger: finished)
  }

  private var endNote: String {
    isRest ? "انتهت الراحة" : "انتهى وقت العمل، حان وقت الراحة"
  }

  private func toggle(_ total: TimeInterval) {
    if let endsAt {
      left = max(0, endsAt.timeIntervalSinceNow)
      self.endsAt = nil
    } else {
      endsAt = Date.now.addingTimeInterval(left ?? total)
    }
  }

  private func reset() {
    endsAt = nil
    left = nil
  }
}
