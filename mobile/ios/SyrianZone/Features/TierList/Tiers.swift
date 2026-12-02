import ComposableArchitecture
import SwiftUI
import UniformTypeIdentifiers

extension TierKey {
  var color: Color {
    switch self {
    case .s: Color(red: 0.882, green: 0.114, blue: 0.282) // rose-600
    case .a: Color(red: 0.706, green: 0.325, blue: 0.035) // amber-700
    case .b: Color(red: 0.016, green: 0.471, blue: 0.341) // emerald-700
    case .c: Color(red: 0.012, green: 0.412, blue: 0.631) // sky-700
    case .d: Color(red: 0.486, green: 0.227, blue: 0.929) // violet-600
    case .f: Color(red: 0.122, green: 0.161, blue: 0.216) // gray-800
    }
  }
}

extension TierList {
  /// A ballot counts in the public results, so a debug build never sends
  /// one. A flag read when the app runs, not an `#if` around the request: a
  /// debug build (the only kind CI makes) still compiles the request.
  static let sendsBallots: Bool = {
    #if DEBUG
    false
    #else
    true
    #endif
  }()
}

extension SharedKey where Self == AppStorageKey<String>.Default {
  /// A random id for this install, so a guest's ballot counts once a day.
  static var deviceID: Self {
    Self[.appStorage("deviceID"), default: ""]
  }

  /// The vote day of this device's last accepted ballot.
  static var tierListVotedDay: Self {
    Self[.appStorage("tierListVotedDay"), default: ""]
  }
}

/// A candidate's round portrait.
struct CandidateAvatar: View {
  let url: String?
  var size: CGFloat = 52

  var body: some View {
    RemoteImage(url: url.flatMap(URL.init(string:)), size: size, cornerRadius: size / 2, systemImage: "person.fill")
  }
}

/// A card drawn as PNG data only when the person shares it: a drawing on
/// every change stalled the screen.
struct ShareCard: Transferable, Sendable {
  let draw: @MainActor @Sendable () -> Data?

  static var transferRepresentation: some TransferRepresentation {
    DataRepresentation(exportedContentType: .png) { card in
      guard let data = await card.draw() else { throw CocoaError(.fileWriteUnknown) }
      return data
    }
  }
}

/// A finished card as PNG data, drawn with the app's locale and direction,
/// which `ImageRenderer` does not inherit.
@MainActor
func sharePNG(of card: some View, width: CGFloat, colorScheme: ColorScheme) -> Data? {
  let renderer = ImageRenderer(content: card
    .padding(20)
    .frame(width: width)
    .background(Color(.systemBackground))
    .environment(\.layoutDirection, .rightToLeft)
    .environment(\.locale, Locale(identifier: "ar-u-nu-latn"))
    .environment(\.colorScheme, colorScheme))
  renderer.scale = 3
  return renderer.uiImage?.pngData()
}
