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
          get: { store.governorate },
          set: { store.send(.governorateSelected($0)) }
        )) {
          ForEach(SyrianGovernorate.allCases) { governorate in
            Text(governorate.nameAr).tag(governorate)
          }
        } label: {
          Label("المحافظة", systemImage: "location")
        }
        .tint(.primary)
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
        Text("تُستخدم أيضاً في الروزنامة. الطريقة رأي فقهي: قارن مع مسجدك، وبدّلها إن خالفته.")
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
    .freshness(store.loadedKey)
    .task { await store.send(.task).finish() }
  }
}

/// Where and when: the governorate, the day's two dates, and the next prayer
/// with the time left.
private struct PrayerTodaySection: View {
  let store: StoreOf<PrayerFeature>

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 4) {
        Text(store.governorate.nameAr).font(.title3.bold())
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
      if let now = store.now, let next = PrayerSchedule.next(in: store.moments, after: now) {
        HStack(spacing: 12) {
          Image(systemName: next.systemImage)
            .font(.title2)
            .legibleTint()
            .frame(width: 32)
            .accessibilityHidden(true)
          VStack(alignment: .leading, spacing: 2) {
            Text(next.isPrayer ? "الصلاة القادمة" : "القادم").font(.caption).foregroundStyle(.secondary)
            Text(next.name).font(.headline)
          }
          Spacer()
          VStack(alignment: .trailing, spacing: 2) {
            Text("المتبقي").font(.caption).foregroundStyle(.secondary)
            Text(PrayerSchedule.countdown(from: now, to: next.date))
              .font(.system(.title2, design: .rounded).weight(.bold))
              .monospacedDigit()
              .foregroundStyle(.tint)
          }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }
    } footer: {
      Text("بتوقيت دمشق")
    }
  }
}

/// The six rows: the one it is now, the next one, and a tick for each of the
/// five prayers prayed today.
private struct PrayerTimesSection: View {
  let store: StoreOf<PrayerFeature>

  var body: some View {
    let moments = store.moments
    let now = store.now ?? .distantPast
    let active = PrayerSchedule.active(in: moments, at: now)
    let next = PrayerSchedule.next(in: moments, after: now)
    let done = store.log[SyriaCalendar.isoDay(now)] ?? [:]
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

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: moment.systemImage)
        .legibleTint()
        .frame(width: 32)
        .accessibilityHidden(true)
      Text(moment.name)
        .fontWeight(isActive || isNext ? .semibold : .regular)
        .foregroundStyle(moment.isPrayer ? .primary : .secondary)
      if isActive {
        Pill(text: "الآن")
      }
      Spacer()
      Text(moment.time)
        .monospacedDigit()
        .fontWeight(isActive || isNext ? .semibold : .regular)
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
  }
}

extension PrayerMoment {
  /// The website's icon for each moment (`PrayerIcon`), as an SF Symbol.
  fileprivate var systemImage: String {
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
