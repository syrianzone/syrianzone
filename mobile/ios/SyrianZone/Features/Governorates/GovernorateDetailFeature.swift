import ComposableArchitecture
import SwiftUI

/// One governorate: key facts, officials, today's prayer times, transit,
/// notable places, crossings and wildlife.
@Reducer
struct GovernorateDetailFeature: Sendable {
  // MARK: - Dependencies

  @Dependency(\.apiClient) private var apiClient

  // MARK: - State

  @ObservableState
  struct State: Equatable {
    let id: String
    /// Shown as the title while the full governorate loads.
    var name: String
    var detail: GovernorateDetail?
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
    case loaded(GovernorateDetail)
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
        state.name = detail.governorate.nameAr
        return .none

      case .failed:
        state.loading = .failed
        return .none
      }
    }
  }

  private func load(_ state: inout State, force: Bool = false) -> Effect<Action> {
    state.loading = .loading
    return .cached("governorates/\(state.id)", policy: .daily, force: force) { [apiClient, id = state.id] in
      try await apiClient.governorate(id)
    } loaded: {
      .loaded($0)
    } failed: {
      .failed
    }
  }
}

struct GovernorateDetailView: View {
  let store: StoreOf<GovernorateDetailFeature>

  var body: some View {
    LoadingContainer(state: store.loading, isEmpty: store.detail == nil) {
      store.send(.retryTapped)
    } content: {
      if let detail = store.detail {
        content(detail)
      }
    }
    .navigationTitle(store.name.isEmpty ? "المحافظة" : "محافظة \(store.name)")
    .navigationBarTitleDisplayMode(.inline)
    .task { await store.send(.task).finish() }
  }

  /// How many wildlife species to list before pointing to the website.
  private let wildlifeLimit = 8

