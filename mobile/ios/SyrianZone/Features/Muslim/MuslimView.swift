import ComposableArchitecture
import SwiftUI

/// الركن الإسلامي: the hub (the web's /muslim): the next prayer with a live
/// countdown and the Hijri date, then the tools. It runs on `PrayerFeature`,
/// the prayer page's own reducer. Every entry opens its website link, so a
/// tool without a native screen yet opens its web page.
struct MuslimView: View {
  let store: StoreOf<PrayerFeature>
  @Environment(\.openURL) private var openURL

  /// The web hub's tools (`Domain/muslim/tools.ts`), under their navigation ids.
  private static let tools = [
    AppSection(id: "muslim_prayer", title: "مواقيت الصلاة", subtitle: nil, groupID: "", webURL: Site.url("/muslim/prayer"), iconKey: "muslim"),
    AppSection(id: "muslim_ramadan", title: "إمساكية رمضان", subtitle: nil, groupID: "", webURL: Site.url("/muslim/ramadan"), iconKey: "muslim"),
    AppSection(id: "muslim_quran", title: "قارئ القرآن", subtitle: nil, groupID: "", webURL: Site.url("/muslim/quran"), iconKey: "quran"),
    AppSection(id: "muslim_radio", title: "إذاعة القرآن", subtitle: nil, groupID: "", webURL: Site.url("/muslim/radio"), iconKey: "quran_radio")
  ]

  private let columns = [GridItem(.adaptive(minimum: 84, maximum: 120), spacing: 12)]

  var body: some View {
    List {
      Section {
        Button { open(Site.url("/muslim/prayer")) } label: {
          NextPrayerLabel(store: store)
        }
        .foregroundStyle(.primary)
        if store.loading == .failed {
          Button("تعذّر تحميل المواقيت. إعادة المحاولة") { store.send(.retryTapped) }
        }
        Button { open(Site.url("/muslim/ramadan")) } label: {
          RamadanLabel(store: store)
        }
        .foregroundStyle(.primary)
      }
      Section {
        LazyVGrid(columns: columns, spacing: 16) {
          ForEach(Self.tools) { tool in
            Button { open(tool.webURL) } label: {
              SectionTile(section: tool)
            }
            .buttonStyle(.plain)
            .hoverEffect(.highlight)
          }
        }
        .padding(.vertical, 8)
      } footer: {
        Text("أدواتك اليومية من مواقيت الصلاة والقرآن الكريم والإذاعات وإمساكية رمضان في مكان واحد.")
      }
    }
    .refreshable { await store.send(.retryTapped).finish() }
    .navigationTitle("الركن الإسلامي")
    .freshness(store.loaded?.cacheKey)
    .task { await store.send(.task).finish() }
  }

  private func open(_ url: URL?) {
    if let url {
      openURL(url)
    }
  }
}

/// The hub's prayer line: the next of the five prayers (sunrise isn't one),
/// the Hijri date and the time left.
private struct NextPrayerLabel: View {
  let store: StoreOf<PrayerFeature>
  @Environment(\.dynamicTypeSize) private var dynamicTypeSize

  var body: some View {
    let next = store.nextPrayer
    // At accessibility text sizes the time left goes under the name.
    let stacked = dynamicTypeSize.isAccessibilitySize
    HStack(spacing: 12) {
      Image(systemName: "moon.stars.fill")
        .font(.title2)
        .legibleTint()
        .frame(width: 32)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(next.map { "صلاة \($0.name)" } ?? "مواقيت الصلاة")
          .font(.headline)
        if let hijri = store.prayer?.hijriLabel ?? store.now.map(SyriaCalendar.hijriLabel) {
          // Two lines when the countdown leaves no room for one, never cut short.
          Text(hijri).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
        if stacked {
          countdown(to: next)
        }
      }
      // All the width the countdown leaves: a spacer beside it took half.
      .frame(maxWidth: .infinity, alignment: .leading)
      if !stacked {
        countdown(to: next)
      }
      Image(systemName: "chevron.forward")
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.tertiary)
        .accessibilityHidden(true)
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder
  private func countdown(to next: PrayerMoment?) -> some View {
    if let next, let now = store.now {
      Text(PrayerSchedule.countdown(from: now, to: next.date))
        .font(.system(.title2, design: .rounded).weight(.bold))
        .monospacedDigit()
        .foregroundStyle(.tint)
        .fixedSize()
    } else if store.loading == .loading {
      ProgressView()
    }
  }
}

/// The hub's Ramadan line, named after the table the day calls for. In
/// Ramadan it carries today's fast for the governorate.
private struct RamadanLabel: View {
  let store: StoreOf<PrayerFeature>

  var body: some View {
    let today = store.now.map(SyriaCalendar.isoDay) ?? ""
    let table = Imsakiya.current(on: today)
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(table?.title ?? "إمساكية رمضان")
          .font(.headline)
        Group {
          if let row = table?.row(on: today, in: store.governorate.rawValue) {
            Text(verbatim: "\(row.hijriDay) رمضان في \(store.governorate.nameAr) · الإمساك \(row.imsak) · الفجر \(row.fajr) · الإفطار \(row.maghrib)")
          } else {
            Text("مواعيد الإمساك والفجر والإفطار لجميع المحافظات السورية")
          }
        }
        .font(.subheadline)
        .foregroundStyle(.secondary)
      }
      Spacer()
      Image(systemName: "chevron.forward")
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.tertiary)
        .accessibilityHidden(true)
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}
