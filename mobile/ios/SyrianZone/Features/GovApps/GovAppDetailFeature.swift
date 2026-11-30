import ComposableArchitecture
import SwiftUI

/// One government app: what it does, how to get the official build, and FAQs.
@Reducer
struct GovAppDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: String
    /// Shown as the title while the full app loads.
    var name: String
    var app: GovAppDetail?
    var loading: LoadingState = .idle

    init(id: String, name: String = "") {
      self.id = id
      self.name = name
    }
  }

  // MARK: - Action

  enum Action {
    case task
    case retryTapped
    case loaded(GovAppDetail)
    case failed
  }

  // MARK: - Logic

  var body: some ReducerOf<Self> {
    Reduce<State, Action> { state, action in
      switch action {
      case .task:
        guard state.app == nil, state.loading != .loading else { return .none }
        return load(&state)

      case .retryTapped:
        return load(&state)

      case .loaded(let app):
        state.loading = .idle
        state.app = app
        state.name = app.name
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State) -> Effect<Action> {
    state.loading = .loading
    return .run { [apiClient, id = state.id] send in
      try await send(.loaded(apiClient.govApp(id)))
    } catch: { _, send in
      await send(.failed)
    }
  }
}

struct GovAppDetailView: View {
  let store: StoreOf<GovAppDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.app == nil) {
      store.send(.retryTapped)
    } content: {
      if let app = store.app {
        content(app)
      }
    }
    .navigationTitle(store.name)
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  private func content(_ app: GovAppDetail) -> some View {
    let ids = app.storeIdentifiers
    return List {
      Section {
        HStack(alignment: .top, spacing: 12) {
          RemoteImage(url: app.icon.flatMap(URL.init(string:)), size: 64, cornerRadius: 14, systemImage: "app.fill")
          VStack(alignment: .leading, spacing: 4) {
            Text(app.name).font(.title3.bold())
            if app.nameEn != app.name, let nameEn = Optional(app.nameEn).nonEmpty {
              Text(nameEn).font(.subheadline).foregroundStyle(.secondary)
            }
            if let publisher = (app.publisher?.nameAr ?? app.publisherName).nonEmpty {
              Text(publisher).font(.subheadline).foregroundStyle(.secondary)
            }
          }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
      }

      if let notice = app.notice, !notice.isExpired {
        Section {
          VStack(alignment: .leading, spacing: 6) {
            Label(notice.title, systemImage: notice.systemImage)
              .font(.headline)
              .foregroundStyle(notice.color)
            Text(notice.body)
          }
          .padding(.vertical, 4)
        }
      }

      let links = downloadLinks(app)
      if !links.isEmpty {
        Section("التحميل") {
          ForEach(links, id: \.url) { link in
            Link(destination: link.url) {
              Label(link.title, systemImage: link.systemImage)
            }
          }
        }
      }

      if let overview = (app.overviewAr ?? app.descriptionAr ?? app.description).nonEmpty {
        Section("نظرة عامة") {
          Text(overview)
        }
      }

      if !app.features.isEmpty {
        Section("المزايا") {
          ForEach(app.features, id: \.self) { feature in
            Label(feature, systemImage: "checkmark.circle")
          }
        }
      }

      if !app.requirements.isEmpty {
        Section("قبل أن تبدأ") {
          ForEach(app.requirements, id: \.self) { requirement in
            Label(requirement, systemImage: "info.circle")
          }
        }
      }

      if !app.faqs.isEmpty {
        Section("الأسئلة الشائعة") {
          ForEach(app.faqs, id: \.q) { faq in
            DisclosureGroup {
              Text(faq.a).foregroundStyle(.secondary)
            } label: {
              Text(faq.q).font(.body.weight(.medium))
            }
          }
        }
      }

      Section {
        InfoRow("مصدر تحميل أندرويد", androidSourceLabel(ids.androidSource, isDirectApk: ids.isDirectApk))
        InfoRow("معرّف حزمة أندرويد", ids.androidPackage)
        InfoRow("معرّف App Store", ids.appleId)
        InfoRow("النطاق الرسمي", ids.officialHost)
        InfoRow("تاريخ التحقق", formattedDate(app.verifiedAt ?? app.updatedAt))
      } header: {
        Text("التحقق من التطبيق الرسمي")
      } footer: {
        Text("تأكّد من مطابقة هذه المعرّفات قبل التثبيت لتجنّب النسخ المقلّدة أو غير الرسمية.")
      }
    }
  }

  // MARK: - Links

  private struct DownloadLink {
    let title: String
    let systemImage: String
    let url: URL
  }

  private func downloadLinks(_ app: GovAppDetail) -> [DownloadLink] {
    let ids = app.storeIdentifiers
    var links: [DownloadLink] = []
    if let url = app.links.apple.nonEmpty.flatMap(URL.init(string:)) {
      links.append(DownloadLink(title: appleLabel(ids.appleSource), systemImage: "apple.logo", url: url))
    }
    if let url = app.links.android.nonEmpty.flatMap(URL.init(string:)) {
      links.append(DownloadLink(
        title: androidLabel(ids.androidSource, isDirectApk: ids.isDirectApk),
        systemImage: "arrow.down.app",
        url: url
      ))
    }
    if let url = app.links.official.nonEmpty.flatMap(URL.init(string:)) {
      links.append(DownloadLink(title: "افتح الموقع الرسمي", systemImage: "globe", url: url))
    }
    return links
  }

  private func appleLabel(_ source: String?) -> String {
    switch source {
    case "app_store": "حمّل من App Store"
    case "testflight": "حمّل عبر TestFlight"
    case "telegram": "حمّل لآيفون عبر تيليجرام"
    case "website": "حمّل لآيفون من الموقع الرسمي"
    default: "حمّل لآيفون"
    }
  }

  private func androidLabel(_ source: String?, isDirectApk: Bool) -> String {
    switch source {
    case "google_play": "حمّل من Google Play"
    case "direct_apk": "حمّل ملف APK الرسمي (أندرويد)"
    case "telegram": "حمّل لأندرويد عبر تيليجرام"
    case "huawei_appgallery": "حمّل من AppGallery"
    case "website": "حمّل لأندرويد من الموقع الرسمي"
    default: isDirectApk ? "حمّل ملف APK الرسمي (أندرويد)" : "حمّل لأندرويد"
    }
  }

  private func androidSourceLabel(_ source: String?, isDirectApk: Bool) -> String? {
    switch source {
    case "google_play": "متجر Google Play"
    case "direct_apk": "ملف APK مباشر من الموقع الرسمي"
    case "telegram": "قناة تيليجرام الرسمية"
    case "huawei_appgallery": "متجر Huawei AppGallery"
    case "website": "صفحة التحميل على الموقع الرسمي"
    default: isDirectApk ? "ملف APK مباشر من الموقع الرسمي" : nil
    }
  }

  /// The API sends `YYYY-MM-DD`; show it with Arabic month names and Western digits.
  private func formattedDate(_ isoDate: String?) -> String? {
    guard let isoDate, let date = try? Date(isoDate, strategy: .iso8601.year().month().day()) else {
      return isoDate
    }
    let style = Date.FormatStyle(date: .long, time: .omitted, locale: Locale(identifier: "ar@numbers=latn"), timeZone: .gmt)
    return date.formatted(style)
  }
}

private typealias GovAppNotice = Operations.V1_govapps_show.Output.Ok.Body.JsonPayload.DataPayload.NoticePayload

extension GovAppNotice {
  /// `expires_at` is a `YYYY-MM-DD` date; the notice stays up through that day.
  fileprivate var isExpired: Bool {
    guard let expiresAt = expiresAt.nonEmpty else { return false }
    let today = Date.now.formatted(.iso8601.year().month().day())
    return expiresAt < today
  }

  fileprivate var color: Color {
    switch tone {
    case .destructive: .red
    case .warning: .orange
    case .info: .blue
    }
  }

  fileprivate var systemImage: String {
    switch tone {
    case .destructive, .warning: "exclamationmark.triangle.fill"
    case .info: "info.circle.fill"
    }
  }
}
