import ComposableArchitecture
import MapKit
import PhotosUI
import SwiftUI
import UIKit

// MARK: - View

struct AddPlaceView: View {
  @Bindable var store: StoreOf<AddPlaceFeature>
  @State private var position: MapCameraPosition
  @State private var picked: [PhotosPickerItem] = []
  @FocusState private var focus: FormProblem.Field?
  @Environment(\.openWebPage) private var openWebPage
  @Environment(\.isPresented) private var isPresented

  init(store: StoreOf<AddPlaceFeature>) {
    _store = Bindable(store)
    // The chosen pin first: a view built again after a move keeps it.
    _position = State(initialValue: (store.point ?? store.cameraTarget).map { .region(Self.region($0)) } ?? .region(.syria))
  }

  var body: some View {
    Group {
      if store.account == nil {
        signedOut
      } else if store.sent {
        ContentUnavailableView(
          "تم إرسال المكان",
          systemImage: "checkmark.circle.fill",
          description: Text("سيظهر على الخريطة بعد موافقة المشرفين.")
        )
      } else {
        form
      }
    }
    .navigationTitle("إضافة مكان جديد")
    .navigationBarTitleDisplayMode(.inline)
    .sensoryFeedback(.success, trigger: store.sent)
    // A filled form asks before it closes, as the website does. Only a
    // pushed form has a back button to replace.
    .navigationBarBackButtonHidden(guardsDraft)
    .toolbar {
      if guardsDraft {
        ToolbarItem(placement: .topBarLeading) {
          Button {
            store.send(.backTapped)
          } label: {
            Label("رجوع", systemImage: "chevron.backward")
          }
        }
      }
    }
    .confirmationDialog($store.scope(state: \.leaving, action: \.leaving))
    .task { await store.send(.task).finish() }
  }

  private var guardsDraft: Bool {
    isPresented && store.hasContent && !store.sent && !store.sending
  }

  /// CI and builds without a Google client cannot sign in: they offer the
  /// website's form instead of a button that does nothing.
  private var signedOut: some View {
    ContentUnavailableView {
      Label("سجّل الدخول لإضافة مكان", systemImage: "person.crop.circle.badge.plus")
    } description: {
      Text(GoogleOAuth.configured == nil
        ? "يحتاج إرسال الأماكن إلى تسجيل الدخول، وهو غير متاح في هذه النسخة من التطبيق. يمكنك إضافة المكان من الموقع."
        : "سجّل الدخول من الإعدادات في الصفحة الرئيسية لتضيف أماكن جديدة على الخريطة وتتابع مراجعتها.")
    } actions: {
      if GoogleOAuth.configured == nil, let url = Site.url(store.point.map { "/mishwar?add_lat=\($0.lat)&add_lng=\($0.lng)" } ?? "/mishwar") {
        Button("أضف المكان من الموقع") { openWebPage(url) }
          .buttonStyle(.borderedProminent)
      }
    }
  }

