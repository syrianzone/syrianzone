import ComposableArchitecture
import SwiftUI

/// One official's CV (the web's /govtcvs/{slug}): who they are, their CV by
/// section, every post since 8 December 2024, the sources, and links into the
/// rest of the app (ministry, official accounts, promises, the tier list).
@Reducer
struct CVDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let slug: String
    /// Shown as the title while the CV loads.
    var name: String
    var detail: CVDetail?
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
    case loaded(CVDetail)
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
        state.name = detail.displayNameAr
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("govtcvs/\(state.slug)", policy: .daily, force: force) { [apiClient, slug = state.slug] in
      try await apiClient.official(slug)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct CVDetailView: View {
  let store: StoreOf<CVDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.retryTapped)
    } content: {
      if let detail = store.detail {
        CVContent(detail: detail)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }
}

private struct CVContent: View {
  let detail: CVDetail

  var body: some View {
    List {
      Section { header }

      if let bio = detail.bioSummaryAr.nonEmpty {
        Section("نبذة") { Text(bio) }
      }

      Section("معلومات شخصية") {
        InfoRow("الميلاد", [detail.birthYear.map { "\($0)" }, detail.birthPlaceAr].compactMap(\.self).joined(separator: " · "))
        InfoRow("اللغات", detail.languages.joined(separator: "، "))
        InfoRow("أول رصد في المنصب", detail.firstSeenInOfficeAt.map(CVDates.day))
        InfoRow("التوثيق", detail.verificationLevelLabel)
      }

      cvSections

      if !detail.tenures.isEmpty {
        Section {
          ForEach(tenures, id: \.id) { tenure in
            TenureRow(tenure: tenure)
          }
        } header: {
          Text("المسيرة الحكومية منذ 8 كانون الأول 2024")
        }
      }

      links

      if !detail.evidenceLinks.isEmpty {
        Section("المصادر") {
          ForEach(detail.evidenceLinks, id: \.id) { evidence in
            EvidenceRow(evidence: evidence)
          }
        }
      }
    }
  }

  private var header: some View {
    HStack(alignment: .top, spacing: 14) {
      RemoteImage(
        url: (detail.resolvedPortraitUrl ?? detail.portraitUrl).flatMap(URL.init(string:)),
        size: 84,
        cornerRadius: 42,
        systemImage: "person.fill"
      )
      VStack(alignment: .leading, spacing: 4) {
        if let honorific = detail.honorificAr.nonEmpty {
          Text(honorific).font(.caption).foregroundStyle(.secondary)
        }
        Text(detail.displayNameAr).font(.title3.bold())
        if detail.fullNameAr != detail.displayNameAr {
          Text(detail.fullNameAr).font(.footnote).foregroundStyle(.secondary)
        }
        if let english = detail.fullNameEn.nonEmpty {
          Text(english).font(.footnote).foregroundStyle(.secondary)
        }
        if let role = (detail.currentTenure?.roleTitleAr ?? detail.primaryRoleTitleAr).nonEmpty {
          Text(role).font(.subheadline.weight(.medium)).padding(.top, 2)
        }
        HStack(spacing: 6) {
          if let status = detail.officeStatusLabel {
            Pill(text: status, color: CVStyle.color(forStatus: detail.officeStatus))
          }
          if let tier = detail.highestTierLabel {
            Pill(text: tier, color: .purple)
          }
        }
        .padding(.top, 2)
      }
    }
    .padding(.vertical, 6)
  }

