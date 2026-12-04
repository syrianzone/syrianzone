import ComposableArchitecture
import NukeUI
import SwiftUI

/// One government app's guide, as the website's `/govapps/<id>` page shows
/// it: how to get the official build, what it does, how to tell it is the
/// real one, and other apps.
@Reducer
struct GovAppDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.govAppsClient) private var client

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: String
    /// Shown as the title while the full app loads.
    var name: String
    var page: GovAppPage?
    var loading: LoadingState = .idle

    init(id: String, name: String = "") {
      self.id = id
      self.name = name
    }

    var cacheKey: String {
      "govapps/\(id)"
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    /// Nil: the app is withdrawn.
    case loaded(GovAppPage?)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.page == nil, state.loading != .loading else { return .none }
        return load(&state, force: false)

      case .retryTapped:
        return load(&state, force: true)

      case .loaded(let page):
        state.loading = .idle
        state.page = page
        if let page {
          state.name = page.app.name
        }
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool) -> Effect<Action> {
    state.loading = .loading
    return .cached(state.cacheKey, policy: .daily, force: force) { [client, id = state.id] in
      try await client.page(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

// MARK: - View

struct GovAppDetailView: View {
  let store: StoreOf<GovAppDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.page == nil, emptyTitle: "الصفحة غير موجودة") {
      store.send(.retryTapped)
    } content: {
      if let page = store.page {
        GovAppGuide(app: page.app, related: page.related)
          .refreshable { await store.send(.retryTapped).finish() }
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .freshness(store.cacheKey)
    .task { await store.send(.task).finish() }
  }
}

private struct GovAppGuide: View {
  let app: GovAppDetail
  let related: [GovApp]
  @Environment(\.openWebPage) private var openWebPage

  private var ids: GovAppDetail.StoreIdentifiersPayload {
    app.storeIdentifiers
  }

  private var links: [GovAppLink] {
    GovAppPlatform.links(android: app.links.android, apple: app.links.apple, official: app.links.official)
  }

  var body: some View {
    List {
      header
      downloads
      if let notice = app.notice, GovAppRules.noticeIsActive(expiresAt: notice.expiresAt, today: SyriaCalendar.isoDay(.now)) {
        Section {
          VStack(alignment: .leading, spacing: 8) {
            if let title = Optional(notice.title).nonEmpty {
              Label(title, systemImage: notice.systemImage)
                .font(.headline)
                .foregroundStyle(notice.color)
            }
            if let text = Optional(notice.body).nonEmpty {
              Text(text)
            }
          }
          .padding(.vertical, 4)
        }
      }
      guide
      screenshots
      faqs
      publisher
      verification
      if !related.isEmpty {
        Section("تطبيقات حكومية أخرى") {
          ForEach(related, id: \.id) { other in
            NavigationLink(state: Route.State.govApp(GovAppDetailFeature.State(id: other.id, name: other.name))) {
              ItemRow(title: other.name, detail: other.description, imageURL: GovAppRules.iconURL(other.icon), systemImage: "app.fill")
            }
          }
        }
      }
    }
  }

  private var header: some View {
    Section {
      HStack(alignment: .top, spacing: 16) {
        RemoteImage(url: GovAppRules.iconURL(app.icon), size: 72, cornerRadius: 16, systemImage: "app.fill")
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 4) {
          Text(app.name).font(.title3.bold())
          if app.nameEn != app.name, let nameEn = Optional(app.nameEn).nonEmpty {
            Text(nameEn)
              .font(.subheadline)
              .foregroundStyle(.secondary)
              .environment(\.layoutDirection, .leftToRight)
          }
        }
      }
      .padding(.vertical, 4)
      .accessibilityElement(children: .combine)
      if let description = app.description.nonEmpty {
        Text(description).foregroundStyle(.secondary)
      }
    }
  }

  /// The official links, each named by where it really leads, and a way to
  /// say one is broken (the website's suggestion form).
  private var downloads: some View {
    Section {
      ForEach(links, id: \.platform) { link in
        Link(destination: link.url) {
          switch link.platform {
          case .android:
            Label(
              GovAppRules.androidButton(source: ids.androidSource, isDirectApk: ids.isDirectApk),
              systemImage: ids.androidSource == "telegram" ? "paperplane" : link.platform.systemImage
            )
          case .apple:
            Label(
              GovAppRules.appleButton(source: ids.appleSource),
              systemImage: ids.appleSource == "telegram" ? "paperplane" : link.platform.systemImage
            )
          case .official:
            Label("افتح الموقع الرسمي", systemImage: link.platform.systemImage)
          }
        }
      }
      if let url = Site.url("/govapps/\(app.id)?suggest=1") {
        // Safari's view: the form needs the website's Google sign-in, which
        // Google refuses inside the app's own web view.
        Button("أبلغ عن رابط معطّل أو تحديث", systemImage: "exclamationmark.bubble") { openWebPage(url, style: .safariController) }
          .foregroundStyle(.secondary)
      }
    } header: {
      Text("التحميل")
    }
  }

  @ViewBuilder
  private var guide: some View {
    let paragraphs = GovAppRules.overview(app.overviewAr, description: app.description)
    if !paragraphs.isEmpty {
      Section("نظرة عامة على \(app.name)") {
        VStack(alignment: .leading, spacing: 12) {
          ForEach(Array(paragraphs.enumerated()), id: \.offset) { _, paragraph in
            Text(paragraph)
          }
        }
        .padding(.vertical, 4)
      }
    }
    if !app.features.isEmpty {
      Section("خدمات \(app.name) وميزاته") {
        ForEach(Array(app.features.enumerated()), id: \.offset) { _, feature in
          Label(feature, systemImage: "checkmark.circle")
        }
      }
    }
    if !app.requirements.isEmpty {
      Section("متطلبات التشغيل والتحميل الآمن") {
        ForEach(Array(app.requirements.enumerated()), id: \.offset) { index, requirement in
          Label {
            Text(requirement)
          } icon: {
            Image(systemName: index < 50 ? "\(index + 1).circle.fill" : "circle.fill")
          }
        }
      }
    }
  }

  @ViewBuilder
  private var screenshots: some View {
    if !app.images.isEmpty {
      Section("لقطات من داخل \(app.name)") {
        ScrollView(.horizontal, showsIndicators: false) {
          HStack(spacing: 12) {
            ForEach(Array(app.images.enumerated()), id: \.offset) { index, image in
              LazyImage(url: URL(string: image)) { state in
                if let image = state.image {
                  image.resizable().scaledToFill()
                } else {
                  Color(.tertiarySystemFill)
                }
              }
              .frame(width: 148, height: 320)
              .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
              .accessibilityLabel("لقطة شاشة \(index + 1) من \(app.name)")
            }
          }
          .padding(.vertical, 4)
        }
      }
    }
  }

  @ViewBuilder
  private var faqs: some View {
    if !app.faqs.isEmpty {
      Section("الأسئلة الشائعة حول \(app.name)") {
        ForEach(Array(app.faqs.enumerated()), id: \.offset) { index, faq in
          FAQRow(question: faq.q, answer: faq.a, expanded: index == 0)
        }
      }
    }
  }

  @ViewBuilder
  private var publisher: some View {
    if let publisher = app.publisher, let name = publisher.nameAr.nonEmpty ?? publisher.name.nonEmpty {
      Section("الجهة المُصدِرة") {
        NavigationLink(state: Route.State.syOfficial(SyOfficialFeature.State(query: name))) {
          HStack(spacing: 12) {
            RemoteImage(url: publisher.image.flatMap(URL.init(string:)), size: 44, cornerRadius: 8, systemImage: "building.columns")
              .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
              Text(name).font(.body.weight(.medium)).lineLimit(2)
              Text("تصفّح الحسابات الرسمية في SyOfficial").font(.caption).foregroundStyle(.tint)
            }
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }

  private var verification: some View {
    let hasIdentifiers = [ids.androidPackage, ids.androidSource, ids.appleId, ids.appleSource, ids.officialHost]
      .contains { $0.nonEmpty != nil } || ids.isDirectApk
    return Section {
      InfoRow("الأنظمة المدعومة", GovAppRules.supportedSystems(links.map(\.platform)))
      InfoRow("مصدر تحميل أندرويد", GovAppRules.androidSource(ids.androidSource))
      identifier("معرّف حزمة أندرويد (Package ID)", ids.androidPackage)
      identifier("معرّف App Store", ids.appleId)
      identifier("النطاق الرسمي", ids.officialHost)
      InfoRow(
        "تاريخ التحقق",
        GovAppRules.verifiedLabel(verifiedAt: app.verifiedAt, updatedAt: app.updatedAt, hasIdentifiers: hasIdentifiers)
      )
    } header: {
      Text("التحقق من التطبيق الرسمي")
    } footer: {
      Text("تأكّد من مطابقة هذه المعرّفات قبل التثبيت لتجنّب النسخ المقلّدة أو غير الرسمية.")
    }
  }

  /// A store identifier, in code type and left to right, so it reads and
  /// copies exactly as the store shows it.
  @ViewBuilder
  private func identifier(_ title: String, _ value: String?) -> some View {
    if let value = value.nonEmpty {
      LabeledContent(title) {
        Text(value)
          .font(.footnote.monospaced())
          .textSelection(.enabled)
          .environment(\.layoutDirection, .leftToRight)
      }
    }
  }
}

/// A question that opens in place; the website opens the first one.
private struct FAQRow: View {
  let question: String
  let answer: String
  @State private var expanded: Bool

  init(question: String, answer: String, expanded: Bool) {
    self.question = question
    self.answer = answer
    _expanded = State(initialValue: expanded)
  }

  var body: some View {
    DisclosureGroup(isExpanded: $expanded) {
      Text(answer).foregroundStyle(.secondary)
    } label: {
      Text(question).font(.body.weight(.medium))
    }
  }
}

private typealias GovAppNotice = GovAppDetail.NoticePayload

extension GovAppNotice {
  fileprivate var color: Color {
    switch tone {
    case .destructive: .red
    case .warning: .orange
    case .info: .blue
    }
  }

  fileprivate var systemImage: String {
    switch tone {
    case .destructive: "exclamationmark.shield.fill"
    case .warning: "exclamationmark.triangle.fill"
    case .info: "info.circle.fill"
    }
  }
}
