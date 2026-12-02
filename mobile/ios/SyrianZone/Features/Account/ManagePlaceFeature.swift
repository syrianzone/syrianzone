import ComposableArchitecture
import PhotosUI
import SwiftUI

/// Managing one submitted place, as the website's manage dialog does: edit
/// the details, add, rotate or delete photos, move the pin, or delete the
/// place. Every change but a rotation sends the place back to review.
@Reducer
struct ManagePlaceFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.myAccountClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable, Identifiable {
    @Shared(.account) var account
    let id: Int
    var status: String
    var detail: PlaceDetail?
    var loading = LoadingState.idle
    var name = ""
    var category: PlaceCategory?
    var description = ""
    var photos: [MyPlacePhoto] = []
    var coordinates: String
    var busy: Busy?
    var notice: AccountNotice?
    @Presents var confirmation: ConfirmationDialogState<Action.Confirmation>?

    init(place: MyPlace) {
      id = place.id
      status = place.status
      coordinates = TypedCoordinate.text(lat: place.lat, lng: place.lng)
    }

    /// Only the fields that differ from the saved place; nil when none do.
    var changes: MyPlaceChanges? {
      guard let detail else { return nil }
      let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
      let description = description.trimmingCharacters(in: .whitespacesAndNewlines)
      let changes = MyPlaceChanges(
        name: name == detail.name ? nil : name,
        category: category.flatMap { $0.rawValue == detail.category ? nil : MyPlaceChanges.CategoryPayload(rawValue: $0.rawValue) },
        description: description == detail.description ? nil : description
      )
      return changes.name == nil && changes.category == nil && changes.description == nil ? nil : changes
    }
  }

  enum Busy: Equatable {
    case details
    case location
    case addingPhoto
    case photo(Int)
    case deleting
  }

  // MARK: - Action

  enum Action: BindableAction {
    case binding(BindingAction<State>)
    case task
    case retryTapped
    case loaded(PlaceDetail)
    case loadFailed(AccountError)
    case saveDetailsTapped
    case saveLocationTapped
    case photoPicked(PhotoLoad)
    case photoAdded(MyPlacePhoto)
    case rotateTapped(Int)
    case rotated(RotatedPhoto)
    case deletePhotoTapped(Int)
    case deletePlaceTapped
    /// The details the server accepted: the ones sent, not the fields now.
    case detailsSaved(MyPlaceChanges)
    /// A change the server accepted; the place is back in review.
    case saved(AccountNotice.Field, String)
    case photoDeleted(Int)
    case failed(AccountNotice.Field, AccountError)
    case confirmation(PresentationAction<Confirmation>)
    case delegate(Delegate)

    enum Confirmation: Equatable {
      case deletePhoto(Int)
      case deletePlace
    }

    enum Delegate {
      /// The list should reload.
      case changed
      case deleted(Int)
      case signedOut
    }
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    BindingReducer()
    Reduce<State, Action> { state, action in
      switch action {
      case .binding, .delegate:
        return .none

      case .task:
        guard state.detail == nil else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let detail):
        guard state.account != nil else { return .none }
        state.loading = .idle
        state.detail = detail
        state.status = detail.status
        state.name = detail.name
        state.category = PlaceCategory(rawValue: detail.category)
        state.description = detail.description
        state.photos = detail.photos
        return .none

      case .loadFailed(let error):
        state.loading = .failed
        return signOutIfRefused(error, &state)

      case .saveDetailsTapped:
        guard let changes = state.changes, state.busy == nil else { return .none }
        let id = state.id
        state.busy = .details
        state.notice = nil
        return .run { [client] send in
          try await client.updatePlace(id, changes)
          await send(.detailsSaved(changes))
        } catch: { error, send in
          await send(.failed(.details, error as? AccountError ?? .failed("تعذّر الحفظ.")))
        }

      case .saveLocationTapped:
        guard case .valid(let point) = TypedCoordinate.read(state.coordinates), state.busy == nil else { return .none }
        let id = state.id
        state.busy = .location
        state.notice = nil
        return .run { [client] send in
          try await client.movePlace(id, point)
          await send(.saved(.location, "تم تحديث الموقع وسيظهر التعديل بعد موافقة المشرفين"))
        } catch: { error, send in
          await send(.failed(.location, error as? AccountError ?? .failed("تعذّر تحديث الموقع.")))
        }

      case .detailsSaved(let changes):
        // Later edits compare with what the server has, so a field typed
        // while the save was on its way stays unsaved.
        if var detail = state.detail {
          detail.name = changes.name ?? detail.name
          detail.category = changes.category?.rawValue ?? detail.category
          detail.description = changes.description ?? detail.description
          state.detail = detail
        }
        return .send(.saved(.details, "تم الحفظ وستظهر التعديلات بعد موافقة المشرفين"))

      case .saved(let field, let text):
        state.busy = nil
        guard state.account != nil else { return .none }
        state.status = "pending"
        state.notice = AccountNotice(field: field, text: text)
        return .send(.delegate(.changed))

      case .photoPicked(let load):
        guard state.photos.count < 10 else { return .none }
        guard state.busy == nil else {
          state.notice = AccountNotice(field: .photos, text: "انتظر حتى ينتهي التعديل الجاري، ثم اختر الصورة من جديد.", failed: true)
          return .none
        }
        let id = state.id
        state.busy = .addingPhoto
        state.notice = nil
        return .run { [client] send in
          guard let data = try? await load() else {
            throw AccountError.failed("تعذّر تحميل الصورة من مكتبة الصور.")
          }
          guard let jpeg = UploadImage.jpeg(data, minSide: 200) else {
            throw AccountError.failed("الصورة أصغر من 200x200 بكسل")
          }
          try await send(.photoAdded(client.addPhoto(id, jpeg)))
        } catch: { error, send in
          await send(.failed(.photos, error as? AccountError ?? .failed("تعذّر رفع الصورة.")))
        }

      case .photoAdded(let photo):
        state.photos.append(photo)
        return .send(.saved(.photos, "أُضيفت الصورة وستظهر بعد موافقة المشرفين"))

      case .rotateTapped(let photoID):
        guard state.busy == nil else { return .none }
        state.busy = .photo(photoID)
        state.notice = nil
        return .run { [client] send in
          try await send(.rotated(client.rotatePhoto(photoID)))
        } catch: { error, send in
          await send(.failed(.photos, error as? AccountError ?? .failed("تعذّر تدوير الصورة.")))
        }

      case .rotated(let rotated):
        // A rotation keeps the review state.
        state.busy = nil
        if let index = state.photos.firstIndex(where: { $0.id == rotated.id }) {
          state.photos[index].thumbUrl = rotated.thumbUrl
          state.photos[index].displayUrl = rotated.displayUrl
        }
        return .send(.delegate(.changed))

      case .deletePhotoTapped(let photoID):
        // The position its menu is labelled with, so a VoiceOver user knows which photo goes.
        let position = (state.photos.firstIndex { $0.id == photoID } ?? 0) + 1
        let count = state.photos.count
        state.confirmation = ConfirmationDialogState {
          TextState("حذف الصورة \(position) من \(count)؟")
        } actions: {
          ButtonState(role: .destructive, action: .deletePhoto(photoID)) { TextState("حذف") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        }
        return .none

      case .deletePlaceTapped:
        state.confirmation = ConfirmationDialogState {
          TextState("حذف المكان نهائياً؟")
        } actions: {
          ButtonState(role: .destructive, action: .deletePlace) { TextState("حذف") }
          ButtonState(role: .cancel) { TextState("إلغاء") }
        } message: {
          TextState("سيتم حذف المكان وصوره ولا يمكن التراجع.")
        }
        return .none

      case .confirmation(.presented(.deletePhoto(let photoID))):
        guard state.busy == nil else { return .none }
        state.busy = .photo(photoID)
        state.notice = nil
        return .run { [client] send in
          try await client.deletePhoto(photoID)
          await send(.photoDeleted(photoID))
        } catch: { error, send in
          await send(.failed(.photos, error as? AccountError ?? .failed("تعذّر حذف الصورة.")))
        }

      case .photoDeleted(let photoID):
        state.photos.removeAll { $0.id == photoID }
        return .send(.saved(.photos, "حُذفت الصورة."))

      case .confirmation(.presented(.deletePlace)):
        guard state.busy == nil else { return .none }
        let id = state.id
        state.busy = .deleting
        state.notice = nil
        return .run { [client] send in
          try await client.deletePlace(id)
          await send(.delegate(.deleted(id)))
        } catch: { error, send in
          await send(.failed(.place, error as? AccountError ?? .failed("تعذّر حذف المكان.")))
        }

      case .failed(let field, let error):
        state.busy = nil
        state.notice = AccountNotice(field: field, text: error.errorDescription ?? "", failed: true)
        return signOutIfRefused(error, &state)

      case .confirmation:
        return .none
      }
    }
    .ifLet(\.$confirmation, action: \.confirmation)
  }

  private func load(_ state: inout State) -> Effect<Action> {
    let id = state.id
    state.loading = .loading
    return .run { [client] send in
      try await send(.loaded(client.place(id)))
    } catch: { error, send in
      await send(.loadFailed(error as? AccountError ?? .failed("تعذر تحميل بيانات المكان، أعد المحاولة لاحقاً")))
    }
  }

  /// A refused or banned account closes the sheet; the list shows its
  /// signed-out state.
  private func signOutIfRefused(_ error: AccountError, _ state: inout State) -> Effect<Action> {
    guard error == .signedOut || error == .banned else { return .none }
    state.$account.withLock { $0 = nil }
    return .send(.delegate(.signedOut))
  }
}