  @ViewBuilder
  private var cvSections: some View {
    if detail.cvSections.isEmpty {
      Section("السيرة الذاتية") {
        Text(detail.bioSummaryAr.nonEmpty == nil
          ? "تقتصر البيانات الرسمية المتوفرة حتى الآن على المناصب الحكومية المرصودة منذ 8 كانون الأول 2024."
          : "تتوفر نبذة تعريفية عامة، ولم تُنشر بعد بطاقة تفصيلية للمؤهلات العلمية أو الخبرات السابقة في المصادر الرسمية.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }
    } else {
      ForEach(detail.cvSections, id: \.section) { section in
        Section(section.label) {
          ForEach(section.entries, id: \.id) { entry in
            VStack(alignment: .leading, spacing: 3) {
              Text(entry.titleAr).font(.subheadline.weight(.medium))
              if let place = [entry.organizationAr, entry.locationAr].compactMap(\.self).joined(separator: " · ").nonEmptyString {
                Text(place).font(.caption).foregroundStyle(.secondary)
              }
              if let years = CVDates.years(start: entry.startYear, end: entry.endYear, ongoing: entry.isOngoing) {
                Text(years).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
              }
              if let details = entry.detailsAr.nonEmpty {
                Text(details).font(.caption)
              }
            }
            .padding(.vertical, 2)
          }
        }
      }
    }
  }

  /// Posts, current first, then by start date, newest first.
  private var tenures: [CVDetail.TenuresPayloadPayload] {
    detail.tenures.sorted { lhs, rhs in
      if (lhs.status == "current") != (rhs.status == "current") {
        return lhs.status == "current"
      }
      return (lhs.startedAt ?? "") > (rhs.startedAt ?? "")
    }
  }

  /// Links into the rest of the app; site paths open their native screens.
  @ViewBuilder
  private var links: some View {
    let ministries = detail.ministryLinks
    let promises = detail.relatedPromises
    let account = detail.officialEntityLink
    if !ministries.isEmpty || !promises.isEmpty || account?.href != nil || detail.tierlistLink != nil {
      Section("في أقسام المساحة السورية") {
        ForEach(ministries, id: \.slug) { ministry in
          SiteLink(path: ministry.href, title: ministry.nameAr, subtitle: ministry.roleTitle, systemImage: "building.columns")
        }
        if let account, let href = account.href {
          SiteLink(path: href, title: "الحسابات الرسمية", subtitle: account.label, systemImage: "checkmark.seal")
        }
        if detail.tierlistLink != nil {
          SiteLink(path: "/tierlist", title: "قيّم الأداء", subtitle: "تقييم الحكومة", systemImage: "chart.bar.xaxis")
        }
        ForEach(promises, id: \.id) { promise in
          SiteLink(path: promise.url, title: promise.title, subtitle: "عداد الوعود · \(PromiseState.label(promise.state))", systemImage: "checklist")
        }
      }
    }
  }
}

private struct TenureRow: View {
  let tenure: CVDetail.TenuresPayloadPayload

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack(spacing: 6) {
        Text(tenure.roleTitleAr).font(.subheadline.weight(.medium))
        if tenure.isActing {
          Pill(text: "بالتكليف", color: .orange)
        }
      }
      if let institution = tenure.institutionNameAr.nonEmpty {
        Text(institution).font(.caption).foregroundStyle(.secondary)
      }
      HStack(spacing: 6) {
        if let status = tenure.statusLabel {
          Pill(text: status, color: tenure.status == "current" ? .green : .gray)
        }
        Text(CVDates.range(start: tenure.startedAt, end: tenure.endedAt))
          .font(.caption.monospacedDigit())
          .foregroundStyle(.secondary)
      }
      if let phase = tenure.governmentPhaseLabel.nonEmpty {
        Text(phase).font(.caption2).foregroundStyle(.secondary)
      }
    }
    .padding(.vertical, 2)
  }
}

private struct EvidenceRow: View {
  let evidence: CVDetail.EvidenceLinksPayloadPayload

  var body: some View {
    let label = VStack(alignment: .leading, spacing: 2) {
      Text(evidence.sourceTitleAr).font(.subheadline)
      Text([evidence.evidenceTypeLabel, evidence.sourceChannelAr, evidence.publishedDate.map(CVDates.day)].compactMap(\.self).joined(separator: " · "))
        .font(.caption)
        .foregroundStyle(.secondary)
    }
    if let url = evidence.sourceUrl.flatMap(URL.init(string:)) {
      Link(destination: url) { label }.foregroundStyle(.primary)
    } else {
      label
    }
  }
}

/// A site path (`/ministries/foreign-affairs`) opened through the app's link
/// handling, so it lands on the native screen when there is one.
private struct SiteLink: View {
  let path: String
  let title: String
  let subtitle: String?
  let systemImage: String

  var body: some View {
    if let url = Site.url(path) {
      Link(destination: url) {
        Label {
          VStack(alignment: .leading, spacing: 2) {
            Text(title)
            if let subtitle = subtitle.nonEmpty {
              Text(subtitle).font(.caption).foregroundStyle(.secondary)
            }
          }
        } icon: {
          Image(systemName: systemImage)
        }
      }
      .foregroundStyle(.primary)
    }
  }
}

enum CVDates {
  /// `2024-12-21` (or a timestamp) as the day only.
  static func day(_ string: String) -> String {
    String(string.prefix(10))
  }

  static func range(start: String?, end: String?) -> String {
    let from = start.map(day) ?? "؟"
    return end.map { "\(from) – \(day($0))" } ?? "منذ \(from)"
  }

  static func years(start: Int?, end: Int?, ongoing: Bool) -> String? {
    switch (start, end) {
    case (let start?, _) where ongoing: "\(start) – الآن"
    case (let start?, let end?) where start != end: "\(start) – \(end)"
    case (let start?, _): "\(start)"
    case (nil, let end?): "\(end)"
    case (nil, nil): ongoing ? "الآن" : nil
    }
  }
}

extension String {
  fileprivate var nonEmptyString: String? {
    isEmpty ? nil : self
  }
}
