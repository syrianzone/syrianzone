import ComposableArchitecture
import ImageIO
import SwiftUI
import UniformTypeIdentifiers

/// أضف مكاناً: the website's submission form. The person puts the map's
/// centre on the place, sees places already added near it, names and
/// describes it, and adds one to ten photos. A moderator approves it before
/// it shows on the map. Signing in is required, as on the website.
@Reducer
struct AddPlaceFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.mishwarClient) private var mishwarClient
  @Dependency(\.location) private var location
  @Dependency(\.continuousClock) private var clock
  @Dependency(\.dismiss) private var dismiss

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.account) var account
    /// Where the camera goes: a linked point, then the person's position.
    var cameraTarget: PlacePoint?
    /// The map's centre, once the map is close enough to place a pin.
    var point: PlacePoint?
    var name = ""
    var category: PlaceCategory?
    var description = ""
    var photos: [Photo] = []
    var photoNote: String?
    var duplicates: [NearbyPlace] = []
    var locating = false
    var locationError: String?
    var problem: FormProblem?
    var sending = false
    var error: String?
    var sent = false
    /// A move to another stack cut a send off (`Route.abandoningInFlightWork`).
    /// The server may have the place, so the form waits for the person to check.
    var cutOff = false
    @Presents var leaving: ConfirmationDialogState<Action.Leaving>?

    init(point: PlacePoint? = nil) {
      cameraTarget = point
      self.point = point
    }

    /// The website's rule (`SubmitSheet.tsx`): once any field holds
    /// something, leaving asks first.
    var hasContent: Bool {
      !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || category != nil
        || !description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !photos.isEmpty
    }
  }

  /// A picked photo as a JPEG the server takes (usually 2000 pixels on its
  /// long side), with a small preview for the form.
  struct Photo: Equatable, Sendable {
    let jpeg: Data
    let preview: Data

    /// Nil when the file is not an image the app can read, or when the
    /// server would refuse its size. The size is the original's, not the
    /// scaled copy's (`MishwarRules.uploadLongestSide`).
    init?(_ data: Data) {
      guard
        let source = CGImageSourceCreateWithData(data as CFData, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
        let width = properties[kCGImagePropertyPixelWidth] as? Int,
        let height = properties[kCGImagePropertyPixelHeight] as? Int,
        let longestSide = MishwarRules.uploadLongestSide(width: width, height: height),
        let jpeg = Self.jpeg(source, longestSide: longestSide),
        let preview = Self.jpeg(source, longestSide: 240)
      else { return nil }
      self.jpeg = jpeg
      self.preview = preview
    }

    private static func jpeg(_ source: CGImageSource, longestSide: Int) -> Data? {
      guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: longestSide
      ] as CFDictionary) else { return nil }
      let output = NSMutableData()
      guard let destination = CGImageDestinationCreateWithData(output as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
      CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.8] as CFDictionary)
      return CGImageDestinationFinalize(destination) ? output as Data : nil
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case cameraMoved(PlacePoint, span: Double)
    case locateTapped
    case located(PlacePoint)
    case locateFailed(String)
    case duplicatesLoaded([NearbyPlace])
    case photosPicked([Photo], skipped: Int)
    case photoRemoved(Int)
    case sendTapped
    case resendConfirmed
    case sent
    case failed(MishwarFailure)
    case backTapped
    case leaving(PresentationAction<Leaving>)

    enum Leaving: Equatable {
      case discard
    }
  }

  private enum CancelID {
    case duplicates
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding:
        return .none

      case .task:
        guard let point = state.point, state.account != nil, state.duplicates.isEmpty else { return .none }
        return checkDuplicates(point, debounce: false)

      case .cameraMoved(let center, let span):
        // Only a close view puts the pin where the place is.
        let point = span <= 0.05 ? center : nil
        guard point != state.point else { return .none }
        state.point = point
        state.duplicates = []
        guard let point, state.account != nil else { return .cancel(id: CancelID.duplicates) }
        return checkDuplicates(point, debounce: true)

      case .locateTapped:
        state.locating = true
        state.locationError = nil
        return .run { [location] send in
          let coordinate = try await location.current()
          await send(.located(PlacePoint(lat: coordinate.latitude, lng: coordinate.longitude)))
        } catch: { error, send in
          await send(.locateFailed((error as? LocalizedError)?.errorDescription ?? LocationError.unavailable.errorDescription ?? ""))
        }

      case .located(let point):
        state.locating = false
        // The camera follows; its move sets the point.
        state.cameraTarget = point
        return .none

      case .locateFailed(let message):
        state.locating = false
        state.locationError = message
        return .none

      case .duplicatesLoaded(let places):
        state.duplicates = places
        return .none

      case .photosPicked(let photos, let skipped):
        state.photos = Array((state.photos + photos).prefix(10))
        state.photoNote = skipped > 0 ? "تعذّر استخدام \(skipped) من الصور: الصورة أصغر من 200 بكسل أو بصيغة لا يقرؤها التطبيق." : nil
        return .none

      case .photoRemoved(let index):
        guard state.photos.indices.contains(index) else { return .none }
        state.photos.remove(at: index)
        return .none

      case .sendTapped:
        guard !state.sending, !state.cutOff else { return .none }
        return submit(&state)

      case .resendConfirmed:
        state.cutOff = false
        return submit(&state)

      case .sent:
        state.sending = false
        state.sent = true
        return .none

      case .failed(let failure):
        state.sending = false
        state.error = failure.message
        if failure.signedOut {
          state.$account.withLock { $0 = nil }
        }
        return .none

      case .backTapped:
        guard state.hasContent, !state.sent, !state.sending else {
          return .run { _ in await dismiss() }
        }
        state.leaving = Self.leavingDialog
        return .none

      case .leaving(.presented(.discard)):
        return .run { _ in await dismiss() }

      case .leaving:
        return .none
      }
    }
    .ifLet(\.$leaving, action: \.leaving)
  }

  /// The website's question before a filled form closes.
  static var leavingDialog: ConfirmationDialogState<Action.Leaving> {
    ConfirmationDialogState {
      TextState("إغلاق دون إرسال؟")
    } actions: {
      ButtonState(role: .destructive, action: .discard) { TextState("تجاهل وإغلاق") }
      ButtonState(role: .cancel) { TextState("متابعة") }
    } message: {
      TextState("سيتم تجاهل ما أدخلته.")
    }
  }

  private func submit(_ state: inout State) -> Effect<Action> {
    state.error = nil
    state.problem = MishwarRules.problem(
      name: state.name,
      hasCategory: state.category != nil,
      description: state.description,
      point: state.point,
      photoCount: state.photos.count
    )
    guard state.problem == nil, let point = state.point, let category = state.category else { return .none }
    state.sending = true
    let place = NewPlace(
      name: state.name.trimmingCharacters(in: .whitespacesAndNewlines),
      category: category,
      description: state.description.trimmingCharacters(in: .whitespacesAndNewlines),
      point: point,
      photos: state.photos.map(\.jpeg)
    )
    return .run { [mishwarClient] send in
      try await mishwarClient.submit(place)
      await send(.sent)
    } catch: { error, send in
      await send(.failed(MishwarFailure(error)))
    }
  }

  /// The check only advises, as on the website: a failure never blocks sending.
  private func checkDuplicates(_ point: PlacePoint, debounce: Bool) -> Effect<Action> {
    .run { [mishwarClient, clock] send in
      if debounce {
        try await clock.sleep(for: .milliseconds(500))
      }
      try await send(.duplicatesLoaded(mishwarClient.duplicates(point)))
    } catch: { _, _ in }
      .cancellable(id: CancelID.duplicates, cancelInFlight: true)
  }
}
