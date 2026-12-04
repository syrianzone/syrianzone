import ComposableArchitecture
import SwiftUI

// MARK: - View

/// The prayer page (the web's /muslim/prayer), on `PrayerFeature`.
struct PrayerView: View {
  let store: StoreOf<PrayerFeature>

  var body: some View {
    List {
      PrayerTodaySection(store: store)
      PrayerTimesSection(store: store)
      Section {
        Picker(selection: Binding(
          get: { store.point == nil ? store.governorate : nil },
          set: { store.send($0.map(PrayerFeature.Action.governorateSelected) ?? .locateTapped) }
        )) {
          Text("موقع الجهاز (GPS)").tag(SyrianGovernorate?.none)
          ForEach(SyrianGovernorate.allCases) { governorate in
            Text(governorate.nameAr).tag(Optional(governorate))
          }
        } label: {
          Label("الموقع", systemImage: "location")
        }
        .tint(.primary)
        if store.locating {
          HStack(spacing: 12) {
            ProgressView()
            Text("جارٍ تحديد موقعك").foregroundStyle(.secondary)
          }
        }
        if let error = store.locationError {
          Label(error, systemImage: "exclamationmark.triangle")
            .foregroundStyle(.orange)
        }
        Picker(selection: Binding(
          get: { store.method },
          set: { store.send(.methodSelected($0)) }
        )) {
          ForEach(RoznamaData.shared.prayer.methods) { method in
            Text(method.name).tag(method.id)
          }
        } label: {
          Label("طريقة الحساب", systemImage: "function")
        }
        .tint(.primary)
      } header: {
        Text("إعدادات المواقيت")
      } footer: {
        Text("المحافظة والطريقة تُستخدمان أيضاً في الروزنامة. الطريقة رأي فقهي: قارن مع مسجدك، وبدّلها إن خالفته. موقع الجهاز يُطلب عند اختياره فقط، ويُرسل مقرَّباً إلى نحو 11 كم لحساب المواقيت، ولا يُحفظ.")
      }
      Section {
        NavigationLink(state: Route.State.ramadan(RamadanFeature.State(city: store.governorate))) {
          Label("إمساكية رمضان في \(store.governorate.nameAr)", systemImage: "moon.stars")
        }
        NavigationLink(state: Route.State.governorate(
          GovernorateDetailFeature.State(id: store.governorate.rawValue, name: store.governorate.nameAr)
        )) {
          Label("عن محافظة \(store.governorate.nameAr)", systemImage: "map")
        }
      }
    }
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("مواقيت الصلاة")
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.loaded?.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

/// Where and when: the governorate, the day's two dates, and the next prayer
/// with the time left.
private struct PrayerTodaySection: View {
  let store: StoreOf<PrayerFeature>
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 4) {
        Text(store.point == nil ? store.governorate.nameAr : "موقع الجهاز").font(.title3.bold())
        if let now = store.now {
          Text(SyriaCalendar.label(now, weekday: true))
            .font(.subheadline)
          Text(store.prayer?.hijriLabel ?? SyriaCalendar.hijriLabel(now))
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
      }
      .padding(.vertical, 4)
      .accessibilityElement(children: .combine)
      if let now = store.now, let next = store.next {
        // At accessibility text sizes the time left goes under the name.
        let stacked = dynamicTypeSize.isAccessibilitySize
        HStack(spacing: 12) {
          Image(systemName: next.systemImage)
            .font(.title2)
            .legibleTint()
            .frame(width: 32)
            .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 2) {
            Text(next.isPrayer ? "الصلاة القادمة" : "القادم").font(.caption).foregroundStyle(.secondary)
            Text(next.name).font(.headline)
            if stacked {
              remaining(from: now, to: next.date)
            }
          }
          Spacer()
          if !stacked {
            remaining(from: now, to: next.date)
          }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }
    } footer: {
      Text(store.point == nil ? "بتوقيت دمشق" : "بتوقيت موقعك")
    }
  }

  private func remaining(from now: Date, to date: Date) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text("المتبقي").font(.caption).foregroundStyle(.secondary)
      Text(PrayerSchedule.countdown(from: now, to: date))
        .font(.system(.title2, design: .rounded).weight(.bold))
        .monospacedDigit()
        .foregroundStyle(.tint)
    }
  }
}

