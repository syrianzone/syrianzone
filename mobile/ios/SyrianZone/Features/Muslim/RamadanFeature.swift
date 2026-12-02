import ComposableArchitecture
import SwiftUI

/// إمساكية رمضان: the month's table for a governorate (the web's
/// /muslim/ramadan and /muslim/ramadan/{city}), with today's row marked, and
/// before the month a countdown to its expected start. The tables ship with
/// the app, so nothing is asked of the network.
@Reducer
struct RamadanFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.continuousClock) private var clock
  @Dependency(\.date.now) private var now

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    @Shared(.roznamaGovernorate) var storedGovernorate
    /// The governorate a `/muslim/ramadan/{city}` link opened or the person
    /// picked here: shown instead of the stored one, which this page never
    /// changes, as on the website.
    var city: SyrianGovernorate?
    /// Nil until the screen appears, then moved once a second.
    var now: Date?
    /// The Damascus day (`2026-12-01`). Kept beside `now` so the table isn't
    /// drawn again every second.
    var today = ""

    init(city: SyrianGovernorate? = nil) {
      self.city = city
    }

    var governorate: SyrianGovernorate {
      city ?? storedGovernorate
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case tick
    case governorateSelected(SyrianGovernorate)
  }

  private enum CancelID {
    case tick
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        move(&state)
        // The view awaits this effect, so the clock stops when the screen goes away.
        return Effect<Action>.run { [clock] send in
          while true {
            try await clock.sleep(for: .seconds(1))
            await send(.tick)
          }
        }
        .cancellable(id: CancelID.tick, cancelInFlight: true)

      case .tick:
        move(&state)
        return .none

      case .governorateSelected(let governorate):
        state.city = governorate
        return .none
      }
    }
  }

  private func move(_ state: inout State) {
    state.now = now
    let today = SyriaCalendar.isoDay(now)
    if state.today != today {
      state.today = today
    }
  }
}

// MARK: - View

struct RamadanView: View {
  let store: StoreOf<RamadanFeature>

  var body: some View {
    let table = Imsakiya.current(on: store.today)
    List {
      if let table {
        let governorate = store.governorate
        RamadanStatusSection(store: store, table: table)
        Section {
          Picker(selection: Binding(
            get: { governorate },
            set: { store.send(.governorateSelected($0)) }
          )) {
            ForEach(SyrianGovernorate.allCases) { option in
              Text(option.nameAr).tag(option)
            }
          } label: {
            Label("المحافظة", systemImage: "location")
          }
          .tint(.primary)
          NavigationLink(state: Route.State.prayer(PrayerFeature.State(city: governorate))) {
            Label("مواقيت الصلاة في \(governorate.nameAr)", systemImage: "clock")
          }
        }
        RamadanTableSection(table: table, governorate: governorate, today: store.today)
        Section {
          Text(
            "تُحسب المواقيت لإحداثيات \(governorate.nameAr) وفق طريقة رابطة العالم الإسلامي (زاوية الفجر 18° وزاوية العشاء 17°) بتوقيت دمشق. وقت الإمساك تنبيه احتياطي يسبق أذان الفجر بعشر دقائق، بينما يبدأ الصيام شرعياً عند طلوع الفجر الصادق (وقت أذان الفجر)."
          )
          .font(.footnote)
          Text(
            "تاريخ الغرة الفلكي المتوقع (\(dayLabel(table.meta.expectedStartDate))) يظل خاضعاً لإعلان تحرّي الهلال الرسمي في سوريا، وقد يتقدم اليوم الأول أو يتأخر يوماً واحداً تبعاً للرؤية الشرعية."
          )
          .font(.footnote)
        } header: {
          Text("ملاحظات الحساب وتحرّي الهلال")
        }
      }
    }
    .overlay {
      if table == nil {
        ContentUnavailableView("لا توجد إمساكية بعد", systemImage: "moon.stars")
      }
    }
    .navigationTitle("إمساكية رمضان")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

/// What the website's Ramadan page opens with: the expected dates, where
/// today sits against them, and before the month a live countdown.
private struct RamadanStatusSection: View {
  let store: StoreOf<RamadanFeature>
  let table: Imsakiya

  var body: some View {
    let year = String(table.meta.hijriYear)
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(table.title).font(.title3.bold())
        // The phase needs the day, which the first tick brings.
        if let now = store.now {
          switch table.phase(on: store.today) {
          case .before:
            let start = SyriaCalendar.parseISODay(table.meta.expectedStartDate) ?? now
            Text("العدّ التنازلي لبداية شهر رمضان المبارك").font(.headline)
            Text("بقي \(RoznamaText.days(SyriaCalendar.days(from: now, to: start))) تقريباً على الغرة الفلكية.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
            RamadanCountdown(parts: table.countdown(from: now))
          case .during:
            Text("شهر رمضان المبارك \(year) هـ جارٍ حالياً").font(.headline)
            Text("اختر محافظتك لعرض جدول اليوم ومواقيت الإمساك والفجر والمغرب (الإفطار).")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          case .after:
            Text("أرشيف إمساكية رمضان \(year) هـ").font(.headline)
            Text("انقضى شهر رمضان \(year) هـ؛ تبقى الجداول متاحة للمراجعة والمرجعية الفلكية.")
              .font(.subheadline)
              .foregroundStyle(.secondary)
          }
        }
      }
      .padding(.vertical, 4)
      LabeledContent("غرة رمضان المتوقعة فلكياً", value: dayLabel(table.meta.expectedStartDate))
      LabeledContent("عدد الأيام", value: "\(RoznamaText.days(table.meta.daysCount)) · توقيت دمشق")
    }
  }
}

/// Days, hours, minutes and seconds, in the website's four boxes.
private struct RamadanCountdown: View {
  let parts: (days: Int, hours: Int, minutes: Int, seconds: Int)

