import ComposableArchitecture
import SwiftUI

// MARK: - View

struct BoardView: View {
  let store: StoreOf<BoardFeature>
  @Environment(\.scenePhase) private var scenePhase
  /// The website's 76 pixel row, growing with the text size.
  @ScaledMetric(relativeTo: .body) private var rowHeight: CGFloat = 76

  #if DEBUG
  /// scripts/screenshots.sh photographs one screenful a link, and reaches
  /// nothing behind a tap. So its link can ask more of the board:
  /// `board?show=66` opens it scrolled 66% of the way down, `board?edit=1`
  /// with the editor open, `board?edit=w_clock` on that widget's settings.
  static func screenshotOption(_ name: String) -> String? {
    UserDefaults.standard.string(forKey: "link")
      .flatMap { URLComponents(string: $0) }?
      .queryItems?
      .first { $0.name == name }?
      .value
  }

  private static let screenshotAnchor = screenshotOption("show").flatMap { Double($0) }.map { UnitPoint(x: 0.5, y: $0 / 100) }
  @State private var isEditing = BoardView.screenshotOption("edit") != nil
  #else
  @State private var isEditing = false
  #endif

  var body: some View {
    let document = store.document
    // Once a minute is enough for the day and the next prayer; the clock and
    // the timer tick inside their own cards.
    TimelineView(.everyMinute) { context in
      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          if store.previous != nil {
            VStack(alignment: .leading, spacing: 8) {
              Text("تم استبدال هذه اللوحة بنسخة أحدث من جهاز آخر").font(.subheadline)
              HStack(spacing: 12) {
                Button("استعادة النسخة السابقة") { store.send(.restoreTapped) }
                  .buttonStyle(.bordered)
                Button("تجاهل") { store.send(.keepTapped) }
              }
              .controlSize(.small)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
          }
          if let unsaved = store.unsaved {
            // Not an alarm: the device already has the board.
            Button { store.send(.retrySaveTapped) } label: {
              Label {
                VStack(alignment: .leading, spacing: 2) {
                  Text("غير محفوظ في الحساب، اضغط لإعادة المحاولة")
                  Text(unsaved).font(.caption)
                }
                .multilineTextAlignment(.leading)
              } icon: {
                Image(systemName: "icloud.slash")
              }
              .font(.footnote)
            }
            .foregroundStyle(.secondary)
          }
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
                BoardWidgetView(store: store, widget: widget, now: context.date)
              }
            }
          }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
      }
      #if DEBUG
      .defaultScrollAnchor(Self.screenshotAnchor)
      #endif
    }
    .refreshable { await store.send(.refresh).finish() }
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
    .task(id: store.account?.id) { store.send(.task) }
    .onChange(of: scenePhase) { _, phase in
      if phase == .active {
        store.send(.becameActive)
      }
    }
  }
}