  @ViewBuilder
  private func content(_ detail: GovernorateDetail) -> some View {
    let governorate = detail.governorate
    List {
      Section {
        VStack(alignment: .leading, spacing: 6) {
          Text(governorate.nameAr).font(.title3.bold())
          Text(governorate.nameEn).foregroundStyle(.secondary)
          if let landmark = governorate.landmarkAr.nonEmpty {
            Pill(text: landmark)
          }
        }
        .padding(.vertical, 4)
      }

      Section("معلومات أساسية") {
        InfoRow("المركز", governorate.centreAr)
        InfoRow("الرمز", governorate.pcode)
        InfoRow("بادئة الرقم الوطني", governorate.nationalIdPrefix)
        InfoRow("المساحة", governorate.areaSqkm.map { "\($0.westernGrouped) كم²" })
        InfoRow("عدد السكان", detail.population.map { population in
          population.value.westernGrouped + (population.year.map { " (\($0))" } ?? "")
        })
        InfoRow("المعلم", governorate.landmarkAr)
        RouteLink(state: .atlas(AtlasFeature.State())) {
          Label("السكان والنزوح والمناخ في الأطلس", systemImage: "map.fill")
        }
      }

      let officials = detail.officials
      if officials.governor != nil || !officials.deputies.isEmpty {
        Section {
          if let governor = officials.governor {
            ItemRow(
              title: governor.nameAr,
              subtitle: governor.titleAr,
              detail: governor.startDate.map { "منذ \($0)" },
              imageURL: siteURL(governor.portraitUrl),
              systemImage: "person.fill"
            )
          }
          ForEach(officials.deputies, id: \.self) { deputy in
            ItemRow(
              title: deputy.nameAr,
              subtitle: deputy.titleAr,
              imageURL: siteURL(deputy.portraitUrl),
              systemImage: "person.fill"
            )
          }
        } header: {
          Text("المسؤولون")
        } footer: {
          if let credit = officials.jardCredit {
            Text("المصدر: \(credit.nameAr) · \(credit.asOf)")
          }
        }
      }

      if let prayer = detail.prayer {
        Section {
          ForEach(prayerNames, id: \.key) { prayerName in
            if let time = prayer.timings.additionalProperties[prayerName.key] {
              LabeledContent(prayerName.label) {
                Text(time).monospacedDigit()
              }
            }
          }
        } header: {
          Text("مواقيت الصلاة اليوم")
        } footer: {
          let hijri = prayer.hijri.map { " · \($0.day) \($0.month) \($0.year) هـ" } ?? ""
          Text(prayer.today.gregorianAr + hijri)
        }
      }

      if let transit = detail.transit {
        Section("النقل العام") {
          InfoRow("المدينة", transit.cityNameAr)
          LabeledContent("عدد الخطوط", value: "\(transit.routesCount)")
          if let url = siteURL(transit.mapUrl) {
            Link(destination: url) { Label("خريطة الخطوط", systemImage: "bus.fill") }
          }
        }
      }

      if let places = detail.places, !places.notable.isEmpty {
        Section {
          ForEach(places.notable, id: \.id) { place in
            VStack(alignment: .leading, spacing: 4) {
              HStack(alignment: .firstTextBaseline) {
                Text(place.name).font(.body.weight(.medium))
                Spacer()
                Pill(text: place.categoryLabel)
              }
              if let description = place.description.nonEmpty {
                Text(description).font(.subheadline).foregroundStyle(.secondary).lineLimit(3)
              }
            }
            .padding(.vertical, 2)
            .accessibilityElement(children: .combine)
          }
          if let url = siteURL(places.hubUrl) {
            Link(destination: url) {
              Label("كل الأماكن (\(places.total))", systemImage: "mappin.and.ellipse")
            }
          }
        } header: {
          Text("أماكن مميزة")
        }
      }

      if !detail.crossings.isEmpty {
        Section("المنافذ") {
          ForEach(detail.crossings, id: \.slug) { crossing in
            VStack(alignment: .leading, spacing: 4) {
              Text(crossing.name).font(.body.weight(.medium))
              Text([crossingCategory(crossing.category), crossing.country, crossing.opType].compactMap(\.self).joined(separator: " · "))
                .font(.subheadline)
                .foregroundStyle(.secondary)
              if crossing.openingSoon {
                Pill(text: "يفتتح قريباً", color: .orange)
              }
            }
            .accessibilityElement(children: .combine)
          }
        }
      }

      if !detail.wildlife.isEmpty {
        Section {
          ForEach(detail.wildlife.prefix(wildlifeLimit), id: \.slug) { species in
            LabeledContent(species.nameAr, value: wildlifeGroup(species.group))
          }
        } header: {
          Text("الحياة البرية")
        } footer: {
          if detail.wildlife.count > wildlifeLimit {
            Text("و\(detail.wildlife.count - wildlifeLimit) أنواع أخرى")
          }
        }
      }
    }
  }
}

// MARK: - Helpers

private let prayerNames: [(key: String, label: String)] = [
  ("Fajr", "الفجر"),
  ("Sunrise", "الشروق"),
  ("Dhuhr", "الظهر"),
  ("Asr", "العصر"),
  ("Maghrib", "المغرب"),
  ("Isha", "العشاء")
]

/// The API returns some links and images as site-relative paths.
private func siteURL(_ path: String?) -> URL? {
  guard let path = path.nonEmpty else { return nil }
  if path.hasPrefix("/") {
    return URL(string: "https://syrian.zone" + path)
  }
  return URL(string: path)
}

private func crossingCategory(_ category: String) -> String {
  switch category {
  case "crossing": "منفذ بري"
  case "airport": "مطار"
  case "seaport", "port": "مرفأ"
  default: category
  }
}

private func wildlifeGroup(_ group: String) -> String {
  switch group {
  case "mammal": "ثدييات"
  case "bird": "طيور"
  case "reptile": "زواحف"
  case "amphibian": "برمائيات"
  case "fish": "أسماك"
  default: group
  }
}

extension Int {
  /// Western digits with thousands separators, e.g. 2,103,000.
  fileprivate var westernGrouped: String {
    formatted(.number.locale(Locale(identifier: "en_US")))
  }
}