  private var form: some View {
    Form {
      Section {
        Map(position: $position) {
          UserAnnotation()
        }
        .overlay {
          Image(systemName: "scope")
            .font(.title)
            .foregroundStyle(.red)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
        .onMapCameraChange(frequency: .onEnd) { context in
          let center = context.region.center
          store.send(.cameraMoved(PlacePoint(lat: center.latitude, lng: center.longitude), span: context.region.span.latitudeDelta))
        }
        .frame(height: 260)
        .listRowInsets(EdgeInsets())
        .accessibilityLabel("خريطة لتحديد موقع المكان")
        Button {
          store.send(.locateTapped)
        } label: {
          if store.locating {
            ProgressView()
          } else {
            Label("استخدم موقعي", systemImage: "location.fill")
          }
        }
        .disabled(store.locating)
        if let message = store.locationError {
          Text(message).font(.caption).foregroundStyle(.red)
        }
        problem(.location)
      } header: {
        Text("الموقع")
      } footer: {
        if let point = store.point {
          Text(String(format: "%.5f, %.5f", point.lat, point.lng))
            .monospacedDigit()
            .environment(\.layoutDirection, .leftToRight)
        } else {
          Text("قرّب الخريطة وحرّكها حتى تقع العلامة على المكان.")
        }
      }

      if !store.duplicates.isEmpty {
        Section {
          ForEach(store.duplicates, id: \.id) { place in
            NavigationLink(state: Route.State.place(PlaceDetailFeature.State(id: place.id, name: place.name))) {
              ItemRow(
                title: place.name,
                subtitle: MishwarRules.distance(meters: place.distanceM),
                imageURL: place.thumbUrl.flatMap(URL.init(string:)),
                systemImage: PlaceCategory(rawValue: place.category)?.systemImage ?? "mappin"
              )
            }
          }
        } header: {
          Text("يوجد أماكن قريبة من النقطة المحددة")
        } footer: {
          Text("إن كان مكانك أحدها فلا حاجة لإضافته. وإن كان مختلفاً فتابع.")
        }
      }

      Section("المكان") {
        TextField("اسم المكان، مثال: مقهى النوفرة", text: $store.name)
          .focused($focus, equals: .name)
          .submitLabel(.next)
          .onSubmit { focus = .description }
        problem(.name)
        Picker("التصنيف", selection: $store.category) {
          Text("اختر التصنيف").tag(PlaceCategory?.none)
          ForEach(PlaceCategory.allCases, id: \.self) { category in
            Text(category.labelAr).tag(Optional(category))
          }
        }
        problem(.category)
        TextField("صف المكان وما يميزه (20 حرفاً على الأقل)", text: $store.description, axis: .vertical)
          .lineLimit(4...10)
          .focused($focus, equals: .description)
        problem(.description)
        Text("\(MishwarRules.textLength(store.description)) / 1000")
          .font(.caption)
          .foregroundStyle(.secondary)
          .monospacedDigit()
          .environment(\.layoutDirection, .leftToRight)
      }

      photosSection

      Section {
        if let error = store.error {
          Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
        }
        if store.cutOff {
          VStack(alignment: .leading, spacing: 8) {
            Label(
              "انقطع الإرسال قبل أن يصل رد الموقع، وربما وصل المكان. تحقّق من «مساهماتي» في مشوار على الموقع قبل أن ترسله مرة أخرى.",
              systemImage: "exclamationmark.triangle.fill"
            )
            .foregroundStyle(.orange)
            if let url = Site.url("/mishwar") {
              Button("افتح مشوار في الموقع") { openWebPage(url) }
            }
            Button("تحقّقت، أرسله مرة أخرى") { store.send(.resendConfirmed) }
          }
          .buttonStyle(.bordered)
        }
        Button {
          focus = nil
          store.send(.sendTapped)
        } label: {
          HStack(spacing: 8) {
            if store.sending {
              ProgressView()
            }
            Text("إرسال المكان")
          }
          .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .disabled(store.sending || store.cutOff)
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      } footer: {
        Text("يظهر المكان على الخريطة بعد موافقة المشرفين.")
      }
    }
    .scrollDismissesKeyboard(.interactively)
    .onChange(of: store.cameraTarget) { _, target in
      if let target {
        withAnimation(.snappy) { position = .region(Self.region(target)) }
      }
    }
    .onChange(of: store.problem) { _, problem in
      if let problem, problem.field != .location, problem.field != .photos {
        focus = problem.field
      }
    }
    .sensoryFeedback(.error, trigger: store.problem) { _, problem in problem != nil }
  }

  private var photosSection: some View {
    Section {
      if !store.photos.isEmpty {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 8) {
            ForEach(Array(store.photos.enumerated()), id: \.offset) { index, photo in
              Image(uiImage: UIImage(data: photo.preview) ?? UIImage())
                .resizable()
                .scaledToFill()
                .frame(width: 80, height: 80)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(alignment: .topTrailing) {
                  Button {
                    store.send(.photoRemoved(index))
                  } label: {
                    Image(systemName: "xmark.circle.fill")
                      .font(.title3)
                      .symbolRenderingMode(.palette)
                      .foregroundStyle(.white, .black.opacity(0.6))
                      .frame(width: 44, height: 44, alignment: .topTrailing)
                  }
                  .buttonStyle(.plain)
                  .accessibilityLabel("إزالة الصورة \(index + 1)")
                }
            }
          }
          .padding(.vertical, 4)
        }
      }
      // The picker's label is a Sendable closure: it cannot read the store.
      let pickTitle = store.photos.isEmpty ? "اختر الصور" : "أضف صوراً أخرى"
      PhotosPicker(selection: $picked, maxSelectionCount: max(1, 10 - store.photos.count), matching: .images) {
        Label(pickTitle, systemImage: "photo.on.rectangle.angled")
      }
      .disabled(store.photos.count >= 10)
      if let note = store.photoNote {
        Text(note).font(.caption).foregroundStyle(.orange)
      }
      problem(.photos)
    } header: {
      Text("الصور (\(store.photos.count) من 10)")
    }
    .task(id: picked) {
      guard !picked.isEmpty else { return }
      var photos: [AddPlaceFeature.Photo] = []
      for item in picked {
        guard let data = try? await item.loadTransferable(type: Data.self) else { continue }
        // Off the main thread: decoding ten full-size photos takes a moment.
        if let photo = await Task.detached(priority: .userInitiated, operation: { AddPlaceFeature.Photo(data) }).value {
          photos.append(photo)
        }
      }
      store.send(.photosPicked(photos, skipped: picked.count - photos.count))
      picked = []
    }
  }

  @ViewBuilder
  private func problem(_ field: FormProblem.Field) -> some View {
    if let problem = store.problem, problem.field == field {
      Text(problem.message).font(.caption).foregroundStyle(.red)
    }
  }

  private static func region(_ point: PlacePoint) -> MKCoordinateRegion {
    MKCoordinateRegion(
      center: CLLocationCoordinate2D(latitude: point.lat, longitude: point.lng),
      span: MKCoordinateSpan(latitudeDelta: 0.01, longitudeDelta: 0.01)
    )
  }
}
