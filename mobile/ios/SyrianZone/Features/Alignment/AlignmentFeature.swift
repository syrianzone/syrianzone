import ComposableArchitecture
import SwiftUI

extension SharedKey where Self == FileStorageKey<AlignmentChart>.Default {
  /// The person's chart, kept on the device as the website keeps it in the
  /// browser (`politicalCompass` in localStorage).
  static var alignmentChart: Self {
    Self[.fileStorage(.documentsDirectory.appending(path: "alignment.json")), default: AlignmentChart()]
  }
}

/// مولّد البوصلة: the person draws their own political chart (the web's
/// /alignment). It calls no API: the chart stays on the device.
@Reducer
struct AlignmentFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.date.now) private var now

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.alignmentChart) var chart
    /// The dot whose sheet is open.
    var editing: Int?
  }

  // MARK: - Action

  enum Action {
    /// A tap on the chart away from every dot, as fractions of its side.
    case chartTapped(x: Double, y: Double)
    case addAtCenterTapped
    case dotMoved(Int, x: Double, y: Double)
    case dotTapped(Int)
    case editingClosed
    case dotRenamed(Int, String)
    case dotColored(Int, String)
    case dotRemoved(Int)
    case allDotsRemoved
    /// The dots changed, here or in another window that shows the chart.
    case dotsChanged
    case axisRenamed(AlignmentChart.Axis, String)
    case quadrantColored(AlignmentChart.Quadrant, String)
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .chartTapped(let x, let y):
        state.$chart.withLock { $0.addDot(x: x, y: y, at: now) }
      case .addAtCenterTapped:
        state.$chart.withLock { $0.addDot(x: 0.5, y: 0.5, at: now) }
      case .dotMoved(let id, let x, let y):
        state.$chart.withLock { $0.moveDot(id, x: x, y: y) }
      case .dotTapped(let id):
        state.editing = id
      case .editingClosed:
        state.editing = nil
      case .dotRenamed(let id, let name):
        state.$chart.withLock { chart in chart.edit(id) { $0.name = name } }
      case .dotColored(let id, let hex):
        state.$chart.withLock { $0.setColor(hex, ofDot: id) }
      case .dotRemoved(let id):
        state.$chart.withLock { $0.removeDot(id) }
        state.editing = nil
      case .allDotsRemoved:
        state.$chart.withLock { $0.dots = [] }
        state.editing = nil
      case .dotsChanged:
        if let id = state.editing, !state.chart.dots.contains(where: { $0.id == id }) {
          state.editing = nil
        }
      case .axisRenamed(let axis, let text):
        state.$chart.withLock { $0.axes[keyPath: axis.field] = text }
      case .quadrantColored(let quadrant, let hex):
        state.$chart.withLock { $0.setColor(hex, of: quadrant) }
      }
      return .none
    }
  }
}

// MARK: - View

struct AlignmentView: View {
  let store: StoreOf<AlignmentFeature>
  @State private var isClearing = false
  @State private var image: Image?
  @Environment(\.colorScheme) private var colorScheme

  var body: some View {
    let chart = store.chart
    List {
      Section {
        AlignmentBoard(store: store)
          .frame(maxWidth: 600)
          .frame(maxWidth: .infinity)
      } footer: {
        Text("اضغط على البوصلة لإضافة نقاط جديدة، أو اسحب النقاط الموجودة لتغيير مكانها")
      }

      Section("محاور البوصلة") {
        ForEach(AlignmentChart.Axis.allCases, id: \.self) { axis in
          VStack(alignment: .leading, spacing: 4) {
            Text(axis.title).font(.caption).foregroundStyle(.secondary).accessibilityHidden(true)
            TextField(axis.title, text: Binding(get: { chart.axes[keyPath: axis.field] }, set: { store.send(.axisRenamed(axis, $0)) }))
              .submitLabel(.done)
          }
        }
      }

      Section("ألوان الأقسام") {
        ForEach(AlignmentChart.Quadrant.allCases, id: \.self) { quadrant in
          ColorPicker(
            quadrant.title,
            selection: Binding(
              get: { Color(hex: chart.colors[keyPath: quadrant.field]) ?? .gray },
              set: { store.send(.quadrantColored(quadrant, $0.hex)) }
            ),
            supportsOpacity: false
          )
        }
      }

      Section {
        ForEach(chart.dots) { dot in
          Button {
            store.send(.dotTapped(dot.id))
          } label: {
            Label {
              Text(dot.name.isEmpty ? "نقطة بلا اسم" : dot.name).lineLimit(2)
            } icon: {
              Circle().fill(Color(hex: dot.color) ?? .gray).frame(width: 16, height: 16)
            }
          }
          .foregroundStyle(.primary)
        }
        Button("إضافة نقطة في المنتصف", systemImage: "plus") { store.send(.addAtCenterTapped) }
        if !chart.dots.isEmpty {
          Button("حذف كل النقاط", systemImage: "trash", role: .destructive) { isClearing = true }
        }
      } header: {
        Text("النقاط (\(chart.dots.count))")
      } footer: {
        if chart.dots.isEmpty {
          Text("لا توجد نقاط مضافة. انقر على البوصلة لإضافة نقطة.")
        }
      }

      if let image {
        Section("تصدير البوصلة") {
          ShareLink(item: image, preview: SharePreview("البوصلة السياسية المخصصة", image: image)) {
            Label("مشاركة البوصلة كصورة", systemImage: "photo")
          }
        }
      }
    }
    .navigationTitle("مولّد البوصلة")
    .navigationBarTitleDisplayMode(.inline)
    .scrollDismissesKeyboard(.interactively)
    .sheet(isPresented: Binding(get: { store.editing != nil }, set: {
      if !$0 {
        store.send(.editingClosed)
      }
    })) {
      if let id = store.editing {
        DotSheet(store: store, id: id)
      }
    }
    .confirmationDialog("حذف كل النقاط؟", isPresented: $isClearing, titleVisibility: .visible) {
      Button("حذف", role: .destructive) { store.send(.allDotsRemoved) }
    } message: {
      Text("تبقى المحاور والألوان كما هي.")
    }
    // On iPad another window can remove the dot whose sheet is open here.
    .onChange(of: chart.dots.map(\.id)) { store.send(.dotsChanged) }
    .task(id: chart) {
      // Typing in a field changes the chart at every letter: draw the card
      // once the person pauses.
      try? await Task.sleep(for: .milliseconds(300))
      if !Task.isCancelled {
        render(chart)
      }
    }
    #if DEBUG
    .task { Self.setScreenshotChart() }
    #endif
  }

