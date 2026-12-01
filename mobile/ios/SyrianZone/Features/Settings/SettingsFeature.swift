import ComposableArchitecture
import SwiftUI

/// The app's own preferences: light or dark appearance and the accent colour.
/// Both persist across launches and apply to every screen, sheets included.
@Reducer
struct SettingsFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.dismiss) private var dismiss
  @Dependency(\.responseCache) private var responseCache

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.appAppearance) var appearance
    @Shared(.appAccent) var accent
    var account = AccountFeature.State()
    /// Bytes the screens keep for offline use; nil until measured.
    var savedBytes: Int?
  }

  // MARK: - Action

  enum Action {
    case appearanceChanged(AppAppearance)
    case accentChanged(AppAccent)
    case account(AccountFeature.Action)
    case task
    case clearSavedDataTapped
    /// A page of the website: Home closes Settings and shows it.
    case pageTapped(Route.State)
    case doneTapped
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Scope(state: \.account, action: \.account) { AccountFeature() }
    Reduce<State, Action> { state, action in
      switch action {
      case .account, .pageTapped:
        return .none

      case .task:
        state.savedBytes = responseCache.size()
        return .none

      case .clearSavedDataTapped:
        responseCache.removeAll()
        state.savedBytes = responseCache.size()
        return .none

      case .appearanceChanged(let appearance):
        state.$appearance.withLock { $0 = appearance }
        return .none

      case .accentChanged(let accent):
        state.$accent.withLock { $0 = accent }
        return .none

      case .doneTapped:
        return .run { [dismiss] _ in await dismiss() }
      }
    }
  }
}

// MARK: - Preferences

/// Follow the system, or force light or dark.
enum AppAppearance: String, CaseIterable, Identifiable, Sendable {
  case system
  case light
  case dark

  var id: Self {
    self
  }

  var title: String {
    switch self {
    case .system: "تلقائي"
    case .light: "فاتح"
    case .dark: "داكن"
    }
  }

  /// `.unspecified` hands the choice back to the system.
  var interfaceStyle: UIUserInterfaceStyle {
    switch self {
    case .system: .unspecified
    case .light: .light
    case .dark: .dark
    }
  }
}

extension View {
  /// Applies the appearance to the window this view is in, rather than
  /// through `preferredColorScheme`, which doesn't reach a sheet that is
  /// already open (Settings itself) or Safari's view controller. Each window
  /// applies it to itself, so a second iPad window follows too.
  func appAppearance(_ appearance: AppAppearance) -> some View {
    background(WindowInterfaceStyle(style: appearance.interfaceStyle))
  }
}

/// Sets its own window's interface style: the window it is in, not every
/// window of the app.
private struct WindowInterfaceStyle: UIViewRepresentable {
  let style: UIUserInterfaceStyle

  func makeUIView(context: Context) -> StyleView {
    StyleView()
  }

  func updateUIView(_ view: StyleView, context: Context) {
    view.style = style
  }

  final class StyleView: UIView {
    var style: UIUserInterfaceStyle = .unspecified {
      didSet { window?.overrideUserInterfaceStyle = style }
    }

    override func didMoveToWindow() {
      super.didMoveToWindow()
      window?.overrideUserInterfaceStyle = style
    }
  }
}

/// The tint for buttons, links and selections. `green` is the asset
/// catalogue's `AccentColor`, the app's default.
enum AppAccent: String, CaseIterable, Identifiable, Sendable {
  case green
  case indigo
  case blue
  case orange
  case red

  var id: Self {
    self
  }

  var title: String {
    switch self {
    case .green: "الأخضر"
    case .indigo: "النيلي"
    case .blue: "الأزرق"
    case .orange: "البرتقالي"
    case .red: "الأحمر"
    }
  }

  var color: Color {
    switch self {
    // The asset itself: `.accentColor` would follow whichever tint is chosen.
    case .green: Color("AccentColor")
    // The logo's indigo; its lighter shade keeps contrast on dark backgrounds.
    case .indigo: Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
          ? UIColor(red: 0.576, green: 0.627, blue: 1, alpha: 1)
          : UIColor(red: 0.204, green: 0.259, blue: 0.639, alpha: 1)
      })
    case .blue: .blue
    case .orange: .orange
    case .red: .red
    }
  }
}

extension SharedKey where Self == AppStorageKey<AppAppearance>.Default {
  static var appAppearance: Self {
    Self[.appStorage("appearance"), default: .system]
  }
}

extension SharedKey where Self == AppStorageKey<AppAccent>.Default {
  static var appAccent: Self {
    Self[.appStorage("accentColor"), default: .green]
  }
}

// MARK: - View

struct SettingsView: View {
  @Bindable var store: StoreOf<SettingsFeature>

  var body: some View {
    NavigationStack {
      Form {
        // Builds without a Google client (no Local.xcconfig) have no sign-in.
        if GoogleOAuth.configured != nil {
          AccountSection(store: store.scope(state: \.account, action: \.account))
        }

        Section("المظهر") {
          Picker("المظهر", selection: Binding(
            get: { store.appearance },
            set: { store.send(.appearanceChanged($0)) }
          )) {
            ForEach(AppAppearance.allCases) { appearance in
              Text(appearance.title).tag(appearance)
            }
          }
          .pickerStyle(.segmented)
          .labelsHidden()
        }

        Section {
          LabeledContent("الحجم", value: (store.savedBytes ?? 0).formatted(.byteCount(style: .file).locale(Locale(identifier: "ar-u-nu-latn"))))
          Button("مسح البيانات المحفوظة", role: .destructive) { store.send(.clearSavedDataTapped) }
            .disabled((store.savedBytes ?? 0) == 0)
        } header: {
          Text("للاستخدام دون اتصال")
        } footer: {
          Text("آخر نسخة من كل صفحة فتحتها، تظهر فوراً وتعمل دون اتصال. تُحدَّث في الخلفية حين يتوفر الاتصال.")
        }

        Section("لون التمييز") {
          Picker("لون التمييز", selection: Binding(
            get: { store.accent },
            set: { store.send(.accentChanged($0)) }
          )) {
            ForEach(AppAccent.allCases) { accent in
              Label {
                Text(accent.title)
              } icon: {
                Image(systemName: "circle.fill").foregroundStyle(accent.color)
              }
              .tag(accent)
            }
          }
          .pickerStyle(.inline)
          .labelsHidden()
        }

        Section("عن المنصة") {
          pageRow("عن المساحة السورية", systemImage: "info.circle", route: .document(DocumentFeature.State(page: .about)))
          pageRow("سياسة الخصوصية", systemImage: "hand.raised", route: .document(DocumentFeature.State(page: .privacy)))
          pageRow("الشروط والأحكام", systemImage: "doc.text", route: .document(DocumentFeature.State(page: .terms)))
          pageRow("إحصائيات المنصة", systemImage: "chart.bar", route: .document(DocumentFeature.State(page: .stats)))
        }
      }
      .task { await store.send(.task).finish() }
      .navigationTitle("الإعدادات")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("تم") { store.send(.doneTapped) }
            .keyboardShortcut(.defaultAction)
        }
      }
    }
  }

  private func pageRow(_ title: String, systemImage: String, route: Route.State) -> some View {
    Button(title, systemImage: systemImage) { store.send(.pageTapped(route)) }
  }
}
