import ComposableArchitecture
import SwiftUI

struct TransitStudioView: View {
  @Bindable var store: StoreOf<TransitStudioFeature>
  @Environment(\.horizontalSizeClass) private var sizeClass
  @FocusState private var focus: Field?

  private enum Field: Hashable {
    case nameAr
    case stop(Int)
  }

  var body: some View {
    Group {
      if store.showsEditor {
        if sizeClass == .regular {
          HStack(spacing: 0) {
            form.frame(width: 380)
            Divider()
            map
          }
        } else {
          VStack(spacing: 0) {
            map.frame(minHeight: 220, idealHeight: 320, maxHeight: 360)
            form
          }
        }
      } else {
        signedOut
      }
    }
    .navigationTitle("استوديو ترانزيت")
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      ToolbarItem(placement: .primaryAction) {
        if store.account != nil {
          Button("مساهماتي", systemImage: "tray.full") { store.send(.submissionsTapped) }
        }
      }
    }
    .task(id: store.account?.id) { await store.send(.task).finish() }
    .onChange(of: store.focusedStop) { _, id in focus = id.map(Field.stop) }
    .onChange(of: store.problems) { _, problems in
      if problems[.nameAr] != nil {
        focus = .nameAr
      }
    }
    .sensoryFeedback(.success, trigger: store.submitted)
    .sheet(item: $store.scope(state: \.submissions, action: \.submissions)) { store in
      TransitSubmissionsView(store: store)
    }
    .confirmationDialog($store.scope(state: \.confirmation, action: \.confirmation))
  }

  // MARK: - Map

  private var map: some View {
    TransitStudioMap(
      draft: store.draft,
      mode: store.mode,
      reference: store.reference,
      city: store.city,
      tapped: { store.send(.mapTapped($0)) },
      pointMoved: { store.send(.pointMoved($0, $1)) },
      pointRemoved: { store.send(.pointRemoved($0)) },
      stopMoved: { store.send(.stopMoved($0, $1)) },
      stopTapped: { store.send(.stopTapped($0)) }
    )
    .overlay(alignment: .bottom) {
      if store.mode != .idle {
        modeBar
      }
    }
  }

  /// What a tap does now, with undo and done, over the map.
  private var modeBar: some View {
    HStack(spacing: 12) {
      Text(store.mode == .line
        ? "اضغط على الخريطة لإضافة نقطة (\(store.draft.line.count) نقطة). اسحب نقطة لنقلها."
        : "اضغط على الخريطة لوضع محطة، فتتحاذى على الخط.")
        .font(.footnote.weight(.medium))
        .lineLimit(3)
      Spacer(minLength: 0)
      if store.mode == .line {
        Button("تراجع عن النقطة", systemImage: "arrow.uturn.backward") { store.send(.undoTapped) }
          .labelStyle(.iconOnly)
          .buttonStyle(.bordered)
          .disabled(store.draft.line.isEmpty)
      }
      Button("تم") { store.send(.doneTapped) }
        .buttonStyle(.borderedProminent)
    }
    .padding(12)
    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .padding(12)
  }

  // MARK: - Form

  private var form: some View {
    List {
      if let submitted = store.submitted {
        success(submitted)
      } else {
        citySection
        lineSection
        stopsSection
        colorSection
        detailsSection
        submitSection
      }
    }
    .scrollDismissesKeyboard(.interactively)
  }

  private var citySection: some View {
    Section {
      if store.draft.isEditMode {
        Label(store.draft.editingRouteID != nil ? "اقتراح تعديل على خط منشور" : "تعديل مسودة أرسلتها", systemImage: "pencil.line")
      }
      if store.loadingEdit {
        HStack(spacing: 8) {
          ProgressView()
          Text("جارٍ تحميل المسار للتعديل…").foregroundStyle(.secondary)
        }
      }
      if let notice = store.notice {
        Label(notice, systemImage: "exclamationmark.triangle").foregroundStyle(.orange)
      }
      Picker("المدينة", selection: Binding(get: { store.draft.cityID }, set: { store.send(.citySelected($0)) })) {
        ForEach(store.studioCities, id: \.id) { city in
          Text("\(city.nameAr) (\(city.routeCount) مسار)").tag(city.id)
        }
      }
      FieldError(store.problems[.city])
    } footer: {
      if let city = store.city {
        Text("يتم ضبط نطاق الخريطة والتقريب تلقائياً على حدود مدينة \(city.nameAr).")
      }
    }
  }

  private var lineSection: some View {
    Section {
      let count = store.draft.line.count
      if count < 2, store.mode != .line {
        Button("ابدأ رسم المسار", systemImage: "point.topleft.down.to.point.bottomright.curvepath") {
          store.send(.modeTapped(.line))
        }
      } else {
        HStack {
          Label("المسار جاهز (\(count) نقطة)", systemImage: count >= 2 ? "checkmark.circle.fill" : "circle.dashed")
            .foregroundStyle(count >= 2 ? .green : .secondary)
          Spacer()
          Button(store.mode == .line ? "إيقاف إضافة نقاط" : "تعديل وتمديد الخط") { store.send(.modeTapped(.line)) }
            .buttonStyle(.bordered)
        }
      }
      if store.overlapsPublished {
        HStack(alignment: .top) {
          Label("يوجد مسار قريب بالفعل. تأكد أن مسارك يختلف أو يكمل الخطوط الحالية.", systemImage: "exclamationmark.triangle")
            .foregroundStyle(.orange)
          Spacer(minLength: 0)
          Button("إخفاء التحذير", systemImage: "xmark") { store.send(.overlapDismissed) }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
        }
      }
      FieldError(store.problems[.line])
      if !store.draft.line.isEmpty {
        Button("إعادة رسم المسار من جديد", systemImage: "arrow.counterclockwise", role: .destructive) {
          store.send(.redrawTapped)
        }
      }
    } header: {
      Text("خط المسار")
    } footer: {
      Text("في وضع التعديل: اضغط على الخريطة لإضافة نقطة في آخر الخط، واسحب أي نقطة لنقلها، واضغط عليها لحذفها. تتبع المحطات الخط تلقائياً.")
    }
  }

  private var stopsSection: some View {
    Section {
      Button(
        store.mode == .stops ? "إيقاف وضع المحطات" : "إضافة محطات حافلات",
        systemImage: store.mode == .stops ? "checkmark" : "mappin.and.ellipse"
      ) {
        store.send(.modeTapped(.stops))
      }
      if store.draft.stops.isEmpty {
        Text("لم تضف أي محطات بعد.").foregroundStyle(.secondary)
      }
      ForEach(Array(store.draft.stops.enumerated()), id: \.element.id) { index, stop in
        HStack(spacing: 12) {
          Text("\(index + 1)")
            .font(.caption.weight(.bold))
            .foregroundStyle(.white)
            .frame(width: 24, height: 24)
            .background(TransitMap.color(store.draft.colorIndex), in: Circle())
            .accessibilityHidden(true)
          TextField("اسم المحطة…", text: Binding(get: { stop.nameAr }, set: { store.send(.stopNamed(stop.id, $0)) }))
            .focused($focus, equals: .stop(stop.id))
            .submitLabel(.done)
            .accessibilityLabel("اسم المحطة \(index + 1)")
        }
      }
      .onDelete { offsets in
        for id in offsets.map({ store.draft.stops[$0].id }) {
          store.send(.stopRemoved(id))
        }
      }
      FieldError(store.problems[.stops])
    } header: {
      Text("المحطات (\(store.draft.stops.count))")
    } footer: {
      Text("اضغط على الخريطة لوضع محطات الحافلات. تتحاذى وتتحرك المحطات تلقائياً على خط المسار. اسحب محطة في القائمة إلى الجانب لحذفها.")
    }
  }

  private var colorSection: some View {
    Section("لون الخط") {
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 8)], spacing: 8) {
        ForEach(TransitMap.palette.indices, id: \.self) { index in
          let selected = TransitLogic.paletteSlot(store.draft.colorIndex, count: TransitMap.palette.count) == index
          Button {
            store.send(.colorTapped(index))
          } label: {
            Circle()
              .fill(TransitMap.color(index))
              .frame(width: 36, height: 36)
              .overlay {
                if selected {
                  Image(systemName: "checkmark").font(.caption.weight(.bold)).foregroundStyle(.white)
                }
              }
              .frame(width: 44, height: 44)
          }
          .buttonStyle(.plain)
          .accessibilityLabel("لون \(index + 1)")
          .accessibilityAddTraits(selected ? .isSelected : [])
        }
      }
      .padding(.vertical, 4)
      .sensoryFeedback(.selection, trigger: store.draft.colorIndex)
    }
  }

  private var detailsSection: some View {
    Section("بيانات وتفاصيل المسار") {
      VStack(alignment: .leading, spacing: 4) {
        TextField("اسم المسار بالعربية", text: $store.draft.nameAr, prompt: Text("اسم المسار بالعربية، مثال: باب توما، برامكة"))
          .focused($focus, equals: .nameAr)
          .submitLabel(.done)
        FieldError(store.problems[.nameAr])
      }
      VStack(alignment: .leading, spacing: 4) {
        TextField("الاسم بالإنجليزية (اختياري)", text: $store.draft.nameEn, prompt: Text("الاسم بالإنجليزية (اختياري)"))
          .environment(\.layoutDirection, .leftToRight)
          .autocorrectionDisabled()
          .submitLabel(.done)
        FieldError(store.problems[.nameEn])
      }
      VStack(alignment: .leading, spacing: 4) {
        TextField("التعرفة", text: $store.draft.price, prompt: Text("التعرفة بالليرة السورية (اختياري)، مثال: 1500"))
          .keyboardType(.numberPad)
        FieldError(store.problems[.price])
      }
      VStack(alignment: .leading, spacing: 4) {
        TextField("ملاحظات", text: $store.draft.notes, prompt: Text("ملاحظات إضافية (اختياري)"), axis: .vertical)
          .lineLimit(2...6)
        FieldError(store.problems[.notes])
      }
    }
  }

  @ViewBuilder
  private var submitSection: some View {
    Section {
      LabeledContent("المدينة", value: store.city?.nameAr ?? "غير محددة")
      LabeledContent("اسم المسار", value: store.draft.nameAr.isEmpty ? "غير محدد" : store.draft.nameAr)
      LabeledContent("نقاط الخط", value: "\(store.draft.line.count) نقطة")
      LabeledContent("عدد المحطات", value: "\(store.draft.stops.count) محطة")
      if let name = store.account?.name {
        LabeledContent("مسجل باسم", value: name)
      }
      Button {
        store.send(.submitTapped)
      } label: {
        HStack(spacing: 8) {
          if store.submitting {
            ProgressView()
          }
          Text(store.draft.editingDraftID != nil ? "تحديث المسودة باسمي" : "إرسال المسودة باسمي")
        }
        .frame(maxWidth: .infinity, minHeight: 44)
      }
      .buttonStyle(.borderedProminent)
      .disabled(store.submitting || store.account == nil)
      .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
      if let problem = store.firstProblem ?? store.message {
        Text(problem).font(.caption).foregroundStyle(.red)
      }
      if store.closedDraft {
        Button("إرسالها مسودة جديدة", systemImage: "doc.badge.plus") { store.send(.newDraftTapped) }
          .buttonStyle(.bordered)
      }
    } header: {
      Text("الإرسال")
    } footer: {
      Text("يراجع المشرفون المسودة، وتُنشر على الخريطة بعد اعتمادها.")
    }
    Section {
      Button("إعادة ضبط المسودة", role: .destructive) { store.send(.resetTapped) }
        .disabled(store.submitting)
    }
  }

  private func success(_ submitted: TransitStudioFeature.Submitted) -> some View {
    Section {
      VStack(spacing: 12) {
        Image(systemName: "checkmark.circle.fill")
          .font(.largeTitle)
          .foregroundStyle(.green)
          .accessibilityHidden(true)
        Text(submitted.wasEdit ? "تم تحديث المسار بنجاح!" : "تم إرسال المسودة بنجاح!").font(.headline)
        Text(submitted.wasEdit
          ? "تم حفظ التعديلات وإرسالها للمراجعة. ستظهر على الخريطة بعد اعتمادها."
          : "رقم المسودة #\(submitted.id.map(String.init) ?? ""). سيراجعها المشرفون قريباً، وتُنشر بعد اعتمادها.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .accessibilityElement(children: .combine)
      Button("تعديل المسار الحالي", systemImage: "pencil") { store.send(.editAgainTapped) }
      Button("رسم مسار جديد", systemImage: "plus") { store.send(.newRouteTapped) }
      if let city = store.city {
        NavigationLink(state: Route.State.transitCity(TransitCityFeature.State(cityID: city.id, nameAr: city.nameAr))) {
          Label("العودة لخريطة المواصلات", systemImage: "map")
        }
      }
    }
  }

  // MARK: - Signed out

  private var signedOut: some View {
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          Label("ارسم خطاً أو اقترح تعديلاً", systemImage: "point.topleft.down.to.point.bottomright.curvepath")
            .font(.headline)
          Text("يتطلب استوديو ترانزيت تسجيل الدخول بحساب Google لتُنسب المساهمة لك وتتمكن من متابعتها وتعديلها لاحقاً. يراجع المشرفون كل مسار قبل نشره على الخريطة.")
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
      }
      // Builds without a Google client have no sign-in.
      if GoogleOAuth.configured != nil {
        AccountSection(store: store.scope(state: \.signIn, action: \.signIn))
      } else {
        Section {
          Label("تسجيل الدخول غير متاح في هذه النسخة من التطبيق.", systemImage: "person.crop.circle.badge.exclamationmark")
            .foregroundStyle(.secondary)
        }
      }
    }
  }
}

/// A problem shown under its field.
private struct FieldError: View {
  let message: String?

  init(_ message: String?) {
    self.message = message
  }

  var body: some View {
    if let message {
      Text(message).font(.caption).foregroundStyle(.red)
    }
  }
}
