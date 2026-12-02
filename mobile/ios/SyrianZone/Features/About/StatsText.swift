import Foundation

// The website's `resources/js/Pages/Stats.tsx`: its two buttons and the
// report it embeds. A frame inside a screen scrolls badly, so the report is
// a link, labelled for what the tap does here.

extension SiteDocument {
  static let stats = SiteDocument(
    title: "إحصائيات المنصة",
    subtitle: "تقارير وإحصائيات تفاعلية حول التفاعل والنشاط في المساحة السورية.",
    sections: [
      Section(links: [
        Link(title: "تير ليست الحكومة", url: "https://syrian.zone/tierlist/leaderboard"),
        // The website's page until the app has this screen (`Route+Links.swift`).
        Link(title: "بوصلة سوريا", url: "https://syrian.zone/compass/stats")
      ]),
      Section(
        title: "تقرير الإحصائيات التفاعلي",
        subtitle: "بيانات مباشرة ومحدّثة تعكس التفاعل وحركة الزوار عبر أدوات المنصة",
        links: [Link(title: "فتح التقرير", url: "https://datastudio.google.com/embed/reporting/65f1f763-c5ab-4841-bfba-bd7403d76645/page/KGHXF")]
      )
    ]
  )
}
