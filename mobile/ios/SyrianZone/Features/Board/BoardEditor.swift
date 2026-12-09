import ComposableArchitecture
import SwiftUI

/// Edit mode: the open board's widgets in their order (drag to reorder,
/// delete, open a widget's settings), the boards themselves, and the gallery
/// of widgets to add, by category. Every change applies at once, so the board
/// behind the sheet shows it.
struct BoardEditor: View {
  let store: StoreOf<BoardFeature>
  @Environment(\.dismiss) private var dismiss
  #if DEBUG
  @State private var configuring = BoardView.screenshotOption("edit").flatMap { $0.hasPrefix("w_") ? $0 : nil }
  #else
  @State private var configuring: String?
  #endif
  @State private var removing: BoardWidget?
  @State private var isRenaming = false
  @State private var nameDraft = ""
  @State private var isRemovingBoard = false

  var body: some View {
    let document = store.document
    NavigationStack {
      List {
        boardSection(document)
        widgetsSection(document.active)
        ForEach(BoardCategory.allCases) { category in
          gallerySection(category, document)
        }
      }
      .environment(\.editMode, .constant(.active))
      .navigationTitle("تخصيص اللوحة")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { dismiss() }
        }
      }
      .navigationDestination(item: $configuring) { id in
        BoardWidgetSettings(store: store, widgetID: id)
      }
      .alert("اسم اللوحة", isPresented: $isRenaming) {
        TextField("اسم اللوحة", text: $nameDraft)
        Button("حفظ") { store.send(.dashboardRenamed(nameDraft)) }
        Button("إلغاء", role: .cancel) {}
      }
      .confirmationDialog("حذف اللوحة «\(document.active.name)»؟", isPresented: $isRemovingBoard, titleVisibility: .visible) {
        Button("حذف", role: .destructive) { store.send(.dashboardRemoved) }
      } message: {
        Text("ستُحذف كل الويدجت فيها")
      }
      .confirmationDialog(
        "حذف «\(removing.map { Self.title($0) } ?? "")» من اللوحة؟",
        isPresented: Binding(get: { removing != nil }, set: {
          if !$0 {
            removing = nil
          }
        }),
        titleVisibility: .visible,
        presenting: removing
      ) { widget in
        Button("حذف", role: .destructive) { store.send(.widgetRemoved(widget.i)) }
      } message: { _ in
        Text("ستُفقد إعدادات هذا الويدجت وما كتبته فيه")
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }

  private static func title(_ widget: BoardWidget) -> String {
    BoardWidgets.definition(widget.d)?.name ?? "ويدجت غير معروف"
  }

  // MARK: Boards

  private func boardSection(_ document: BoardDocument) -> some View {
    Section {
      Picker("اللوحة", selection: Binding(get: { document.activeId }, set: { store.send(.dashboardSelected($0)) })) {
        ForEach(document.dashboards) { dashboard in
          Text(dashboard.name).tag(dashboard.id)
        }
      }
      Button("إعادة تسمية", systemImage: "pencil") {
        nameDraft = document.active.name
        isRenaming = true
      }
      if document.dashboards.count < BoardLimits.dashboards {
        Button("لوحة جديدة", systemImage: "plus") { store.send(.dashboardAdded) }
      }
      if document.dashboards.count > 1 {
        Button("حذف اللوحة", systemImage: "trash", role: .destructive) { isRemovingBoard = true }
      }
    } header: {
      Text("اللوحة")
    } footer: {
      Text("حتى \(BoardLimits.dashboards) لوحات، في كل منها حتى \(BoardLimits.widgets) ويدجت. \(storageNote)")
    }
  }

  /// Where the boards live, and what signing in adds. Sign-in is only named
  /// in a build that has it.
  private var storageNote: String {
    if store.account != nil, store.unsaved != nil {
      "لوحاتك محفوظة على هذا الجهاز، ولم تصل إلى حسابك بعد."
    } else if store.account != nil {
      "لوحاتك محفوظة في حسابك، وتظهر على الموقع وعلى أجهزتك الأخرى."
    } else if GoogleOAuth.configured != nil {
      "لوحاتك محفوظة على هذا الجهاز. سجّل الدخول من الإعدادات لتظهر على الموقع وعلى أجهزتك الأخرى."
    } else {
      "لوحاتك محفوظة على هذا الجهاز."
    }
  }

  // MARK: Widgets on the board

