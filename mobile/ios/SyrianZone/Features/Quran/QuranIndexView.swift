import ComposableArchitecture
import SwiftUI

enum QuranIndexTab: String, CaseIterable, Sendable {
  case surahs
  case juz

  var title: String {
    switch self {
    case .surahs: "السور"
    case .juz: "الأجزاء"
    }
  }
}

/// The reader's index: every surah and juz, and a field that finds a surah
/// by name or jumps to a page or an ayah.
struct QuranIndexView: View {
  @Bindable var store: StoreOf<QuranFeature>
  @Environment(\.dismiss) private var dismiss
  private let mushaf = Mushaf.shared

  var body: some View {
    let place = mushaf.place(for: store.query)
    let surahs = mushaf.surahs.indices.filter { mushaf.surahs[$0].name.matches(store.query) }
    NavigationStack {
      List {
        if store.query.isEmpty, store.indexTab == .juz {
          ForEach(mushaf.juz.indices, id: \.self) { index in
            let start = AyahID(surah: mushaf.juz[index].surah, ayah: mushaf.juz[index].ayah)
            row(
              "الجزء \(index + 1)",
              detail: "من سورة \(mushaf.surahs[start.surah - 1].name)، الآية \(start.ayah)",
              place: Mushaf.Place(page: mushaf.ayah(start)?.page ?? 1, ayah: start)
            )
          }
        } else {
          if let place {
            row(
              place.ayah.map { "سورة \(mushaf.surahs[$0.surah - 1].name)، الآية \($0.ayah)" } ?? "الانتقال إلى الصفحة \(place.page)",
              detail: nil,
              place: place
            )
          }
          ForEach(surahs, id: \.self) { index in
            row(
              "\(index + 1). \(mushaf.surahs[index].name)",
              detail: "\(mushaf.surahs[index].ayahs.count) آية",
              place: Mushaf.Place(page: mushaf.surahs[index].ayahs[0].page)
            )
          }
        }
      }
      .overlay {
        if place == nil, surahs.isEmpty {
          ContentUnavailableView.search(text: store.query)
        }
      }
      .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "سورة، أو صفحة، أو آية مثل 2:255")
      .navigationTitle("الفهرس")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
        // A search looks through the surahs, whichever list was open.
        if store.query.isEmpty {
          ToolbarItem(placement: .principal) {
            Picker("الفهرس", selection: $store.indexTab) {
              ForEach(QuranIndexTab.allCases, id: \.self) { Text($0.title) }
            }
            .pickerStyle(.segmented)
          }
        }
        ToolbarItem(placement: .cancellationAction) {
          Button("إغلاق", systemImage: "xmark") { dismiss() }
        }
      }
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }

  private func row(_ title: String, detail: String?, place: Mushaf.Place) -> some View {
    Button {
      store.send(.placeChosen(place))
    } label: {
      LabeledContent {
        Text("صفحة \(place.page)")
      } label: {
        Text(title)
        if let detail {
          Text(detail)
        }
      }
    }
    .tint(Color.primary)
  }
}
