import ComposableArchitecture
import MapKit
import SwiftUI

/// Transit Studio: a signed-in person draws a new route on the map, or
/// suggests an edit to a published one, with its stops, and sends it for
/// review. The draft stays on the device, for each account, until it is
/// reset.
@Reducer
struct TransitStudioFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient
  @Dependency(\.transitStudioClient) private var studioClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    /// The website's `?city=`: the city to draw in.
    let linkedCity: String?
    /// The website's `?edit=`: a submitted draft's id or a published route's id.
    let linkedEdit: String?
    /// Debug builds: a sample draft, shown signed out, for screenshots.
    let sample: Bool
    @Shared(.account) var account
    var signIn = AccountFeature.State()
    var draft = TransitStudioDraft()
    /// The account whose stored draft is open; nil until it is read.
    var draftOwner: Int?
    var cities: [TransitCity] = []
    /// The city's published routes, drawn faintly under the draft.
    var reference: TransitMap?
    var referenceCity: String?
    var mode = Mode.idle
    var overlapsPublished = false
    var problems: [StudioField: String] = [:]
    /// Why the draft was not sent.
    var message: String?
    /// The server takes no more edits to the draft: it is approved.
    var closedDraft = false
    /// What happened to the draft a link or a list opened.
    var notice: String?
    var submitting = false
    var loadingEdit = false
    var submitted: Submitted?
    /// Counts the drafts this screen showed, so that a send's answer
    /// reaches only the draft it was sent for.
    var draftSerial = 0
    /// The stop whose name the person is about to type.
    var focusedStop: Int?
    @Presents var submissions: TransitSubmissionsFeature.State?
    @Presents var confirmation: ConfirmationDialogState<Action.Confirmation>?

    init(city: String? = nil, edit: String? = nil, sample: Bool = false) {
      self.sample = sample
      linkedCity = city
      linkedEdit = edit
    }

    var showsEditor: Bool {
      account != nil || sample
    }

    /// The website offers the active cities.
    var studioCities: [TransitCity] {
      cities.filter { $0.status == "active" }
    }

    var city: TransitCity? {
      cities.first { $0.id == draft.cityID }
    }

    /// The first problem, as the website names one when sending fails.
    var firstProblem: String? {
      StudioField.allCases.lazy.compactMap { problems[$0] }.first
    }

    /// Forgets the send a move to another stack cancelled. A link and the
    /// city's routes load again when the screen appears.
    mutating func abandonInFlight() {
      submitting = false
    }
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case citiesLoaded([TransitCity])
    case referenceLoaded(TransitMapData)
    case referenceFailed
    case editLoaded(StudioPayload)
    case editFailed(StudioFailure)
    case citySelected(String)
    case modeTapped(Mode)
    case doneTapped
    case mapTapped(StudioPoint)
    case pointMoved(Int, StudioPoint)
    case pointRemoved(Int)
    case undoTapped
    case redrawTapped
    case stopTapped(Int)
    case stopMoved(Int, StudioPoint)
    case stopNamed(Int, String)
    case stopRemoved(Int)
    case colorTapped(Int)
    case overlapDismissed
    case submitTapped
    case submitted(Int?, serial: Int)
    case submitFailed(StudioFailure, serial: Int)
    case resetTapped
    case editAgainTapped
    case newDraftTapped
    case newRouteTapped
    case submissionsTapped
    case submissions(PresentationAction<TransitSubmissionsFeature.Action>)
    case signIn(AccountFeature.Action)
    case confirmation(PresentationAction<Confirmation>)

    enum Confirmation: Equatable {
      case redraw
      case reset
      case replace(TransitStudioDraft)
    }
  }

  private enum CancelID {
    case save
    case reference
    case edit
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Scope(state: \.signIn, action: \.signIn) { AccountFeature() }
    Reduce<State, Action> { state, action in
      let before = state.draft
      let effect = update(&state, action)
      // A typed field changed the draft before this reducer ran.
      var changed = state.draft != before
      if case .binding = action {
        changed = true
      }
      guard changed, !state.sample, let owner = state.draftOwner else { return effect }
      return .merge(
        effect,
        .run { [studioClient, draft = state.draft] _ in
          await studioClient.storeDraft(owner, draft)
        }
        .cancellable(id: CancelID.save, cancelInFlight: true)
      )
    }
    .ifLet(\.$submissions, action: \.submissions) { TransitSubmissionsFeature() }
    .ifLet(\.$confirmation, action: \.confirmation)
  }

  private func update(_ state: inout State, _ action: Action) -> Effect<Action> {
    switch action {
    case .binding, .signIn, .confirmation(.dismiss):
      return .none

    case .task:
      var effects: [Effect<Action>] = []
      // Leaving the screen stops a request for the city's routes.
      if state.reference == nil {
        state.referenceCity = nil
      }
      if state.cities.isEmpty {
        effects.append(.cached("transit/cities", policy: .daily) { [apiClient] in
          try await apiClient.transitCities()
        } loaded: {
          .citiesLoaded($0)
        } failed: {
          .citiesLoaded([])
        })
      }
      if state.sample {
        #if DEBUG
        if state.draft == TransitStudioDraft() {
          state.draft = .sample
        }
        #endif
      } else if let owner = state.account?.id {
        let stored = studioClient.storedDraft(owner)
        if state.draftOwner != owner {
          state.draftOwner = owner
          state.take(stored ?? TransitStudioDraft())
          effects.append(openLink(&state))
        } else {
          // Another copy of this screen in the stack may have changed the
          // stored draft since this one showed. Go on with that draft, as
          // Solitaire goes on with a game another copy played.
          if let stored, stored != state.draft {
            state.take(stored)
          }
          // Leaving the screen stopped the link's load.
          if state.loadingEdit {
            effects.append(openLink(&state))
          }
        }
      }
      effects.append(settleCity(&state))
      return .merge(effects)

    case .citiesLoaded(let cities):
      guard !cities.isEmpty else { return .none }
      state.cities = cities
      return settleCity(&state)

    case .referenceLoaded(let data):
      state.reference = TransitMap(data, palette: TransitMap.palette)
      return .none

    case .referenceFailed:
      // Asked for again when the city changes or the screen appears.
      state.referenceCity = nil
      return .none

    case .editLoaded(let payload):
      state.loadingEdit = false
      return open(&state, TransitStudioDraft(payload))

    case .editFailed(let failure):
      state.loadingEdit = false
      if failure.signedOut {
        state.$account.withLock { $0 = nil }
      } else {
        state.notice = failure.message
      }
      return .none

    case .citySelected(let id):
      state.draft.cityID = id
      state.problems[.city] = nil
      return loadReference(&state)

    case .modeTapped(let mode):
      guard state.mode != mode else {
        state.finishMode()
        return .none
      }
      // Stops placed from now on snap to the line: those placed before go
      // there too.
      if state.mode == .line {
        state.draft.snapStops()
      }
      state.mode = mode
      state.problems[mode == .line ? .line : .stops] = nil
      return .none

    case .doneTapped:
      state.finishMode()
      return .none

    case .mapTapped(let point):
      switch state.mode {
      case .line:
        state.draft.appendPoint(point)
        state.problems[.line] = nil
      case .stops:
        state.draft.addStop(at: point)
      case .idle:
        break
      }
      return .none

    case .pointMoved(let index, let point):
      state.draft.movePoint(at: index, to: point)
      return .none

    case .pointRemoved(let index):
      if !state.draft.removePoint(at: index) {
        state.problems[.line] = "يجب أن يحتوي المسار على نقطتين على الأقل"
      }
      return .none

    case .undoTapped:
      state.draft.undoPoint()
      return .none

    case .redrawTapped:
      guard !state.draft.line.isEmpty else {
        state.mode = .line
        return .none
      }
      state.confirmation = .redrawing
      return .none

    case .confirmation(.presented(.replace(let draft))):
      return openDraft(&state, draft)

    case .confirmation(.presented(.redraw)):
      state.draft.line = []
      state.overlapsPublished = false
      state.mode = .line
      return .none

    case .stopTapped(let id):
      state.focusedStop = id
      return .none

    case .stopMoved(let id, let point):
      state.draft.moveStop(id, to: point)
      return .none

    case .stopNamed(let id, let name):
      state.draft.renameStop(id, to: name)
      return .none

    case .stopRemoved(let id):
      state.draft.removeStop(id)
      return .none

    case .colorTapped(let index):
      state.draft.colorIndex = index
      return .none

    case .overlapDismissed:
      state.overlapsPublished = false
      return .none

    case .submitTapped:
      guard !state.submitting else { return .none }
      state.message = nil
      state.closedDraft = false
      state.problems = TransitStudioRules.problems(state.draft)
      guard state.problems.isEmpty, state.account != nil else { return .none }
      state.mode = .idle
      state.submitting = true
      let request = TransitStudioRules.request(state.draft)
      let draftID = state.draft.editingDraftID
      let serial = state.draftSerial
      return .run { [studioClient] send in
        try await send(.submitted(studioClient.submit(request, draftID), serial: serial))
      } catch: { error, send in
        await send(.submitFailed(StudioFailure(error, fallback: "تعذّر إرسال المسار. تحقّق من اتصالك وحاول مرة أخرى."), serial: serial))
      }

    case .submitted(let id, let serial):
      state.submitting = false
      // Another draft opened while this one was being sent.
      guard serial == state.draftSerial else { return .none }
      state.submitted = Submitted(id: id ?? state.draft.editingDraftID, wasEdit: state.draft.isEditMode)
      // A second send updates this draft instead of filing another one.
      if let id {
        state.draft.editingDraftID = id
      }
      return .none

    case .submitFailed(let failure, let serial):
      state.submitting = false
      if failure.signedOut {
        state.$account.withLock { $0 = nil }
        return .none
      }
      guard serial == state.draftSerial else { return .none }
      state.message = failure.message
      state.closedDraft = failure.closed
      state.problems.merge(failure.fields) { _, server in server }
      return .none

    case .resetTapped:
      if state.draft.hasWork {
        state.confirmation = .resetting
      } else {
        state.reset()
      }
      return .none

    case .confirmation(.presented(.reset)), .newRouteTapped:
      state.reset()
      return .none

    case .editAgainTapped:
      state.submitted = nil
      return .none

    case .newDraftTapped:
      // The approved draft stays as it is. The next send files this one.
      state.draft.editingDraftID = nil
      state.closedDraft = false
      state.message = nil
      return .none

    case .submissionsTapped:
      state.submissions = TransitSubmissionsFeature.State(cities: state.cities, studioDraft: state.draft)
      return .none

    case .submissions(.presented(.delegate(.open(let draft)))):
      // The list asked before it closed.
      state.submissions = nil
      return openDraft(&state, TransitStudioDraft(StudioPayload(draft)))

    case .submissions(.presented(.delegate(.withdrawn(let id)))):
      // The server deleted the draft: the next send files a new one.
      if state.draft.editingDraftID == id {
        state.draft.editingDraftID = nil
        state.submitted = nil
      }
      return .none

    case .submissions(.presented(.delegate(.signedOut))):
      state.submissions = nil
      state.$account.withLock { $0 = nil }
      return .none

    case .submissions:
      return .none
    }
  }

  /// The website's `?edit=`: a submitted draft, else a published route. A
  /// draft already open for the same id is newer than the server's copy.
  /// Without it, `?city=` starts a new route in that city, as a page load
  /// does on the website. A new route already open there goes on, and an
  /// edit is never moved to another city.
  private func openLink(_ state: inout State) -> Effect<Action> {
    state.loadingEdit = false
    guard let edit = state.linkedEdit else {
      guard let city = state.linkedCity, state.draft.isEditMode || state.draft.cityID != city else { return .none }
      var draft = TransitStudioDraft()
      draft.cityID = city
      return open(&state, draft)
    }
    guard state.draft.editingDraftID.map(String.init) != edit, state.draft.editingRouteID != edit else { return .none }
    state.loadingEdit = true
    return .run { [studioClient] send in
      let payload: StudioPayload
      do {
        payload = try await studioClient.draft(edit)
      } catch {
        payload = try await studioClient.routeDraft(edit)
      }
      await send(.editLoaded(payload))
    } catch: { error, send in
      await send(.editFailed(StudioFailure(error, fallback: "تعذّر تحميل المسار للتعديل")))
    }
    .cancellable(id: CancelID.edit, cancelInFlight: true)
  }

  /// Opens a draft in place of the one on screen. When that one has work
  /// the other would replace, the person agrees first, as before a reset.
  private func open(_ state: inout State, _ draft: TransitStudioDraft) -> Effect<Action> {
    guard state.draft.hasWork, state.draft != draft else { return openDraft(&state, draft) }
    state.confirmation = .replacing(.replace(draft))
    return .none
  }

  /// Opens a draft in place of the one on screen. A city the studio cannot
  /// show is replaced, as the website does, and the person is told.
  private func openDraft(_ state: inout State, _ draft: TransitStudioDraft) -> Effect<Action> {
    var draft = draft
    state.message = nil
    state.notice = nil
    if !state.studioCities.isEmpty, !state.studioCities.contains(where: { $0.id == draft.cityID }) {
      draft.cityID = state.draft.cityID
      state.notice = "تعذّر تحديد مدينة هذا المسار، فاختيرت مدينة أخرى. تحقق من المدينة قبل الحفظ."
    }
    state.take(draft)
    state.problems = [:]
    state.overlapsPublished = false
    return settleCity(&state)
  }

  /// Keeps the draft in a city the studio offers (the first one when it has
  /// none) and loads that city's routes.
  private func settleCity(_ state: inout State) -> Effect<Action> {
    guard state.showsEditor else { return .none }
    let cities = state.studioCities
    if !cities.isEmpty, !cities.contains(where: { $0.id == state.draft.cityID }) {
      state.draft.cityID = cities[0].id
    }
    return loadReference(&state)
  }

  private func loadReference(_ state: inout State) -> Effect<Action> {
    let cityID = state.draft.cityID
    guard !cityID.isEmpty, state.referenceCity != cityID else { return .none }
    state.referenceCity = cityID
    state.reference = nil
    return .cached("transit/cities/\(cityID)/map-data", policy: .daily) { [apiClient] in
      try await apiClient.transitMap(cityID)
    } loaded: {
      .referenceLoaded($0)
    } failed: {
      .referenceFailed
    }
    .cancellable(id: CancelID.reference, cancelInFlight: true)
  }
}
