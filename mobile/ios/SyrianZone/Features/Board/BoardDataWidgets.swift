import ComposableArchitecture
import SwiftUI

// The widgets that show an answer from the server. Each handles its own
// loading, empty and failed states inside its card, so one widget that cannot
// load never blanks the board.

/// The card of a widget with a question for the server: its answer when
/// there is one (a saved copy first), otherwise loading, or failed with a way
/// to try again.
struct BoardDataTile<Content: View>: View {
  let store: StoreOf<BoardFeature>
  let query: BoardQuery
  let title: String
  let systemImage: String
  var scrolls = true
  let failure: String
  @ViewBuilder let content: (BoardData) -> Content

  var body: some View {
    let slot = store.slots[query]
    BoardTile(title: title, systemImage: systemImage, alignment: slot?.data == nil || !scrolls ? .center : .top, scrolls: scrolls) {
      if let data = slot?.data {
        content(data)
      } else if slot?.loading == .failed {
        BoardTileNote(text: failure, button: "إعادة المحاولة") { store.send(.retryTapped(query)) }
      } else {
        ProgressView().padding(12)
      }
    }
    .task(id: query) { store.send(.widgetAppeared(query)) }
  }
}

/// Every such widget, by what it asks.
struct BoardDataWidget: View {
  let store: StoreOf<BoardFeature>
  let query: BoardQuery
  let now: Date

  var body: some View {
    switch query {
    case .weather(let governorate):
      BoardDataTile(store: store, query: query, title: "الطقس · \(governorate.nameAr)", systemImage: "cloud.sun", scrolls: false, failure: "تعذر تحميل الطقس") { data in
        if case .weather(let weather) = data {
          BoardWeatherView(weather: weather)
        }
      }
    case .prayer(let governorate, _, _):
      BoardDataTile(store: store, query: query, title: "مواقيت الصلاة · \(governorate.nameAr)", systemImage: "moon", scrolls: false, failure: "تعذر تحميل المواقيت") { data in
        if case .prayer(let prayer) = data {
          BoardPrayerView(prayer: prayer, now: now)
        }
      }
    case .events(let governorate, _):
      let place = governorate?.nameAr ?? "كل سوريا"
      BoardDataTile(store: store, query: query, title: "فعاليات اليوم · \(place)", systemImage: "calendar", failure: "تعذر تحميل الفعاليات") { data in
        if case .events(let events) = data {
          BoardEventsView(events: events, place: place)
        }
      }
    case .guides:
      BoardDataTile(store: store, query: query, title: "المرشدون", systemImage: "person.2", failure: "تعذر تحميل المرشدين") { data in
        if case .guides(let guides) = data {
          BoardGuidesView(guides: guides)
        }
      }
    case .nearby:
      BoardDataTile(store: store, query: query, title: "أماكن قريبة", systemImage: "mappin.and.ellipse", failure: "تعذر تحميل الأماكن") { data in
        if case .nearby(let places) = data {
          BoardNearbyView(places: places)
        }
      }
    case .transit:
      BoardDataTile(store: store, query: query, title: "المواصلات", systemImage: "bus", failure: "تعذر تحميل المدن") { data in
        if case .transit(let cities) = data {
          BoardTransitView(cities: cities)
        }
      }
    case .answers:
      BoardDataTile(store: store, query: query, title: "إجابات سوريا", systemImage: "bubble.left.and.bubble.right", failure: "تعذر تحميل الأسئلة") { data in
        if case .answers(let questions) = data {
          BoardAnswersView(questions: questions)
        }
      }
    case .feed(let source):
      BoardDataTile(store: store, query: query, title: feedTitle(source), systemImage: "newspaper", failure: "تعذر تحميل الأخبار") { data in
        if case .feed(let feed) = data {
          BoardFeedView(feed: feed)
        }
      }
    case .recipe:
      BoardDataTile(store: store, query: query, title: "وصفة اليوم", systemImage: "fork.knife", scrolls: false, failure: "تعذر تحميل وصفة اليوم") { data in
        if case .recipe(let recipe) = data {
          BoardRecipeView(recipe: recipe)
        }
      }
    }
  }

  /// The feed's own title once it has loaded, the source's name until then.
  private func feedTitle(_ source: String) -> String {
    if case .feed(let feed)? = store.slots[query]?.data, !feed.title.isEmpty {
      return feed.title
    }
    return BoardWidgets.feedSources.first { $0.value == source }?.label ?? "الأخبار"
  }
}

/// Nearby places wait for a position, asked for when the person taps and
/// kept for this visit only.
struct BoardNearbyWidget: View {
  let store: StoreOf<BoardFeature>
  let query: BoardQuery?
  let now: Date

