import ComposableArchitecture
import SwiftUI

struct HomeView: View {
  @Bindable var store: StoreOf<HomeFeature>
  @Environment(\.scenePhase) private var scenePhase
  @State private var linkPendingDelete: CustomLink?

  var body: some View {
    NavigationStack(path: $store.scope(state: \.path, action: \.path)) {
      List {
        if let announcement = store.shownAnnouncement {
          Section {
            AnnouncementNotice(announcement: announcement)
              .listRowInsets(EdgeInsets())
              .listRowBackground(Color.clear)
          }
        }
        Section {
          HomeStrip(store: store)
            .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
            .listRowBackground(Color.clear)
        }
        favoritesSection
        ForEach(store.groups) { group in
          Section(group.title) {
            SectionTileGrid(sections: group.sections, lastVisited: store.recents.first)
          }
        }
        if store.showsEvents, let event = store.event {
          UpcomingEventSection(event: event)
        }
        customLinksSection
        if !store.savedItems.isEmpty {
          Section("المحفوظات") {
            ForEach(store.savedItems) { item in
              SavedItemRow(item: item)
            }
            .onDelete { store.send(.removeSavedItems($0)) }
          }
        }
      }
      .readableWidth()
      .task { await store.send(.task).finish() }
      .refreshable { await store.send(.refresh).finish() }
      .onChange(of: scenePhase) { _, phase in
        if phase == .active {
          store.send(.becameActive)
        }
      }
      .navigationTitle("المساحة السورية")
      .toolbar {
        ToolbarItem(placement: .primaryAction) {
          Button("إعدادات الرئيسية", systemImage: "slider.horizontal.3") {
            store.showsHomeSettings = true
          }
        }
        ToolbarItem(placement: .primaryAction) {
          Button("الإعدادات", systemImage: "gearshape") {
            store.send(.settingsTapped)
          }
          .keyboardShortcut(",", modifiers: .command)
        }
      }
      .sheet(isPresented: $store.showsHomeSettings) {
        HomeSettingsView(store: store)
      }
      .sheet(item: $store.scope(state: \.destination?.editFavorites, action: \.destination.editFavorites)) { store in
        EditFavoritesView(store: store)
      }
      .sheet(item: $store.scope(state: \.destination?.settings, action: \.destination.settings)) { store in
        SettingsView(store: store)
      }
      .sheet(item: $store.scope(state: \.destination?.linkForm, action: \.destination.linkForm)) { store in
        CustomLinkFormView(store: store)
      }
      .confirmationDialog(
        "حذف هذا الرابط؟",
        isPresented: Binding(get: { linkPendingDelete != nil }, set: {
          if !$0 {
            linkPendingDelete = nil
          }
        }),
        titleVisibility: .visible,
        presenting: linkPendingDelete
      ) { link in
        Button("حذف", role: .destructive) { store.send(.deleteLink(link.id)) }
        Button("إلغاء", role: .cancel) {}
      }
    } destination: { store in
      RouteView(store: store)
    }
  }

