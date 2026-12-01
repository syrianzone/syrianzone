import ComposableArchitecture
import SwiftUI

enum QuranIndexTab: String, CaseIterable, Sendable {
  case surahs
  case juz
  case bookmarks

  var title: String {
    switch self {
    case .surahs: "السور"
    case .juz: "الأجزاء"
    case .bookmarks: "العلامات"
    }
  }
}

/// The reader's index: every surah and juz, the saved ayahs, and a field
/// that finds a surah by name or jumps to a page or an ayah.
struct QuranIndexView: View {
  @Bindable var store: StoreOf<QuranFeature>
  @Environment(\.dismiss) private var dismiss
  private let mushaf = Mushaf.shared

  var body: some View {
    let place = mushaf.place(for: store.query)
    let surahs = mushaf.surahs.indices.filter { mushaf.surahs[$0].name.matches(store.query) }
    NavigationStack {
      List {
        // A search looks through the surahs, whichever list was open.
        switch store.query.isEmpty ? store.indexTab : .surahs {
        case .juz:
          ForEach(mushaf.juz.indices, id: \.self) { index in
            let start = AyahID(surah: mushaf.juz[index].surah, ayah: mushaf.juz[index].ayah)
            row(
              "الجزء \(index + 1)",
              detail: "من سورة \(mushaf.surahs[start.surah - 1].name)، الآية \(start.ayah)",
              place: Mushaf.Place(page: mushaf.ayah(start)?.page ?? 1, ayah: start)
            )
          }

        case .bookmarks:
          Section {
            ForEach(store.bookmarks.saved) { bookmark in
              row(
                "سورة \(mushaf.surahs[bookmark.surah - 1].name)، الآية \(bookmark.ayah)",
                detail: "الجزء \(bookmark.juz)",
                place: Mushaf.Place(page: bookmark.page, ayah: bookmark.id)
              )
              .swipeActions {
                Button("إزالة", systemImage: "trash", role: .destructive) {
                  store.send(.bookmarkTapped(bookmark.id))
                }
              }
            }
          } footer: {
            if !store.bookmarks.saved.isEmpty {
              Text(syncNote)
            }
          }

        case .surahs:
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
        } else if store.query.isEmpty, store.indexTab == .bookmarks, store.bookmarks.saved.isEmpty {
          ContentUnavailableView(
            "لا علامات بعد",
            systemImage: "bookmark",
            description: Text("اضغط على أي آية ثم على «إضافة علامة» لحفظها على هذا الجهاز.")
          )
        }
      }
      .searchable(text: $store.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "سورة، أو صفحة، أو آية مثل 2:255")
      .navigationTitle("الفهرس")
      .toolbarTitleDisplayMode(.inline)
      .toolbar {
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

  /// Where the saved ayahs are kept. Sign-in is in Settings, and only in a
  /// build that has it.
  private var syncNote: String {
    if store.account != nil {
      "تُزامَن علاماتك مع حسابك."
    } else if GoogleOAuth.configured != nil {
      "محفوظة على هذا الجهاز. سجّل الدخول من الإعدادات لمزامنتها مع حسابك."
    } else {
      "محفوظة على هذا الجهاز."
    }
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
