import ComposableArchitecture
import SwiftUI

// What every widget is drawn with: the card, and the short notes a widget
// shows inside it instead of its content.

/// One widget on the board, by its type.
struct BoardWidgetView: View {
  let store: StoreOf<BoardFeature>
  let widget: BoardWidget
  /// The minute, for the widgets whose answer is a day's.
  let now: Date

  var body: some View {
    let query = store.state.query(for: widget, day: SyriaCalendar.isoDay(now))
    switch widget.d {
    case "clock": BoardClockWidget(config: widget.c)
    case "notes": BoardNotesWidget(store: store, widget: widget)
    case "todo": BoardTodoWidget(store: store, widget: widget)
    case "pomodoro": BoardPomodoroWidget(config: widget.c)
    case "quran": BoardQuranWidget()
    case "places-nearby": BoardNearbyWidget(store: store, query: query, now: now)
    default:
      if let query {
        BoardDataWidget(store: store, query: query, now: now)
      } else {
        // A type this build does not know: it keeps its place in the document.
        BoardTile(title: "ويدجت غير معروف", systemImage: "questionmark.circle", alignment: .center) {
          VStack(spacing: 4) {
            BoardTileNote(text: "هذا الويدجت غير متوفر في هذه النسخة")
            Text(widget.d)
              .font(.caption.monospaced())
              .foregroundStyle(.tertiary)
              .environment(\.layoutDirection, .leftToRight)
          }
        }
      }
    }
  }
}

/// A widget's card: its title, and its content in the room the grid gives it.
/// Content taller than the card scrolls inside it.
struct BoardTile<Content: View>: View {
  let title: String
  let systemImage: String
  /// Where content smaller than the card sits.
  var alignment: Alignment = .top
  /// False for a widget that manages its own scrolling (a text editor).
  var scrolls = true
  @ViewBuilder let content: () -> Content

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Label(title, systemImage: systemImage)
        .font(.caption.weight(.semibold))
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .padding(.horizontal, 12)
        .padding(.top, 8)
        .padding(.bottom, 4)
      if scrolls {
        ViewThatFits(in: .vertical) {
          content().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
          ScrollView { content().frame(maxWidth: .infinity) }
        }
      } else {
        content().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(Color(.secondarySystemGroupedBackground))
    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
  }
}

/// A line a widget shows in place of its content: nothing here yet, could
/// not load, needs something first. With a button when there is a way out.
struct BoardTileNote: View {
  let text: String
  var button: String?
  var systemImage = "arrow.clockwise"
  var action: () -> Void = {}

  var body: some View {
    VStack(spacing: 8) {
      Text(text)
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
      if let button {
        Button(button, systemImage: systemImage, action: action)
          .buttonStyle(.bordered)
          .controlSize(.small)
          .labelStyle(.titleAndIcon)
      }
    }
    .padding(12)
  }
}

/// The website's grid: 2, 6 or 12 columns by the width at hand, rows of one
/// height, widgets placed in list order (`BoardLayout`). SwiftUI mirrors a
/// layout in a right-to-left environment, so the first widget lands on the
/// right, as on the website.
struct BoardGrid: Layout {
  let sizes: [BoardSize]
  let rowHeight: CGFloat
  var gap: CGFloat = 12

  func sizeThatFits(proposal: ProposedViewSize, subviews _: Subviews, cache _: inout ()) -> CGSize {
    let width = proposal.width ?? 0
    let rows = frames(width).map { $0.row + $0.rows }.max() ?? 0
    return CGSize(width: width, height: max(0, CGFloat(rows) * (rowHeight + gap) - gap))
  }

  func placeSubviews(in bounds: CGRect, proposal _: ProposedViewSize, subviews: Subviews, cache _: inout ()) {
    let columns = CGFloat(BoardLayout.columns(forWidth: bounds.width))
    let cell = (bounds.width - gap * (columns - 1)) / columns
    for (subview, frame) in zip(subviews, frames(bounds.width)) {
      subview.place(
        at: CGPoint(x: bounds.minX + CGFloat(frame.column) * (cell + gap), y: bounds.minY + CGFloat(frame.row) * (rowHeight + gap)),
        proposal: ProposedViewSize(width: CGFloat(frame.span) * (cell + gap) - gap, height: CGFloat(frame.rows) * (rowHeight + gap) - gap)
      )
    }
  }

  private func frames(_ width: CGFloat) -> [BoardLayout.Frame] {
    BoardLayout.pack(sizes, columns: BoardLayout.columns(forWidth: width))
  }
}