  private func widgetsSection(_ dashboard: BoardDashboard) -> some View {
    Section {
      ForEach(dashboard.widgets) { widget in
        let definition = BoardWidgets.definition(widget.d)
        HStack {
          Label {
            VStack(alignment: .leading, spacing: 2) {
              Text(Self.title(widget))
              Text(definition == nil ? widget.d : "العرض \(widget.w) · الارتفاع \(widget.h)")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
          } icon: {
            Image(systemName: definition?.systemImage ?? "questionmark.circle")
          }
          Spacer()
          if definition != nil {
            Button {
              configuring = widget.i
            } label: {
              Label("إعدادات \(Self.title(widget))", systemImage: "gearshape")
                .labelStyle(.iconOnly)
                .frame(width: 44, height: 44)
                .contentShape(.rect)
            }
            .buttonStyle(.borderless)
          }
        }
      }
      .onMove { source, destination in
        // The row dropped at `destination` takes the place of the row that is there after it left.
        guard let from = source.first else { return }
        let target = destination > from ? destination - 1 : destination
        if dashboard.widgets.indices.contains(target) {
          store.send(.widgetMoved(dashboard.widgets[from].i, to: dashboard.widgets[target].i))
        }
      }
      .onDelete { offsets in
        removing = offsets.first.map { dashboard.widgets[$0] }
      }
    } header: {
      Text("في «\(dashboard.name)»")
    } footer: {
      Text(dashboard.widgets.isEmpty ? "أضف ويدجت من القائمة أدناه." : "اسحب لإعادة الترتيب: ترتيب القائمة هو ترتيب اللوحة.")
    }
  }

  // MARK: Gallery

  private func gallerySection(_ category: BoardCategory, _ document: BoardDocument) -> some View {
    Section(category.label) {
      ForEach(BoardWidgets.all.filter { $0.category == category }) { definition in
        let canAdd = document.canAdd(definition)
        Button {
          store.send(.widgetAdded(definition.id))
        } label: {
          HStack(spacing: 12) {
            Image(systemName: definition.systemImage)
              .foregroundStyle(.tint)
              .frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
              Text(definition.name).foregroundStyle(.primary)
              Text(definition.description).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            if canAdd {
              Image(systemName: "plus.circle.fill").foregroundStyle(.green)
            } else {
              Text(document.active.widgets.count < BoardLimits.widgets ? "مضاف" : "اللوحة ممتلئة")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
          }
        }
        .disabled(!canAdd)
        .accessibilityLabel(canAdd ? "إضافة \(definition.name)" : "\(definition.name): مضاف")
      }
    }
  }
}

// MARK: - Widget settings

/// A widget's size and its own settings, drawn from its declaration.
struct BoardWidgetSettings: View {
  let store: StoreOf<BoardFeature>
  let widgetID: String

  private static let widthNames = [2: "سدس", 3: "ربع", 4: "ثلث", 6: "نصف", 8: "ثلثين", 12: "كامل"]
  private static let heightNames = [1: "صف واحد", 2: "صفين"]

  var body: some View {
    let widget = store.document.active.widgets.first { $0.i == widgetID }
    let definition = widget.flatMap { BoardWidgets.definition($0.d) }
    Form {
      if let widget, let definition {
        Section {
          Picker("العرض", selection: Binding(get: { widget.w }, set: { store.send(.widgetResized(widget.i, BoardSize(w: $0, h: widget.h))) })) {
            ForEach(Set(definition.widths).union([widget.w]).sorted(), id: \.self) { width in
              Text(Self.widthNames[width].map { "\($0) (\(width))" } ?? "\(width)").tag(width)
            }
          }
          Picker("الارتفاع", selection: Binding(get: { widget.h }, set: { store.send(.widgetResized(widget.i, BoardSize(w: widget.w, h: $0))) })) {
            ForEach(Set(definition.heights).union([widget.h]).sorted(), id: \.self) { height in
              Text(Self.heightNames[height] ?? "\(height) صفوف").tag(height)
            }
          }
        } header: {
          Text("الحجم")
        } footer: {
          Text("العرض من \(BoardLimits.columns) عموداً، ويظهر أثره في النوافذ العريضة.")
        }
        if !definition.fields.isEmpty {
          Section {
            ForEach(definition.fields) { field in
              control(field, widget)
            }
          } footer: {
            Text("تُحفظ التغييرات تلقائياً")
          }
        }
      }
    }
    .navigationTitle(definition.map { "إعدادات \($0.name)" } ?? "إعدادات")
    .navigationBarTitleDisplayMode(.inline)
  }

  @ViewBuilder
  private func control(_ field: BoardField, _ widget: BoardWidget) -> some View {
    let value = widget.c[field.key] ?? field.fallback
    let change: (BoardJSON) -> Void = { store.send(.widgetConfigured(widget.i, [field.key: $0])) }
    switch field.kind {
    case .toggle:
      Toggle(field.label, isOn: Binding(get: { value.bool ?? false }, set: { change(.bool($0)) }))
    case .number(let range):
      let number = min(max(value.int ?? range.lowerBound, range.lowerBound), range.upperBound)
      // Label and value apart: in one string the number came out before the label.
      Stepper(value: Binding(get: { number }, set: { change(.int($0)) }), in: range) {
        LabeledContent(field.label, value: "\(number)")
      }
    case .select(let options):
      Picker(field.label, selection: Binding(get: { value.text ?? "" }, set: { change(.string($0)) })) {
        ForEach(options) { option in
          Text(option.label).tag(option.value)
        }
      }
    }
  }
}
