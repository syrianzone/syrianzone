import Foundation

/// The officials' CV directory (`/api/v1/govtcvs`) in one shape the screens use.
///
/// The spec documents each list item as either of two shapes (a summary with
/// `active_tenure`, or the full record with `current_tenure`); the server sends
/// the full record. `CVOfficial` reads whichever arrived, so the list keeps
/// working if the server switches to the lighter summary.
struct CVDirectory: Codable, Equatable, Sendable {
  struct Option: Codable, Equatable, Hashable, Identifiable, Sendable {
    let key: String
    let label: String
    var id: String {
      key
    }
  }

  var officials: [CVOfficial]
  var officeStatuses: [Option]
  var tiers: [Option]
  var phases: [Option]
  var completeness: [Option]
  var institutions: [Option]
  var total: Int
  var inOffice: Int
  var outOfOffice: Int
  var fullCV: Int

  typealias Payload = Operations.V1_govtcvs_index.Output.Ok.Body.JsonPayload

  init(_ payload: Payload) throws {
    let officials = payload.data.compactMap(CVOfficial.init)
    self.officials = officials
    // `meta` is optional in the spec: without it there are no filter labels,
    // and the counts come from the list itself.
    let options = payload.meta?.options
    officeStatuses = options?.officeStatuses.map { Option(key: $0.key, label: $0.label) } ?? []
    tiers = options?.tiers.map { Option(key: $0.key, label: $0.label) } ?? []
    phases = options?.governmentPhases.map { Option(key: $0.key, label: $0.label) } ?? []
    completeness = options?.cvCompleteness.map { Option(key: $0.key, label: $0.label) } ?? []
    institutions = (payload.included?.institutions ?? [])
      .map { Option(key: $0.id, label: $0.nameAr) }
      .sorted { $0.label < $1.label }
    let stats = payload.meta?.stats
    total = stats?.total ?? officials.count
    inOffice = stats?.inOffice ?? officials.filter(\.isInOffice).count
    outOfOffice = stats?.outOfOffice ?? officials.filter { ["out_of_office", "deceased"].contains($0.officeStatus) }.count
    fullCV = stats?.fullCv ?? officials.filter { $0.cvCompleteness == "full_cv" }.count
  }

  func label(_ key: String?, in options: [Option]) -> String? {
    guard let key else { return nil }
    return options.first { $0.key == key }?.label
  }
}

/// One official as the list shows them.
struct CVOfficial: Codable, Equatable, Identifiable, Sendable {
  let id: String
  let slug: String
  let name: String
  let fullName: String
  let fullNameEn: String?
  let honorific: String?
  let bio: String?
  let birthPlace: String?
  let portrait: String?
  let officeStatus: String
  let highestTier: String
  let cvCompleteness: String
  let tenuresCount: Int
  let role: String?
  let institutionID: String?
  let institution: String?
  let tier: String?
  let phase: String?
  /// When the current post started, for "newest appointment" sorting.
  let startedAt: String?

  init?(_ item: CVDirectory.Payload.DataPayloadPayload) {
    if let full = item.value2 {
      id = full.id
      slug = full.slug
      name = full.displayNameAr
      fullName = full.fullNameAr
      fullNameEn = full.fullNameEn
      honorific = full.honorificAr
      bio = full.bioSummaryAr
      birthPlace = full.birthPlaceAr
      portrait = full.resolvedPortraitUrl ?? full.portraitUrl
      officeStatus = full.officeStatus
      highestTier = full.highestTier
      cvCompleteness = full.cvCompleteness
      tenuresCount = full.tenuresCount.value1 ?? full.tenuresCount.value2 ?? 0
      role = full.currentTenure?.roleTitleAr ?? full.primaryRoleTitleAr
      institutionID = full.currentTenure?.institutionId ?? full.primaryInstitutionId
      institution = full.currentTenure?.institutionNameAr ?? full.primaryInstitutionNameAr
      tier = full.currentTenure?.tier
      phase = full.currentTenure?.governmentPhase ?? full.primaryGovernmentPhase
      startedAt = full.currentTenure?.startedAt ?? full.firstSeenInOfficeAt
    } else if let summary = item.value1 {
      id = summary.id
      slug = summary.slug
      name = summary.displayNameAr
      fullName = summary.fullNameAr
      fullNameEn = summary.fullNameEn
      honorific = summary.honorificAr
      bio = summary.bioSummaryAr
      birthPlace = summary.birthPlaceAr
      portrait = summary.portraitUrl
      officeStatus = summary.officeStatus
      highestTier = summary.highestTier
      cvCompleteness = summary.cvCompleteness
      tenuresCount = summary.tenuresCount.value1 ?? summary.tenuresCount.value2 ?? 0
      role = summary.activeTenure.roleTitleAr
      institutionID = summary.activeTenure.institutionId
      institution = summary.activeTenure.institutionNameAr
      tier = summary.activeTenure.tier
      phase = summary.activeTenure.governmentPhase
      startedAt = summary.activeTenure.startedAt
    } else {
      return nil
    }
  }

  /// What the web's search looks through (filters.ts `filterOfficials`).
  var searchText: String {
    [fullName, name, fullNameEn, honorific, bio, birthPlace, role, institution]
      .compactMap(\.self)
      .joined(separator: " ")
  }

  var isInOffice: Bool {
    officeStatus == "in_office"
  }
}