  private var favoritesSection: some View {
    Section {
      if store.favorites.isEmpty {
        Text("ثبّت الأقسام التي تستخدمها كثيراً بزر النجمة ☆ لتظهر هنا.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      } else {
        SectionTileGrid(sections: store.favorites, lastVisited: nil)
      }
    } header: {
      HStack {
        Text("المفضلة")
        Spacer()
        Button { store.send(.editFavoritesTapped) } label: { HeaderButtonLabel(title: "تعديل") }
      }
      .textCase(nil)
    }
  }

  private var customLinksSection: some View {
    Section {
      if store.customLinks.isEmpty {
        Button("إضافة رابط", systemImage: "plus") { store.send(.addLinkTapped) }
      } else {
        TileGrid {
          ForEach(store.customLinks) { link in
            CustomLinkTile(link: link, editing: store.editsLinks) {
              store.send(.editLinkTapped(link))
            }
            .contextMenu {
              Button("تعديل", systemImage: "pencil") { store.send(.editLinkTapped(link)) }
              Button("حذف", systemImage: "trash", role: .destructive) { linkPendingDelete = link }
            }
          }
        }
      }
    } header: {
      HStack(spacing: 16) {
        Text("روابط مخصصة")
        Spacer()
        if !store.customLinks.isEmpty {
          Button { store.editsLinks = !store.editsLinks } label: { HeaderButtonLabel(title: store.editsLinks ? "تم" : "تعديل") }
          Button { store.send(.addLinkTapped) } label: { HeaderButtonLabel(title: "إضافة", systemImage: "plus") }
        }
      }
      .textCase(nil)
    }
  }
}

// MARK: - Strip

/// The website's top strip: the search entry, then today's Hijri date, the
/// weather and the next prayer. The date opens the Roznama and the prayer
/// opens the prayer times. When the line is too wide, it drops the date.
private struct HomeStrip: View {
  let store: StoreOf<HomeFeature>
  @Environment(\.openURL) private var openURL

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Button { store.send(.searchTapped) } label: {
        Label("ابحث في المساحة السورية…", systemImage: "magnifyingglass")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
          .padding(.horizontal, 12)
          .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
          .contentShape(.rect)
      }
      .buttonStyle(.plain)
      TimelineView(.everyMinute) { context in
        ViewThatFits(in: .horizontal) {
          status(at: context.date, showsDate: true)
          status(at: context.date, showsDate: false)
        }
      }
      .padding(.horizontal, 12)
    }
  }

  private func status(at now: Date, showsDate: Bool) -> some View {
    let weather = store.showsWeather ? store.weather : nil
    let prayer = store.showsPrayerTimes ? PrayerSchedule.next(in: store.prayerMoments, after: now) : nil
    let date = showsDate || (weather == nil && prayer == nil)
    return HStack(spacing: 8) {
      if date {
        Button(SyriaCalendar.hijriLabel(now)) { open("/roznama") }
          .fontWeight(.medium)
          .foregroundStyle(.primary)
          .frame(minHeight: 44)
      }
      if let weather {
        if date {
          dot
        }
        Label {
          Text("\(weather.temp)°").fontWeight(.semibold).monospacedDigit().foregroundStyle(.primary)
        } icon: {
          // A multicolour cloud is white, and the light background hides it.
          Image(systemName: WeatherSymbols.current(weather.icon))
        }
        .labelStyle(.titleAndIcon)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("الطقس \(weather.temp) درجة")
      }
      if let prayer {
        if date || weather != nil {
          dot
        }
        Button { open("/muslim/prayer/\(store.governorate.rawValue)") } label: {
          HStack(spacing: 4) {
            Text(prayer.name).fontWeight(.semibold).foregroundStyle(.primary)
            Text(prayer.time).monospacedDigit().environment(\.layoutDirection, .leftToRight)
          }
          .frame(minHeight: 44)
          .contentShape(.rect)
        }
        .accessibilityLabel("الصلاة القادمة \(prayer.name) \(prayer.time)")
      }
    }
    .font(.footnote)
    .foregroundStyle(.secondary)
    // The date alone wraps at the large text sizes instead of being cut.
    .lineLimit(weather == nil && prayer == nil ? nil : 1)
    .buttonStyle(.borderless)
  }

  private var dot: some View {
    Text("·").foregroundStyle(.tertiary).accessibilityHidden(true)
  }

  private func open(_ path: String) {
    if let url = Site.url(path) {
      openURL(url)
    }
  }
}

// MARK: - Tiles

/// A section header's button, with a tap target of 44 points.
private struct HeaderButtonLabel: View {
  let title: String
  var systemImage: String?

  var body: some View {
    Group {
      if let systemImage {
        Label(title, systemImage: systemImage).labelStyle(.titleAndIcon)
      } else {
        Text(title)
      }
    }
    .frame(minWidth: 44, minHeight: 44)
    .contentShape(.rect)
  }
}

/// Four tiles across a phone, as on the website, and more on a wide window.
/// The tiles grow with the text size, so the names are not cut.
private struct TileGrid<Content: View>: View {
  @ViewBuilder let content: () -> Content
  @ScaledMetric(relativeTo: .caption) private var width: CGFloat = 72

  var body: some View {
    LazyVGrid(columns: [GridItem(.adaptive(minimum: width, maximum: max(120, width)), spacing: 12)], spacing: 16) {
      content()
    }
    .padding(.vertical, 8)
  }
}

/// Sections as the website's home grid. A tap opens the section, and a long
/// press pins or unpins it.
private struct SectionTileGrid: View {
  let sections: [AppSection]
  /// The section opened last, which the website marks on its tile.
  let lastVisited: String?
  @Environment(\.openSection) private var openSection

