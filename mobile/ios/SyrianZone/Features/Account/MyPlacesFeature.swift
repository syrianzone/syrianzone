import ComposableArchitecture
import SwiftUI

/// The places the person submitted to Mishwar (`/dashboard?tab=contributions`)
/// and where each one is in review: resubmit a rejected one, or manage any
/// of them (details, photos, location, delete).
@Reducer
struct MyPlacesFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.myAccountClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.account) var account
    var places: [MyPlace] = []
    /// The account the list was loaded for.
    var loadedFor: Int?
    /// More than the newest page exists on the server.
    var hasMore = false
    var loading = LoadingState.idle
    var resubmitting: Int?
    /// The last resubmit's outcome, under its place.
    var notice: Notice?
    @Presents var managing: ManagePlaceFeature.State?
  }

  struct Notice: Equatable {
    let placeID: Int
    let text: String
    var failed = false
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(MyPlacesPage, accountID: Int)
    case failed(AccountError)
    case resubmitTapped(Int)
    case resubmitted(Int)
    case resubmitFailed(Int, AccountError)
    case manageTapped(MyPlace)
    case managing(PresentationAction<ManagePlaceFeature.Action>)
  }

  private enum CancelID { case load }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        // Another account signed in since the list loaded: forget its list.
        if state.loadedFor != state.account?.id {
          state.places = []
          state.hasMore = false
          state.notice = nil
          state.loadedFor = nil
        }
        guard state.places.isEmpty else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let page, let accountID):
        // An answer for an account that signed out, or was replaced, is dropped.
        guard state.account?.id == accountID else { return .none }
        state.loadedFor = accountID
        state.loading = .idle
        state.places = page.data
        state.hasMore = page.meta.pagination.lastPage > 1
        return .none

      case .failed(let error):
        state.loading = .failed
        return signOutIfRefused(error, &state)

      case .resubmitTapped(let id):
        guard state.resubmitting == nil else { return .none }
        state.resubmitting = id
        state.notice = nil
        return .run { [client] send in
          try await client.resubmitPlace(id)
          await send(.resubmitted(id))
        } catch: { error, send in
          await send(.resubmitFailed(id, error as? AccountError ?? .failed("تعذّرت إعادة الإرسال.")))
        }

      case .resubmitted(let id):
        state.resubmitting = nil
        // The row leaves the rejected state at once, so its button cannot send twice.
        if let index = state.places.firstIndex(where: { $0.id == id }) {
          state.places[index].status = "pending"
          state.places[index].rejectionReason = nil
        }
        state.notice = Notice(placeID: id, text: "تمت إعادة الإرسال وستتم مراجعتها من المشرفين")
        return load(&state)

      case .resubmitFailed(let id, let error):
        state.resubmitting = nil
        state.notice = Notice(placeID: id, text: error.errorDescription ?? "", failed: true)
        return signOutIfRefused(error, &state)

      case .manageTapped(let place):
        state.managing = ManagePlaceFeature.State(place: place)
        return .none

      case .managing(.presented(.delegate(.changed))):
        return load(&state)

      case .managing(.presented(.delegate(.deleted(let id)))):
        state.managing = nil
        state.places.removeAll { $0.id == id }
        return .none

      case .managing(.presented(.delegate(.signedOut))):
        state.managing = nil
        state.places = []
        return .none

      case .managing:
        return .none
      }
    }
    .ifLet(\.$managing, action: \.managing) { ManagePlaceFeature() }
  }

  private func load(_ state: inout State) -> Effect<Action> {
    guard let account = state.account else { return .none }
    state.loading = .loading
    return .run { [client, id = account.id] send in
      try await send(.loaded(client.myPlaces(), accountID: id))
    } catch: { error, send in
      await send(.failed(error as? AccountError ?? .failed("تعذّر تحميل القائمة.")))
    }
    .cancellable(id: CancelID.load, cancelInFlight: true)
  }

  /// A refused or banned account shows the signed-out state, not a retry
  /// that would be refused again.
  private func signOutIfRefused(_ error: AccountError, _ state: inout State) -> Effect<Action> {
    if error == .signedOut || error == .banned {
      state.$account.withLock { $0 = nil }
      state.places = []
      state.loading = .idle
    }
    return .none
  }
}

// MARK: - View

struct MyPlacesView: View {
  @Bindable var store: StoreOf<MyPlacesFeature>

  var body: some View {
    Group {
      if store.account == nil {
        AccountSignedOut(
          title: "أماكن مشوار المقترحة",
          systemImage: "mappin.and.ellipse",
          unlocks: "حين تسجّل الدخول تتابع هنا الأماكن التي أضفتها إلى دليل مشوار وحالة مراجعتها."
        )
      } else {
        LoadingContainer(
          state: store.loading,
          isEmpty: store.places.isEmpty,
          emptyTitle: "لم تضف أي أماكن في مشوار بعد.",
          retry: { store.send(.retryTapped) }
        ) {
          List {
            ForEach(store.places, id: \.id) { place in
              MyPlaceSection(store: store, place: place)
            }
            if store.hasMore {
              Section {} footer: {
                Text("تظهر هنا أحدث 20 مكاناً أضفتها. تجد البقية على الموقع.")
              }
            }
          }
        }
        .refreshable { await store.send(.retryTapped).finish() }
      }
    }
    .navigationTitle("أماكن مشوار المقترحة")
    .navigationBarTitleDisplayMode(.inline)
    .task(id: store.account?.id) { await store.send(.task).finish() }
    .sheet(item: $store.scope(state: \.managing, action: \.managing)) { store in
      ManagePlaceView(store: store)
    }
  }
}

/// One submitted place: the place, its review state, why it was rejected,
/// and what the person can do about it.
private struct MyPlaceSection: View {
  let store: StoreOf<MyPlacesFeature>
  let place: MyPlace

  var body: some View {
    Section {
      // Only an approved place has a public page to open.
      if place.status == "approved" {
        RouteLink(state: .place(PlaceDetailFeature.State(id: place.id))) { row }
      } else {
        row
      }
      if place.status == "rejected" {
        if let reason = place.rejectionReason.nonEmpty {
          Text("سبب الرفض: \(reason)").font(.subheadline).foregroundStyle(.red)
        }
        Button {
          store.send(.resubmitTapped(place.id))
        } label: {
          HStack {
            Label("إعادة إرسال", systemImage: "arrow.uturn.backward")
            Spacer()
            if store.resubmitting == place.id {
              ProgressView()
            }
          }
        }
        .disabled(store.resubmitting != nil)
      }
      Button("إدارة", systemImage: "pencil") {
        store.send(.manageTapped(place))
      }
    } footer: {
      if let notice = store.notice, notice.placeID == place.id {
        Text(notice.text).foregroundStyle(notice.failed ? Color.red : Color.secondary)
      }
    }
  }

  private var row: some View {
    let category = PlaceCategory(rawValue: place.category)
    let added = place.createdAt.map { "تاريخ الإضافة: \($0.formatted(.dateTime.day().month().year().locale(Locale(identifier: "ar-u-nu-latn"))))" }
    return HStack(spacing: 8) {
      ItemRow(
        title: place.name,
        subtitle: category?.labelAr,
        detail: added,
        imageURL: place.thumbUrl.flatMap(URL.init(string:)),
        systemImage: category?.systemImage ?? "mappin"
      )
      Spacer(minLength: 0)
      Pill(placeStatus: place.status)
    }
    .accessibilityElement(children: .combine)
  }
}
