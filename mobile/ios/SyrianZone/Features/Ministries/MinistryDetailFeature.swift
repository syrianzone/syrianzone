import ComposableArchitecture
import SwiftUI

/// One ministry or sovereign body: who holds it, who held it, where it came from and its official channels.
@Reducer
struct MinistryDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    /// Shown as the title while the full record loads.
    var name: String
    var detail: MinistryDetail?
    var loading: LoadingState = .idle

    init(slug: String, name: String = "") {
      self.slug = slug
      self.name = name
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(MinistryDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.detail == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let detail):
        state.loading = .idle
        state.detail = detail
        state.name = detail.ministry.nameAr
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("ministries/\(state.slug)", policy: .daily, force: force) { [apiClient, slug = state.slug] in
      try await apiClient.ministry(slug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct MinistryDetailView: View {
  let store: StoreOf<MinistryDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.retryTapped)
    } content: {
      if let detail = store.detail {
        MinistryDetailContent(detail: detail)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

private struct MinistryDetailContent: View {
  let detail: MinistryDetail

  private var ministry: MinistryDetail.MinistryPayload {
    detail.ministry
  }

  private var isSovereign: Bool {
    ministry.kind == "sovereign"
  }

  var body: some View {
    List {
      header
      currentHolder
      holders
      deputies
      lineage
      officialAccounts
      govApps
      promises
      sources
    }
  }

  // MARK: Sections

  private var header: some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        HStack {
          Pill(text: isSovereign ? "هيئة سيادية" : "وزارة", color: .accentColor)
          Pill(text: MinistryStatus.label(ministry.status), color: MinistryStatus.color(ministry.status))
        }
        Text(ministry.nameAr).font(.title3.bold())
        Text(ministry.nameEn)
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .environment(\.layoutDirection, .leftToRight)
        if let summary = (ministry.lineageSummaryAr.nonEmpty ?? ministry.entityDescriptionAr.nonEmpty) {
          Text(summary).foregroundStyle(.secondary)
        }
      }
      .padding(.vertical, 4)
    }
  }

  @ViewBuilder
  private var currentHolder: some View {
    if let holder = ministry.currentHolder {
      Section(isSovereign ? "المسؤول الحالي" : "الوزير الحالي") {
        HStack(spacing: 12) {
          RemoteImage(
            url: MinistryImage.url(portrait: holder.portraitUrl),
            size: 64,
            cornerRadius: 32,
            systemImage: "person.fill"
          )
          VStack(alignment: .leading, spacing: 2) {
            Text(holder.name).font(.headline)
            Text(holder.title).font(.subheadline).foregroundStyle(.secondary)
            if let start = holder.startDate.nonEmpty {
              Text("منذ \(start)").font(.caption).foregroundStyle(.secondary)
            }
          }
        }
        .accessibilityElement(children: .combine)
        if let bio = holder.bioSummaryAr.nonEmpty {
          Text(bio).font(.callout)
        }
        if let url = MinistryLinks.site(holder.govtcvsUrl) {
          Link(destination: url) {
            Label("السيرة الذاتية الكاملة", systemImage: "person.text.rectangle")
          }
        }
      }
    }
  }

  @ViewBuilder
  private var holders: some View {
    if !ministry.holders.isEmpty {
      Section("تعاقب الشاغلين") {
        ForEach(Array(ministry.holders.enumerated()), id: \.offset) { _, holder in
          HolderRow(
            name: holder.name,
            title: holder.title,
            era: eraLabel(holder.era),
            dates: MinistryDates.range(holder.startDate, holder.endDate, isCurrent: holder.isCurrent),
            isCurrent: holder.isCurrent
          )
        }
      }
    }
  }

  @ViewBuilder
  private var deputies: some View {
    if !ministry.deputies.isEmpty {
      Section("المعاونون") {
        ForEach(Array(ministry.deputies.enumerated()), id: \.offset) { _, deputy in
          HolderRow(
            name: deputy.name,
            title: deputy.title,
            era: eraLabel(deputy.era),
            dates: MinistryDates.range(deputy.startDate, deputy.endDate, isCurrent: deputy.isCurrent),
            isCurrent: deputy.isCurrent
          )
        }
      }
    }
  }

  @ViewBuilder
  private var lineage: some View {
    if !ministry.predecessors.isEmpty || !ministry.successors.isEmpty || !ministry.lineageEvents.isEmpty {
      Section("المسار المؤسسي") {
        ForEach(ministry.predecessors, id: \.slug) { ref in
          MinistryLink(slug: ref.slug, name: ref.nameAr, status: ref.status, caption: "سبقتها")
        }
        ForEach(ministry.successors, id: \.slug) { ref in
          MinistryLink(slug: ref.slug, name: ref.nameAr, status: ref.status, caption: "خلفتها")
        }
        ForEach(Array(ministry.lineageEvents.enumerated()), id: \.offset) { _, event in
          VStack(alignment: .leading, spacing: 4) {
            Text(event.date).font(.caption).foregroundStyle(.secondary)
            Text(event.labelAr)
            if let decree = event.decree.nonEmpty {
              Text(decree).font(.caption).foregroundStyle(.secondary)
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }

  @ViewBuilder
  private var officialAccounts: some View {
    let accounts = [detail.officialAccounts.primary].compactMap(\.self).map(Account.init)
      + detail.officialAccounts.affiliated.map(Account.init)
    let links = accounts.flatMap(\.links)
    if !links.isEmpty {
      Section("الحسابات الرسمية") {
        ForEach(links, id: \.url) { link in
          Link(destination: link.url) {
            Label(link.title, systemImage: link.systemImage)
          }
        }
      }
    }
  }

  @ViewBuilder
  private var govApps: some View {
    if !detail.govApps.isEmpty {
      Section("التطبيقات الحكومية") {
        ForEach(detail.govApps, id: \.id) { app in
          let row = ItemRow(
            title: app.nameAr,
            detail: app.descriptionAr,
            imageURL: MinistryImage.url(portrait: app.icon),
            systemImage: "app"
          )
          if let url = MinistryLinks.site(app.url) {
            Link(destination: url) { row.foregroundStyle(.primary) }
          } else {
            row
          }
        }
      }
    }
  }

  @ViewBuilder
  private var promises: some View {
    if !detail.promises.isEmpty {
      Section("وعود مرتبطة") {
        ForEach(detail.promises, id: \.id) { promise in
          NavigationLink(
            state: Route.State.promise(PromiseDetailFeature.State(number: promise.number, title: promise.title))
          ) {
            VStack(alignment: .leading, spacing: 4) {
              Text(promise.title)
              HStack {
                Pill(
                  text: PromiseState.label(promise.displayState),
                  color: PromiseState.color(promise.displayState)
                )
                Text(promise.speakerName).font(.caption).foregroundStyle(.secondary)
              }
            }
          }
        }
      }
    }
  }

  @ViewBuilder
  private var sources: some View {
    if !detail.sources.isEmpty {
      Section("المصادر") {
        ForEach(detail.sources, id: \.url) { source in
          if let url = URL(string: source.url) {
            Link(destination: url) {
              Label(source.labelAr, systemImage: "link")
            }
          }
        }
      }
    }
  }

  private func eraLabel(_ id: String) -> String? {
    detail.eras.first { $0.id == id }?.shortLabelAr
  }
}

// MARK: - Rows

private struct HolderRow: View {
  let name: String
  let title: String
  let era: String?
  let dates: String?
  let isCurrent: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(name).font(.body.weight(.medium))
        if isCurrent {
          Pill(text: "حالي", color: .green)
        }
      }
      Text(title).font(.subheadline).foregroundStyle(.secondary)
      let caption = [dates, era].compactMap(\.self).joined(separator: " · ")
      if !caption.isEmpty {
        Text(caption).font(.caption).foregroundStyle(.secondary)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

private struct MinistryLink: View {
  let slug: String
  let name: String
  let status: String
  let caption: String

  var body: some View {
    NavigationLink(state: Route.State.ministry(MinistryDetailFeature.State(slug: slug, name: name))) {
      VStack(alignment: .leading, spacing: 4) {
        Text(caption).font(.caption).foregroundStyle(.secondary)
        HStack {
          Text(name)
          if status != "current" {
            Pill(text: MinistryStatus.label(status), color: MinistryStatus.color(status))
          }
        }
      }
    }
  }
}

// MARK: - Helpers

/// The links of one official account (the ministry's own or an affiliated body), flattened for a list.
private struct Account {
  struct Link {
    let title: String
    let systemImage: String
    let url: URL
  }

  let links: [Link]

  init(_ primary: MinistryDetail.OfficialAccountsPayload.PrimaryPayload) {
    self.init(name: primary.nameAr, socials: primary.socials.additionalProperties)
  }

  init(_ affiliated: MinistryDetail.OfficialAccountsPayload.AffiliatedPayloadPayload) {
    self.init(name: affiliated.nameAr, socials: affiliated.socials.additionalProperties, prefixName: true)
  }

  private init(name: String, socials: [String: String], prefixName: Bool = false) {
    links = socials
      .sorted { Self.order($0.key) < Self.order($1.key) }
      .compactMap { key, value in
        guard let url = URL(string: value) else { return nil }
        let platform = Self.label(key)
        return Link(
          title: prefixName ? "\(name) · \(platform)" : platform,
          systemImage: key == "website" ? "globe" : "link",
          url: url
        )
      }
  }

  private static let platforms = ["website", "facebook", "telegram", "twitter", "instagram", "youtube", "linkedin", "tiktok", "whatsapp"]

  private static func order(_ key: String) -> Int {
    platforms.firstIndex(of: key) ?? platforms.count
  }

  private static func label(_ key: String) -> String {
    switch key {
    case "website": "الموقع الرسمي"
    case "facebook": "فيسبوك"
    case "telegram": "تيليغرام"
    case "twitter": "إكس (تويتر)"
    case "instagram": "إنستغرام"
    case "youtube": "يوتيوب"
    case "linkedin": "لينكد إن"
    case "tiktok": "تيك توك"
    case "whatsapp": "واتساب"
    default: key
    }
  }
}

private enum MinistryLinks {
  /// Resolves a site-relative path such as `/govtcvs/…` against the website.
  static func site(_ path: String?) -> URL? {
    guard let path = path.nonEmpty else { return nil }
    if path.hasPrefix("http") {
      return URL(string: path)
    }
    return URL(string: "https://syrian.zone" + path)
  }
}

private enum MinistryDates {
  static func range(_ start: String?, _ end: String?, isCurrent: Bool) -> String? {
    switch (start.nonEmpty, end.nonEmpty) {
    case (let start?, let end?): "\(start) – \(end)"
    case (let start?, nil): isCurrent ? "منذ \(start)" : start
    case (nil, let end?): "حتى \(end)"
    case (nil, nil): nil
    }
  }
}
