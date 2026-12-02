import ComposableArchitecture
import NukeUI
import SwiftUI

// MARK: - The regime's list

struct RegimeListTab: View {
  @Bindable var store: StoreOf<JusticeFeature>
  let show: (JusticeFeature.Person) -> Void

  var body: some View {
    let hierarchy = store.data.hierarchy
    if store.anyMarked {
      Text("الإشارة \(Text("✕").foregroundStyle(.red).bold()) تعني أن الاسم مدرج ضمن قائمة الموقوفين.")
        .font(.subheadline)
        .foregroundStyle(.secondary)
    }

    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        CategoryChip(title: "الكل", selected: store.group == nil) { store.group = nil }
        ForEach(hierarchy.groups, id: \.title) { group in
          CategoryChip(title: "\(group.title) (\(group.members.count))", selected: store.group == group.title) {
            store.group = store.group == group.title ? nil : group.title
          }
        }
      }
      .padding(.vertical, 2)
    }
    // The screen's padding: chips scroll to the screen's edge.
    .chipRowBleed(16)

    if store.showsRoot {
      // The head of the regime, alone at the top as on the web.
      MemberRow(member: hierarchy.root, prominent: true) { tap(hierarchy.root, group: nil) }
    }

    ForEach(store.groups, id: \.title) { group in
      VStack(alignment: .leading, spacing: 8) {
        Text(group.title).font(.headline).padding(.top, 6)
        VStack(spacing: 0) {
          ForEach(Array(group.members.enumerated()), id: \.offset) { index, member in
            MemberRow(member: member, prominent: false) { tap(member, group: group.title) }
            if index < group.members.count - 1 {
              Divider().padding(.leading, 68)
            }
          }
        }
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
      }
    }
    if store.groups.isEmpty, !store.showsRoot {
      ContentUnavailableView.search(text: store.query)
    }
  }

  private func tap(_ member: any RegimeFigure, group: String?) {
    show(JusticeFeature.Person(
      name: member.name,
      role: member.role,
      photoURL: member.photoUrl.flatMap(URL.init(string:)),
      detained: member.detained,
      group: group
    ))
  }
}

extension Justice.HierarchyPayload.RootPayload: RegimeFigure {}
extension Justice.HierarchyPayload.GroupsPayloadPayload.MembersPayloadPayload: RegimeFigure {}
extension Justice.HierarchyPayload.GroupsPayloadPayload: RegimeGroup {}

struct MemberRow: View {
  let member: any RegimeFigure
  let prominent: Bool
  let tap: () -> Void

  var body: some View {
    Button(action: tap) {
      HStack(spacing: 12) {
        Portrait(url: member.photoUrl.flatMap(URL.init(string:)), size: prominent ? 64 : 46, detained: member.detained)
        VStack(alignment: .leading, spacing: 2) {
          Text(member.name).font(prominent ? .title3.bold() : .body.weight(.semibold))
          if let role = member.role.nonEmpty {
            Text(role).font(.caption).foregroundStyle(prominent ? Color.accentColor : .secondary).lineLimit(2)
          }
        }
        Spacer(minLength: 0)
      }
      .padding(prominent ? 16 : 10)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .background(prominent ? Color(.secondarySystemGroupedBackground) : .clear, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .accessibilityElement(children: .combine)
    .accessibilityValue(member.detained ? "موقوف" : "")
  }
}

// MARK: - People

struct Portrait: View {
  let url: URL?
  let size: CGFloat
  var detained = false

  var body: some View {
    RemoteImage(url: url, size: size, cornerRadius: size * 0.24, systemImage: "person.fill")
      .overlay(alignment: .topTrailing) {
        if detained {
          Image(systemName: "xmark")
            .font(.system(size: size * 0.2, weight: .black))
            .foregroundStyle(.white)
            .frame(width: size * 0.38, height: size * 0.38)
            .background(.red, in: Circle())
            .overlay(Circle().stroke(Color(.systemBackground), lineWidth: 2))
            .accessibilityHidden(true)
        }
      }
  }
}

struct PortraitCard: View {
  let name: String
  let role: String
  let photoURL: URL?

  var body: some View {
    VStack(spacing: 10) {
      Color(.tertiarySystemFill)
        .aspectRatio(0.85, contentMode: .fit)
        .overlay {
          LazyImage(url: photoURL) { state in
            if let image = state.image {
              image.resizable().scaledToFill()
            } else {
              Image(systemName: "person.fill").font(.largeTitle).foregroundStyle(.tertiary)
            }
          }
        }
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
      VStack(spacing: 4) {
        Text(name).font(.subheadline.weight(.bold)).multilineTextAlignment(.center)
        Text(role).font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
      }
      Spacer(minLength: 0)
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .accessibilityElement(children: .combine)
  }
}

struct PersonSheet: View {
  let person: JusticeFeature.Person
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(spacing: 16) {
          Color(.tertiarySystemFill)
            .frame(width: 200, height: 240)
            .overlay {
              LazyImage(url: person.photoURL) { state in
                if let image = state.image {
                  image.resizable().scaledToFill()
                } else {
                  Image(systemName: "person.fill").font(.system(size: 60)).foregroundStyle(.tertiary)
                }
              }
            }
            .clipShape(RoundedRectangle(cornerRadius: 24))
          Text(person.name).font(.title2.bold())
          if let role = person.role.nonEmpty {
            Text(role).multilineTextAlignment(.center).foregroundStyle(.secondary)
          }
          if let group = person.group {
            Pill(text: group, color: .secondary)
          }
          // The website's words for the mark. It says nothing of a name without it.
          if person.detained {
            Label("مدرج في قائمة الموقوفين", systemImage: "xmark.circle.fill")
              .font(.subheadline.weight(.semibold))
              .foregroundStyle(.red)
          }
        }
        .padding()
        .frame(maxWidth: .infinity)
      }
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("إغلاق", systemImage: "xmark") { dismiss() }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }
}