  var body: some View {
    TileGrid {
      ForEach(sections) { section in
        Button {
          openSection(section.id)
        } label: {
          SectionTile(section: section)
            .overlay(alignment: .topTrailing) {
              if section.id == lastVisited {
                Image(systemName: "clock.arrow.circlepath")
                  .font(.caption2.weight(.semibold))
                  .foregroundStyle(.tint)
                  .padding(4)
                  .background(Color(.secondarySystemGroupedBackground), in: Circle())
                  .overlay(Circle().strokeBorder(Color(.separator)))
                  .accessibilityLabel("آخر صفحة زرتها")
              }
            }
        }
        .buttonStyle(.plain)
        .hoverEffect(.highlight)
        .contextMenu { FavoriteSectionButton(sectionID: section.id) }
      }
    }
  }
}

/// One of the person's links: its emoji or the site's icon, and its name.
/// A link that is not a web address shows dimmed and opens nothing, as on
/// the website.
private struct CustomLinkTile: View {
  let link: CustomLink
  let editing: Bool
  let edit: () -> Void

  var body: some View {
    if editing {
      Button(action: edit) {
        tile.overlay(alignment: .topTrailing) {
          Image(systemName: "pencil.circle.fill")
            .font(.title3)
            .symbolRenderingMode(.palette)
            .foregroundStyle(.white, .tint)
        }
      }
      .buttonStyle(.plain)
      .accessibilityLabel("تعديل الرابط \(link.displayName)")
    } else if let url = link.safeURL {
      Link(destination: url) { tile }
        .buttonStyle(.plain)
        .hoverEffect(.highlight)
    } else {
      tile.opacity(0.6)
    }
  }

  private var tile: some View {
    VStack(spacing: 8) {
      Group {
        if let emoji = link.emoji {
          Text(emoji).font(.title)
        } else {
          RemoteImage(url: link.faviconURL, size: 32, cornerRadius: 8, systemImage: "globe")
        }
      }
      .frame(width: 52, height: 52)
      .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      .accessibilityHidden(true)
      Text(link.displayName)
        .font(.caption.weight(.medium))
        .multilineTextAlignment(.center)
        .lineLimit(2, reservesSpace: true)
        .foregroundStyle(.primary)
    }
    .frame(maxWidth: .infinity)
    .contentShape(.rect)
  }
}

// MARK: - Rows

/// The website's upcoming event ticker: the next event in the chosen
/// governorate, with its page and the platform's list of events.
private struct UpcomingEventSection: View {
  let event: TodayEvent

  var body: some View {
    Section("فعالية قادمة") {
      Link(destination: UpcomingEvent.url(event.url)) {
        VStack(alignment: .leading, spacing: 4) {
          let province = SyrianGovernorate.nameAr(forEventProvince: event.province) ?? event.provinceName
          if !province.isEmpty {
            Label(province, systemImage: "calendar")
              .font(.subheadline.weight(.semibold))
              .foregroundStyle(.tint)
          }
          Text(event.name).font(.body.weight(.medium)).foregroundStyle(.primary).lineLimit(2)
          Text(when).font(.caption).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
      }
      .accessibilityHint("التفاصيل")
      Link("كل الفعاليات", destination: UpcomingEvent.platform)
    }
  }

  private var when: String {
    let date = SyriaCalendar.parseISODay(event.eventDate).map { SyriaCalendar.label($0) } ?? event.eventDate
    guard let time = event.eventTime.nonEmpty else { return date }
    return "\(date) · \(time)"
  }
}

private struct SavedItemRow: View {
  let item: SavedItem

  var body: some View {
    if let route = item.route {
      NavigationLink(state: route) { label }
    } else if case .phone(let entry) = item.kind, let url = entry.callURL {
      Link(destination: url) { label }
        .foregroundStyle(.primary)
        .accessibilityHint(entry.isWhatsapp ? "مراسلة عبر واتساب" : "اتصال")
    }
  }

  private var label: some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        Text(item.title)
        if case .phone(let entry) = item.kind {
          Text(entry.number)
            .font(.caption.monospacedDigit())
            .foregroundStyle(.secondary)
            .environment(\.layoutDirection, .leftToRight)
        } else if let subtitle = item.subtitle {
          Text(subtitle).font(.caption).foregroundStyle(.secondary)
        }
      }
    } icon: {
      Image(systemName: item.systemImage).foregroundStyle(.tint)
    }
  }
}