  var body: some View {
    if let query {
      BoardDataWidget(store: store, query: query, now: now)
    } else {
      BoardTile(title: "أماكن قريبة", systemImage: "mappin.and.ellipse", alignment: .center) {
        if store.locating == .loading {
          ProgressView().padding(12)
        } else {
          BoardTileNote(
            text: store.locating == .failed
              ? "تعذّر تحديد موقعك. اسمح للتطبيق بمعرفته من الإعدادات، أو حاول في مكان مفتوح."
              : "هذا الويدجت يحتاج إلى موقعك، لهذا البحث فقط ولا يُحفظ.",
            button: "استخدم موقعي",
            systemImage: "location.fill"
          ) { store.send(.locateTapped) }
        }
      }
    }
  }
}

/// The Quran radio is a screen of its own: the widget is the way there.
struct BoardQuranWidget: View {
  @Environment(\.openURL) private var openURL

  var body: some View {
    BoardTile(title: "إذاعة القرآن الكريم", systemImage: "dot.radiowaves.left.and.right", alignment: .center) {
      BoardTileNote(text: "تلاوة متواصلة مع نصّ ما يُقرأ", button: "افتح القرآن الكريم", systemImage: "book") {
        if let url = Site.url("/muslim/quran") {
          openURL(url)
        }
      }
    }
  }
}

// MARK: - Weather

private struct BoardWeatherView: View {
  let weather: Weather

  var body: some View {
    let current = HStack(spacing: 12) {
      // Tinted, not multicolour: a white cloud or moon is lost on a light card.
      Image(systemName: WeatherSymbols.current(weather.icon))
        .symbolRenderingMode(.hierarchical)
        .font(.title)
        .legibleTint()
      VStack(alignment: .leading, spacing: 0) {
        Text("\(weather.temp)°").font(.system(.title, design: .rounded).weight(.semibold))
        // The server describes the sky in English. The website shows the
        // Arabic when it has it, else the English.
        if let description = RoznamaData.shared.weather.text(for: weather.description) {
          Text(description)
            .font(.caption)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
    }
    .accessibilityElement(children: .combine)
    // One row high there is room for today alone.
    ViewThatFits(in: .vertical) {
      if !weather.forecast.isEmpty {
        VStack(spacing: 8) {
          current
          forecast
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
      }
      current.padding(.horizontal, 12)
    }
  }

  private var forecast: some View {
    HStack(spacing: 4) {
      ForEach(Array(weather.forecast.prefix(4).enumerated()), id: \.offset) { index, day in
        let name = index == 0 ? "اليوم" : weekday(day.date)
        VStack(spacing: 2) {
          Text(name)
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
          // One height for every symbol, so the columns line up.
          Image(systemName: WeatherSymbols.forecast(day.code))
            .symbolRenderingMode(.hierarchical)
            .font(.caption)
            .foregroundStyle(.secondary)
            .frame(height: 18)
          Text("\(day.max)° / \(day.min)°")
            .font(.caption2.weight(.medium))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .environment(\.layoutDirection, .leftToRight)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(name): العظمى \(day.max) والصغرى \(day.min)")
      }
    }
  }

  private func weekday(_ iso: String) -> String {
    guard let date = SyriaCalendar.parseISODay(iso) else { return "" }
    return SyriaCalendar.weekdays[SyriaCalendar.gregorian.component(.weekday, from: date) - 1]
  }
}

// MARK: - Prayer

/// The next prayer of the day and how long until it. After the last one the
/// widget says the day's prayers are over, as the website's does.
private struct BoardPrayerView: View {
  let prayer: PrayerTimes
  let now: Date

  var body: some View {
    if let next = PrayerSchedule.moments(prayer.timings.additionalProperties, on: now).first(where: { $0.date > now }) {
      let minutes = Int(next.date.timeIntervalSince(now)) / 60
      let wait = minutes >= 60 ? "بعد \(minutes / 60) س \(minutes % 60) د" : "بعد \(minutes) د"
      ViewThatFits(in: .vertical) {
        VStack(spacing: 2) {
          Text(next.isPrayer ? "الصلاة القادمة" : "القادم").font(.caption).foregroundStyle(.secondary)
          Text(next.name).font(.title3.weight(.semibold))
          Text(next.time).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
          Text(wait).font(.caption).foregroundStyle(.secondary)
          if let hijri = prayer.hijriLabel {
            Text(hijri).font(.caption).foregroundStyle(.secondary).padding(.top, 4)
          }
        }
        .padding(8)
        HStack(spacing: 8) {
          Text(next.name).font(.headline)
          Text(next.time).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
          Spacer(minLength: 0)
          Text(wait).font(.caption).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 12)
      }
      .accessibilityElement(children: .combine)
    } else {
      BoardTileNote(text: "انتهت صلوات اليوم")
    }
  }
}