/// The six rows: the one it is now, the next one, and a tick for each of the
/// five prayers prayed today.
private struct PrayerTimesSection: View {
  let store: StoreOf<PrayerFeature>

  var body: some View {
    let moments = store.moments
    let active = store.active
    let next = store.next
    let done = store.now.flatMap { store.log[SyriaCalendar.isoDay($0)] } ?? [:]
    let prayers = moments.filter(\.isPrayer)
    Section {
      if !moments.isEmpty {
        ForEach(moments) { moment in
          PrayerRow(
            moment: moment,
            isActive: moment.key == active?.key,
            isNext: moment.key == next?.key,
            isDone: done[moment.key] == true
          ) {
            store.send(.prayerToggled(moment.key))
          }
        }
      } else if store.loading == .failed {
        Button("تعذّر تحميل المواقيت. إعادة المحاولة") { store.send(.retryTapped) }
      } else {
        ProgressView().frame(maxWidth: .infinity)
      }
    } header: {
      HStack {
        Text("مواقيت اليوم")
        Spacer()
        if !prayers.isEmpty {
          let count = prayers.filter { done[$0.key] == true }.count
          Text(verbatim: "\(count)/\(prayers.count)")
            .monospacedDigit()
            .accessibilityLabel("أدّيت \(count) من \(prayers.count)")
        }
      }
    } footer: {
      Text("علّم الصلاة التي أدّيتها. يُحفظ سجل صلواتك على هذا الجهاز.")
    }
  }
}

private struct PrayerRow: View {
  let moment: PrayerMoment
  let isActive: Bool
  let isNext: Bool
  let isDone: Bool
  let toggle: () -> Void
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    // At accessibility text sizes the name, the pill and the time no longer
    // fit on a line: one goes under the other.
    let stacked = dynamicTypeSize.isAccessibilitySize
    HStack(spacing: 12) {
      Image(systemName: moment.systemImage)
        .legibleTint()
        .frame(width: 32)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 4) {
        Text(moment.name)
          .fontWeight(isActive || isNext ? .semibold : .regular)
          .foregroundStyle(moment.isPrayer ? .primary : .secondary)
        if stacked {
          if isActive {
            Pill(text: "الآن")
          }
          time
        }
      }
      if isActive, !stacked {
        Pill(text: "الآن")
      }
      Spacer()
      if !stacked {
        time
      }
      // Sunrise keeps the tick's place, so the six times line up.
      Button(action: toggle) {
        Image(systemName: isDone ? "checkmark.circle.fill" : "circle")
          .font(.title2)
          .foregroundStyle(isDone ? AnyShapeStyle(.tint) : AnyShapeStyle(.tertiary))
          .contentTransition(.symbolEffect(.replace))
          .frame(minWidth: 44, minHeight: 44)
          .contentShape(.rect)
      }
      .buttonStyle(.borderless)
      .accessibilityLabel("أدّيت صلاة \(moment.name)")
      .accessibilityAddTraits(isDone ? .isSelected : [])
      .sensoryFeedback(.selection, trigger: isDone)
      .opacity(moment.isPrayer ? 1 : 0)
      .disabled(!moment.isPrayer)
      .accessibilityHidden(!moment.isPrayer)
    }
    .listRowBackground(isActive ? Color.accentColor.opacity(0.15) : nil)
    .accessibilityElement(children: .combine)
  }

  private var time: some View {
    Text(moment.time)
      .monospacedDigit()
      .fontWeight(isActive || isNext ? .semibold : .regular)
  }
}

extension PrayerMoment {
  /// The website's icon for each moment (`PrayerIcon`), as an SF Symbol.
  /// The Roznama shows it too.
  var systemImage: String {
    switch key {
    case "Fajr": "moon.stars"
    case "Sunrise": "sunrise"
    case "Dhuhr": "sun.max"
    case "Asr": "sun.min"
    case "Maghrib": "sunset"
    case "Isha": "moon"
    default: "clock"
    }
  }
}
