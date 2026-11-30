import ComposableArchitecture
import SwiftUI

/// A People's Assembly member. Everything comes with the list, so there's nothing to load.
@Reducer
struct HouseMemberFeature: Sendable {
  @ObservableState
  struct State: Equatable {
    let member: HouseMember
  }

  enum Action {}

  var body: some ReducerOf<Self> {
    EmptyReducer()
  }
}

struct HouseMemberView: View {
  let store: StoreOf<HouseMemberFeature>

  var body: some View {
    let member = store.member
    List {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          HStack {
            Pill(text: member.statusLabel, color: member.status == "active" ? .green : .secondary)
            if let position = member.managementPosition.nonEmpty {
              Pill(text: position, color: .orange)
            }
          }
          Text(member.nameAr).font(.title3.bold())
          Text("عضو مجلس الشعب عن محافظة \(member.governorateName)")
            .font(.subheadline)
            .foregroundStyle(.secondary)
        }
      }
      Section {
        InfoRow("رقم العضوية", member.memberNumber)
        InfoRow("المحافظة", member.governorateName)
        InfoRow("المنطقة / الدائرة", member.district)
        InfoRow("البلدة / القرية", member.town)
      }
      Section {
        InfoRow("طريقة الاختيار", member.selectionMethod)
        InfoRow("الفئة", member.category)
        InfoRow("المنصب الإداري", member.managementPosition)
        InfoRow("الحالة", member.statusLabel)
      }
      Section {
        InfoRow("الجنس", member.genderLabel)
        InfoRow("سنة الميلاد", member.birthYear.map(String.init))
        InfoRow("العمر", member.age.map { "\($0) عاماً" })
      }
      if member.facebookLink != nil || member.twitterLink != nil {
        Section("حسابات التواصل") {
          if let url = member.facebookLink {
            Link(destination: url) { Label("فيسبوك", systemImage: "person.2.fill") }
          }
          if let url = member.twitterLink {
            Link(destination: url) { Label("إكس (تويتر)", systemImage: "at") }
          }
        }
      }
    }
    .navigationTitle(member.nameAr)
    .navigationBarTitleDisplayMode(.inline)
  }
}

extension HouseMember {
  fileprivate var facebookLink: URL? {
    facebookUrl.nonEmpty.flatMap(URL.init(string:))
  }

  fileprivate var twitterLink: URL? {
    twitterUrl.nonEmpty.flatMap(URL.init(string:))
  }
}