  private func render(_ chart: AlignmentChart) {
    let card = AlignmentShareCard(chart: chart)
      .environment(\.layoutDirection, .rightToLeft)
      .environment(\.colorScheme, colorScheme)
    let renderer = ImageRenderer(content: card)
    renderer.scale = 3
    image = renderer.uiImage.map { Image(uiImage: $0) }
  }
}

/// A dot's name, colour and removal. Edits apply at once, as on the website.
private struct DotSheet: View {
  let store: StoreOf<AlignmentFeature>
  let id: Int
  @State private var isRemoving = false
  @Environment(\.dismiss) private var dismiss

  /// The palette's colours by name, for VoiceOver.
  private static let colorNames = ["أحمر", "أخضر", "أزرق", "أصفر", "وردي", "سماوي", "برتقالي", "بنفسجي"]

  var body: some View {
    NavigationStack {
      if let dot = store.chart.dots.first(where: { $0.id == id }) {
        Form {
          Section("الاسم") {
            TextField("اسم النقطة", text: Binding(get: { dot.name }, set: { store.send(.dotRenamed(id, $0)) }))
              .submitLabel(.done)
          }
          Section("اللون") {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 8)], spacing: 8) {
              ForEach(AlignmentChart.palette.indices, id: \.self) { index in
                let hex = AlignmentChart.palette[index]
                let isChosen = dot.color.lowercased() == hex
                Button {
                  store.send(.dotColored(id, hex))
                } label: {
                  Circle()
                    .fill(Color(hex: hex) ?? .gray)
                    .frame(width: 32, height: 32)
                    .overlay {
                      if isChosen {
                        Image(systemName: "checkmark").font(.caption.bold()).foregroundStyle(.white)
                      }
                    }
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Self.colorNames[index])
                .accessibilityAddTraits(isChosen ? .isSelected : [])
              }
            }
            .sensoryFeedback(.selection, trigger: dot.color)
          }
          Section {
            Button("حذف النقطة", systemImage: "trash", role: .destructive) { isRemoving = true }
          }
        }
        .navigationTitle(dot.name.isEmpty ? "نقطة بلا اسم" : dot.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("تم") { dismiss() }
          }
        }
        .confirmationDialog("حذف هذه النقطة؟", isPresented: $isRemoving, titleVisibility: .visible) {
          Button("حذف", role: .destructive) { store.send(.dotRemoved(id)) }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }
}

extension Color {
  /// `#RRGGBB`, the form the website stores.
  fileprivate var hex: String {
    var red: CGFloat = 0
    var green: CGFloat = 0
    var blue: CGFloat = 0
    var alpha: CGFloat = 0
    _ = UIColor(self).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    let byte = { (value: CGFloat) -> String in
      let digits = String(Int((min(max(value, 0), 1) * 255).rounded()), radix: 16, uppercase: true)
      return digits.count < 2 ? "0" + digits : digits
    }
    return "#" + byte(red) + byte(green) + byte(blue)
  }
}

#if DEBUG
extension AlignmentView {
  /// scripts/screenshots.sh opens this screen with `-link`, and the chart
  /// stays on the simulator between runs. So the link sets the chart, and
  /// each run takes the same picture: `alignment` shows the website's
  /// empty chart, `alignment?sample=1` a filled one.
  static func setScreenshotChart() {
    guard let link = UserDefaults.standard.string(forKey: "link"), link.hasPrefix("syrianzone://alignment") else { return }
    let palette = AlignmentChart.palette
    let sample = AlignmentChart(dots: [
      .init(id: 1, x: 0.27, y: 0.3, color: palette[0], name: "أنا"),
      .init(id: 2, x: 0.7, y: 0.2, color: palette[2], name: "صديقي"),
      .init(id: 3, x: 0.6, y: 0.66, color: palette[3], name: "حزب الوسط"),
      .init(id: 4, x: 0.2, y: 0.8, color: palette[5], name: "نقطة 4")
    ])
    Shared(.alignmentChart).withLock { $0 = link.hasSuffix("sample=1") ? sample : AlignmentChart() }
  }
}
#endif
