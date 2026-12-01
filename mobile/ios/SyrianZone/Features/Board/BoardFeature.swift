import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<BoardDocument?>.Default {
  /// The person's boards, in the website's document format. nil until the
  /// first edit: an untouched board is the seeded one and is never stored, so
  /// it can never pass for newer than a board the person made elsewhere.
  static var boardDocument: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "board.json")), default: nil]
  }
}

/// لوح: the person's own board (the web's /board): widgets on a grid, kept
/// on the device in the document format the website reads and writes.
@Reducer
struct BoardFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.date.now) private var now
  @Dependency(\.uuid) private var uuid

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.boardDocument) var stored
    /// The last edit was refused: it would have made the document larger
    /// than an account stores.
    var isFull = false

    var document: BoardDocument {
      stored ?? BoardWidgets.seeded
    }
  }

  // MARK: - Action

  enum Action {
    case dashboardSelected(String)
    case dashboardAdded
    case dashboardRenamed(String)
    case dashboardRemoved
    /// A widget type from the gallery, by its id.
    case widgetAdded(String)
    case widgetRemoved(String)
    case widgetMoved(String, to: String)
    case widgetResized(String, BoardSize)
    case widgetConfigured(String, [String: BoardJSON])
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .dashboardSelected(let id):
        edit(&state) { $0.selectDashboard(id) }

      case .dashboardAdded:
        let id = newID("d")
        edit(&state) { $0.addDashboard(named: "لوحة جديدة", id: id) }

      case .dashboardRenamed(let name):
        let id = state.document.activeId
        edit(&state) { $0.renameDashboard(id, to: name) }

      case .dashboardRemoved:
        let id = state.document.activeId
        edit(&state) { $0.removeDashboard(id) }

      case .widgetAdded(let type):
        guard let definition = BoardWidgets.definition(type) else { return .none }
        let id = newID("w")
        edit(&state) { $0.addWidget(definition, id: id) }

      case .widgetRemoved(let id):
        edit(&state) { $0.removeWidget(id) }

      case .widgetMoved(let id, let target):
        edit(&state) { $0.moveWidget(id, to: target) }

      case .widgetResized(let id, let size):
        edit(&state) { $0.resizeWidget(id, to: size) }

      case .widgetConfigured(let id, let patch):
        edit(&state) { $0.configureWidget(id, patch) }
      }
      return .none
    }
  }

  /// One edit: stamped and stored, unless it changed nothing or would grow
  /// the document past what an account stores (a board the website could
  /// not save is not one the app should make).
  private func edit(_ state: inout State, _ change: (inout BoardDocument) -> Void) {
    let before = state.document
    var document = before
    change(&document)
    guard document != before else { return }
    document.updatedAt = BoardDocument.stamp(now)
    state.isFull = !document.fitsAccount && document.requestBody.count > before.requestBody.count
    if !state.isFull {
      let edited = document
      state.$stored.withLock { $0 = edited }
    }
  }

  /// `w_3f9a1c2e`, in the shape of the website's ids.
  private func newID(_ prefix: String) -> String {
    "\(prefix)_\(uuid().uuidString.prefix(8).lowercased())"
  }
}

// MARK: - View

struct BoardView: View {
  let store: StoreOf<BoardFeature>
  @State private var isEditing = false
  /// The website's 76 pixel row, growing with the text size.
  @ScaledMetric(relativeTo: .body) private var rowHeight: CGFloat = 76

  var body: some View {
    let document = store.document
    ScrollView {
      VStack(alignment: .leading, spacing: 12) {
        if store.isFull {
          Label("بلغت اللوحة أكبر حجم يحفظه الحساب. احذف نصاً أو ويدجت لتضيف غيره.", systemImage: "exclamationmark.triangle.fill")
            .font(.footnote)
            .foregroundStyle(.orange)
        }
        if document.dashboards.count > 1 {
          ScrollView(.horizontal) {
            HStack(spacing: 8) {
              ForEach(document.dashboards) { dashboard in
                CategoryChip(title: dashboard.name, selected: dashboard.id == document.activeId) {
                  store.send(.dashboardSelected(dashboard.id))
                }
              }
            }
          }
          .scrollIndicators(.hidden)
          .chipRowBleed(16)
        }
        if document.active.widgets.isEmpty {
          ContentUnavailableView {
            Label("اللوحة فارغة", systemImage: "rectangle.3.group")
          } description: {
            Text("أضف ما تريد أن تراه كل يوم: الطقس، مواقيت الصلاة، مهامك، الأخبار.")
          } actions: {
            Button("إضافة ويدجت", systemImage: "plus") { isEditing = true }
              .buttonStyle(.borderedProminent)
              .labelStyle(.titleAndIcon)
          }
        } else {
          BoardGrid(sizes: document.active.widgets.map { BoardSize(w: $0.w, h: $0.h) }, rowHeight: rowHeight) {
            ForEach(document.active.widgets) { widget in
              BoardWidgetView(store: store, widget: widget)
            }
          }
        }
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 12)
    }
    .background(Color(.systemGroupedBackground))
    .scrollDismissesKeyboard(.interactively)
    .navigationTitle("لوح")
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        Button("تخصيص", systemImage: "slider.horizontal.3") { isEditing = true }
      }
    }
    .sheet(isPresented: $isEditing) {
      BoardEditor(store: store)
    }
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