  var body: some View {
    HStack(spacing: 8) {
      box(String(parts.days), "يوم")
      box(String(format: "%02d", parts.hours), "ساعة")
      box(String(format: "%02d", parts.minutes), "دقيقة")
      box(String(format: "%02d", parts.seconds), "ثانية")
    }
    .accessibilityElement(children: .combine)
  }

  private func box(_ value: String, _ unit: String) -> some View {
    VStack(spacing: 2) {
      Text(value)
        .font(.system(.title2, design: .rounded).weight(.bold))
        .monospacedDigit()
        .foregroundStyle(.tint)
      Text(unit).font(.caption).foregroundStyle(.secondary)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 8)
    .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
  }
}

/// The month, a day a row: the three times an imsakiya is read for as
/// columns, the day's other four under them.
private struct RamadanTableSection: View {
  let table: Imsakiya
  let governorate: SyrianGovernorate
  let today: String
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    Section {
      // At accessibility text sizes each row names its own times.
      if !dynamicTypeSize.isAccessibilitySize {
        HStack(spacing: 16) {
          Text("رمضان")
          Spacer()
          column("الإمساك")
          column("الفجر")
          column("الإفطار")
        }
        .font(.caption)
        .foregroundStyle(.secondary)
        .accessibilityHidden(true)
      }
      ForEach(table.governorates[governorate.rawValue] ?? []) { day in
        RamadanDayRow(day: day, isToday: day.date == today)
      }
    } header: {
      Text("جدول رمضان في \(governorate.nameAr)")
    } footer: {
      Text("من \(dayLabel(table.meta.expectedStartDate)) إلى \(dayLabel(table.meta.expectedEndDate)). الإفطار عند أذان المغرب.")
    }
  }

  /// A heading as wide as the times under it, so the columns line up at any
  /// text size.
  private func column(_ title: String) -> some View {
    Text(verbatim: "00:00")
      .font(.body)
      .monospacedDigit()
      .hidden()
      .overlay { Text(title).fixedSize() }
  }
}

private struct RamadanDayRow: View {
  let day: Imsakiya.Day
  let isToday: Bool
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    let date = dayLabel(day.date, year: false)
    // At accessibility text sizes three times no longer fit beside the day:
    // they go under it with their names, free to wrap.
    let stacked = dynamicTypeSize.isAccessibilitySize
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 16) {
        Text(verbatim: "\(day.hijriDay) رمضان")
          .fontWeight(.semibold)
          .lineLimit(1)
        if isToday, !stacked {
          Pill(text: "اليوم")
        }
        Spacer(minLength: 0)
        if !stacked {
          Group {
            Text(day.imsak)
            Text(day.fajr)
            Text(day.maghrib).fontWeight(.semibold).foregroundStyle(.tint)
          }
          .monospacedDigit()
          .layoutPriority(1)
        }
      }
      if stacked {
        if isToday {
          Pill(text: "اليوم")
        }
        Text(verbatim: "الإمساك \(day.imsak) · الفجر \(day.fajr) · الإفطار \(day.maghrib)")
          .monospacedDigit()
      }
      Text(verbatim: "\(day.weekdayAr)، \(date) · الشروق \(day.sunrise) · الظهر \(day.dhuhr) · العصر \(day.asr) · العشاء \(day.isha)")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    .listRowBackground(isToday ? Color.accentColor.opacity(0.15) : nil)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(
      "\(day.hijriDay) رمضان، \(day.weekdayAr) \(date). الإمساك \(day.imsak)، الفجر \(day.fajr)، الشروق \(day.sunrise)، الظهر \(day.dhuhr)، العصر \(day.asr)، الإفطار \(day.maghrib)، العشاء \(day.isha)"
    )
    .accessibilityAddTraits(isToday ? .isSelected : [])
  }
}

/// `8 شباط 2027` for `2027-02-08`.
private func dayLabel(_ iso: String, year: Bool = true) -> String {
  SyriaCalendar.parseISODay(iso).map { SyriaCalendar.label($0, year: year) } ?? iso
}