// MARK: - View

struct ManagePlaceView: View {
  @Bindable var store: StoreOf<ManagePlaceFeature>
  @State private var pickedPhoto: PhotosPickerItem?
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      LoadingContainer(state: store.loading, isEmpty: store.detail == nil, retry: { store.send(.retryTapped) }) {
        Form {
          Section {
            LabeledContent("الحالة") { Pill(placeStatus: store.status) }
          } footer: {
            Text("أي تعديل غير تدوير الصور يعيد المكان إلى المراجعة.")
          }
          details
          photos
          location
          Section {
            Button("حذف المكان", systemImage: "trash", role: .destructive) {
              store.send(.deletePlaceTapped)
            }
            .disabled(store.busy != nil)
          } footer: {
            NoticeFooter(notice: store.notice, field: .place)
          }
        }
        .scrollDismissesKeyboard(.interactively)
      }
      .navigationTitle("إدارة المكان")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          // Closing would cancel a change on its way and leave the list stale.
          Button("إغلاق") { dismiss() }
            .disabled(store.busy != nil)
        }
        if store.busy != nil {
          ToolbarItem(placement: .confirmationAction) { ProgressView() }
        }
      }
    }
    .task { await store.send(.task).finish() }
    .onChange(of: pickedPhoto) { _, item in
      guard let item else { return }
      pickedPhoto = nil
      store.send(.photoPicked { try await item.loadTransferable(type: Data.self) })
    }
    .confirmationDialog($store.scope(state: \.confirmation, action: \.confirmation))
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
    .interactiveDismissDisabled(store.busy != nil)
  }

  private var details: some View {
    Section {
      TextField("اسم المكان", text: $store.name)
      Picker("التصنيف", selection: $store.category) {
        ForEach(PlaceCategory.allCases, id: \.self) { category in
          Text(category.labelAr).tag(Optional(category))
        }
      }
      TextField("صف المكان وما يميزه (20 حرفاً على الأقل)", text: $store.description, axis: .vertical)
        .lineLimit(3...8)
      Button("حفظ التعديلات") { store.send(.saveDetailsTapped) }
        .disabled(store.changes == nil || store.busy != nil)
    } header: {
      Text("التفاصيل")
    } footer: {
      NoticeFooter(notice: store.notice, field: .details, hint: "\(store.description.count) / 1000")
    }
  }

  private var photos: some View {
    Section {
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) {
        ForEach(Array(store.photos.enumerated()), id: \.element.id) { index, photo in
          RemoteImage(url: URL(string: photo.thumbUrl), size: 96)
            .overlay(alignment: .bottomTrailing) {
              if store.busy == .photo(photo.id) {
                ProgressView().padding(8)
              } else {
                Menu {
                  Button("تدوير الصورة", systemImage: "rotate.right") { store.send(.rotateTapped(photo.id)) }
                  // The website keeps at least one photo.
                  if store.photos.count > 1 {
                    Button("حذف الصورة", systemImage: "trash", role: .destructive) { store.send(.deletePhotoTapped(photo.id)) }
                  }
                } label: {
                  Image(systemName: "ellipsis.circle.fill")
                    .font(.title2)
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(.primary, .regularMaterial)
                    .frame(width: 44, height: 44)
                }
                .disabled(store.busy != nil)
                .accessibilityLabel("خيارات الصورة \(index + 1) من \(store.photos.count)")
              }
            }
        }
        if store.photos.count < 10 {
          // The picker's label is not on the main actor, so it reads no store.
          let adding = store.busy == .addingPhoto
          PhotosPicker(selection: $pickedPhoto, matching: .images) {
            VStack(spacing: 4) {
              if adding {
                ProgressView()
              } else {
                Image(systemName: "plus")
              }
              Text("إضافة صورة").font(.caption)
            }
            .frame(width: 96, height: 96)
            .background(.quaternary, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
          }
          .disabled(store.busy != nil)
        }
      }
      .buttonStyle(.borderless)
      .padding(.vertical, 4)
    } header: {
      Text("الصور")
    } footer: {
      NoticeFooter(notice: store.notice, field: .photos, hint: "الحد الأقصى 10 صور")
    }
  }

  private var location: some View {
    let reading = TypedCoordinate.read(store.coordinates)
    let ok = reading != .invalid && reading != .outside
    return Section {
      TextField("34.73941, 36.67507", text: $store.coordinates)
        .keyboardType(.numbersAndPunctuation)
        .autocorrectionDisabled()
        .environment(\.layoutDirection, .leftToRight)
      Button("حفظ الموقع") { store.send(.saveLocationTapped) }
        .disabled(!ok || store.busy != nil)
    } header: {
      Text("الإحداثيات الجديدة")
    } footer: {
      switch reading {
      case .invalid:
        Text("صيغة الإحداثيات غير صحيحة، مثال: 34.73941, 36.67507").foregroundStyle(.red)
      case .outside:
        Text("الإحداثيات خارج حدود سوريا (خط العرض بين 32.0 و 37.5، خط الطول بين 35.5 و 42.5)").foregroundStyle(.red)
      case .valid:
        NoticeFooter(notice: store.notice, field: .location, hint: "خط العرض ثم خط الطول، بالدرجات العشرية.")
      }
    }
  }
}
