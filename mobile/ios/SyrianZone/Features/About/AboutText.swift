import Foundation

// The website's `resources/js/Pages/About.tsx`, card by card. Not ported: the
// founders' portraits, the logo previews and the colour swatches. The GitHub
// contributor list is a page prop with no API, so its card links out instead.
// Sentences that differ from the website say so in a NOTE.

extension SiteDocument {
  static let about = SiteDocument(
    title: "عن المساحة السورية",
    subtitle: "مبادرة مجتمعية مفتوحة المصدر وغير تجارية تجمع الأدوات والبيانات السورية في مكان واحد.",
    sections: [
      Section(
        title: "عن المساحة السورية (Syrian Zone)",
        subtitle: "مبادرة تفاعلية مفتوحة وغير تجارية",
        blocks: [
          .paragraph("أهلاً بكم في **المساحة السورية (Syrian Zone)**. هذا المشروع جهد تعاوني مفتوح المصدر يهدف إلى توفير أدوات رقمية وبيانات موثّقة وموارد مفيدة للمجتمع السوري."),
          .paragraph("تجمع المنصة أقساماً وأدوات متعددة في تجربة واحدة:"),
          .bullets([
            "**الدولة والمرصد:** عداد الوعود، والسير الذاتية للمسؤولين، ووزارات سوريا، ومجلس الشعب 2026، والحسابات الرسمية، وبوصلة سوريا، والعدالة الانتقالية.",
            "**الخرائط والجغرافيا:** مشوار للأماكن والفنادق، وترانزيت لخطوط النقل العام واستوديو الرسم التشاركي، ومحافظات سوريا، وأطلس السكان، والحياة البرية.",
            "**اليوم والخدمات:** الروزنامة، والركن الإسلامي (مواقيت الصلاة والقرآن الكريم وإذاعة القرآن)، والمنافذ الحدودية، ومحوّل الليرة، ودليل الهاتف، والتطبيقات الحكومية، ولوح الأدوات اليومية.",
            // NOTE: "في الموقع" is added: the app has light, dark and five accents, not the 14 themes.
            "**التفاعل والهوية:** الألعاب الجماعية والفردية ومنها «من هو؟» و«هل تميّزها؟»، وتقييم الحكومة، وأولويات سوريا، ودليل الهوية البصرية السورية، مع 14 مظهراً قابلاً للتخصيص في الموقع.",
            "**البيانات المفتوحة:** واجهات برمجية عامة للقراءة فقط (`\(ltr("/api/v1/*"))`) وخادم MCP عام (`\(ltr("/mcp/public"))`) للمطورين والباحثين."
          ]),
          .paragraph("نسعى من خلال هذا المشروع إلى بناء مساحة رقمية تتسم بالبساطة والقيمة العالية وسهولة الوصول، وإطلاق أدوات مفتوحة تخدم السوريين في الداخل وفي الاغتراب.")
        ]
      ),
      Section(
        title: "الفريق المؤسس",
        subtitle: "بدأ المشروع بمبادرة شخصية وتطوير من",
        blocks: [
          .entry("هادي الأحمد", "مؤسس ومطور رئيسي. [hadealahmad على GitHub](https://github.com/hadealahmad)، [\(ltr("@hadealahmad")) على X](https://twitter.com/hadealahmad)"),
          .entry("نور صوفناتي", "مؤسس ومطور رئيسي. [sb-nour على GitHub](https://github.com/sb-nour)، [\(ltr("@Nour_Sofanati")) على X](https://twitter.com/Nour_Sofanati)")
        ]
      ),
      Section(
        title: "المساهمون والإسنادات (Contributors)",
        subtitle: "نخص بالذكر والشكر جميع المساهمين في هذا المشروع",
        blocks: [
          .entry("مكدوس (\(ltr("@macdoos")))", "أسهم في تطوير قسم تقييم الوزراء والمسؤولين بالكامل."),
          .entry("الحارث الموسى (\(ltr("@tirh25")))", "أضاف قاعدة بيانات الحسابات الرسمية السورية ووثّقها."),
          .entry("haiueida (\(ltr("@haiueida")))", "وفّر الترجمة الكردية لصفحة الحسابات الرسمية."),
          .entry("Waleed Khamees (\(ltr("@WaleedKhamees")))", "أسهم في ضغط الصور وتحسين سرعة الموقع وأدائه."),
          .entry("SourceM7", "أسهم في تطوير أطلس سوريا، وتطوير الصفحة الرئيسية وتصميمها."),
          .entry("وحيد شعّار (\(ltr("@WaheedShaar")))", "وفّر النسخة الهندسية DWG للعلم السوري في الهوية البصرية."),
          .entry("عبد الرحمن حداد (\(ltr("@abd_hmh")))", "وفّر الدليل الإرشادي لتفاصيل العلم السوري وأبعاده."),
          .entry(
            "ولاء (\(ltr("@walaa_akdesign")))",
            "صمّمت حزمة أيقونات المعالم البصرية للمحافظات السورية (تابعها على [X](https://x.com/walaa_akdesign) و[Instagram](https://www.instagram.com/walaa_akdesign/))."
          ),
          .entry("يوري دندشي (\(ltr("@yuri.dandashi")))", "صمّم الشعار وأيقونة الموقع والهوية البصرية العامة."),
          .entry(
            "عمر البيك (\(ltr("@omaralbeik")))",
            "طوّر عداد الوعود، وحسّن أداء الموقع وأمانه وظهوره في محركات البحث (تابعه على [X](https://x.com/omaralbeik) و[موقعه الشخصي](https://omaralbeik.com))."
          ),
          .entry("[منصة تأكد (Verify-Sy)](https://www.verify-sy.com/ar)", "تستند غالبية مواد التحقّق في لعبة «هل تميّزها؟» إلى تقاريرها المنشورة.")
        ]
      ),
      Section(
        title: "مساهمو GitHub",
        links: [
          Link(title: "مساهمو المستودع على GitHub", url: "https://github.com/syrianzone/syrianzone/graphs/contributors"),
          Link(title: "قسم المساهمين", url: "https://syrian.zone/syrian-contributors")
        ]
      ),
      Section(
        title: "هوية المنصة البصرية (المدار)",
        subtitle: "حزمة الشعار والألوان والخطوط الرسمية لمنصة المساحة السورية، منفصلة عن [الهوية البصرية الوطنية السورية](https://syrian.zone/syid).",
        blocks: [
          .paragraph("الخطوط: Beiruti للعناوين، وIBM Plex Sans Arabic للنصوص. تضم الحزمة شعارات SVG/PNG وقوالب السوشال وملف `tokens.json`.")
        ],
        links: [Link(title: "تنزيل الحزمة (\(ltr("478 KB")))", url: "https://syrian.zone/downloads/syrianzone-brand-kit.zip")]
      ),
      Section(
        title: "مشروع مفتوح المصدر (MIT License)",
        blocks: [
          .paragraph("هذا المشروع مرخّص برخصة **MIT License** الحرة، وشيفرته المصدرية متاحة للجميع على منصة GitHub.")
        ],
        links: [Link(title: "المستودع على GitHub", url: "https://github.com/syrianzone/syrianzone")]
      ),
      Section(
        title: "حقوق الموارد والأيقونات (Attributions)",
        blocks: [
          .paragraph("الأيقونات المستعملة في أدوات المنصة ومشاريعها مأخوذة من مجموعات Streamline Icons ومتاحة بموجب رخصة Creative Commons Attribution 4.0 International (CC BY 4.0)."),
          // NOTE: the first clause is added: this app draws its interface icons with SF Symbols.
          .paragraph("أيقونات واجهة هذا التطبيق من رموز SF Symbols التي توفّرها Apple، وأيقونات واجهة الموقع مأخوذة من Lucide عبر lucide-react بموجب رخصة ISC."),
          .paragraph("صور شخصيات «بوصلة سوريا» مصدرها Wikimedia Commons وWikipedia، أغلبها في الملكية العامة، وبعضها بموجب رخص CC BY وCC BY-SA. القائمة الكاملة بالمصادر والرخص محفوظة في ملف credits.json ضمن مجلد الصور."),
          // NOTE: the last sentence is added: this app draws its maps with MapKit.
          .paragraph("بيانات الخرائط التفاعلية في «ترانزيت» و«مشوار» مستندة إلى OpenStreetMap وMapLibre GL JS بموجب رخصة ODbL / Open Data Commons. ويعرض هذا التطبيق خرائطه عبر خرائط Apple (MapKit)."),
          .paragraph("نص مصحف المدينة بخط حفص والرسم العثماني في الركن الإسلامي من مجمع الملك فهد لطباعة المصحف الشريف، وعلامة نهاية الآية من مشروع quranpedia/ayah-markers."),
          .paragraph("التلاوات الصوتية وتوقيتات الآيات والكلمات والحروف مقدَّمة عبر واجهة MP3Quran v4 (ملفات الصوت من cdn.mp3quran.net) مع EveryAyah مصدراً احتياطياً، ومواقيت الصلاة عبر AlAdhan API، وبيانات الطقس والمناخ من Open-Meteo وOpenWeatherMap وNASA POWER وWorld Bank Climate API، وتحديد الموقع التقريبي عبر ipwho.is.")
        ]
      ),
      Section(links: [
        Link(title: "سياسة الخصوصية", url: "https://syrian.zone/privacy"),
        Link(title: "الشروط والأحكام", url: "https://syrian.zone/terms")
      ])
    ]
  )
}
