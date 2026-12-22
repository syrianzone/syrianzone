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
            "**الدولة والمرصد:** عداد الوعود، والسير الذاتية للمسؤولين، ووزارات سوريا وهيئاتها التابعة، ومرصد المواقع الحكومية، ومجلس الشعب 2026، والحسابات الرسمية، وبوصلة سوريا، والعدالة الانتقالية ومتابعة الأحكام القضائية.",
            "**الخرائط والجغرافيا والبيئة:** مشوار للأماكن والفنادق، وترانزيت لخطوط النقل العام واستوديو الرسم التشاركي، وأطلس سوريا (14 محافظة و70 منطقة رسمية)، وخريطة اتصالات سوريا، ومحافظات سوريا، وموسوعة «غرس» للنباتات والغطاء النباتي، ودليل الحياة البرية.",
            "**اليوم والخدمات:** الروزنامة، والركن الإسلامي (مواقيت الصلاة والقرآن الكريم وإذاعة القرآن وبوصلة القبلة وأذكار الصباح والمساء)، وقسم «الوظائف»، وموسوعة «وصفاتنا» للمطبخ السوري، ومركز «أمان» للسلامة الرقمية، ودليل المغتربين، ودليل المواقع السورية، والمنافذ الحدودية، ومحوّل الليرة، ودليل الهاتف، والتطبيقات الحكومية، ولوح الأدوات اليومية.",
            // NOTE: "في الموقع" is added: the app has light, dark and five accents, not the 14 themes.
            "**التفاعل والهوية:** ساحة الألعاب الفردية والجماعية المصنّفة عبر الإنترنت («شطرنج» و«الأربعة تربح» و«طرنيب» و«تركس» و«لودو» و«برسيس» و«من هو؟» و«وجوه الدولة» و«جسر» و2048 وسوليتير)، واختبار «هل تميّزها؟» ضمن مركز «أمان»، وتقييم الحكومة، وأولويات سوريا، ودليل الهوية البصرية السورية ونظام التصميم «معيار»، مع 14 مظهراً قابلاً للتخصيص في الموقع.",
            "**البيانات المفتوحة وتطبيقات الجوال:** تطبيقان أصليّان لأندرويد وiOS، وواجهات برمجية عامة للقراءة فقط (`\(ltr("/api/v1/*"))`)، وخادم MCP عام يضم 26 أداة (`\(ltr("/mcp/public"))` و`\(ltr("/.well-known/mcp.json"))`)، وفهارس نصية منظّمة (`\(ltr("/llms-full.txt"))` و`\(ltr("/recipes/llms-full.txt"))`) للمطورين والباحثين."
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
          .entry("Mohammad Aladlan (\(ltr("@mohamad0x")))", "أسهم في تطوير أطلس سوريا وجمع البيانات، وتطوير صفحتي الحياة البرية وترانزيت."),
          .entry("وحيد شعّار (\(ltr("@WaheedShaar")))", "وفّر النسخة الهندسية DWG للعلم السوري في الهوية البصرية."),
          .entry("عبد الرحمن حداد (\(ltr("@abd_hmh")))", "وفّر الدليل الإرشادي لتفاصيل العلم السوري وأبعاده."),
          .entry(
            "ولاء (\(ltr("@walaa_akdesign")))",
            "صمّمت حزمة أيقونات المعالم البصرية للمحافظات السورية (تابعها على [X](https://x.com/walaa_akdesign) و[Instagram](https://www.instagram.com/walaa_akdesign/))."
          ),
          .entry("يوري دندشي (\(ltr("@yuri.dandashi")))", "صمّم الشعار وأيقونة الموقع والهوية البصرية العامة."),
          .entry(
            "عمر البيك (\(ltr("@omaralbeik")))",
            "طوّر عداد الوعود وتطبيقَي أندرويد وiOS الأصليَّين، وقاد توحيد واجهات البرمجة OpenAPI / API v1، وحسّن أداء الموقع وأمانه وظهوره في محركات البحث (تابعه على [X](https://x.com/omaralbeik) و[موقعه الشخصي](https://omaralbeik.com))."
          ),
          .entry(
            "Shahlaa (\(ltr("@shahlaapro")))",
            "أعدّت وبنت [خريطة اتصالات سوريا](https://syrian.zone/telecom-map) ووثّقت بيانات التغطية والألياف الضوئية والكابلات البحرية ومصادرها (تابعها على [X](https://x.com/shahlaapro) و[موقعها الشخصي](https://shahlaa.pro))."
          ),
          .entry(
            "صبحي عبد اللطيف (\(ltr("@Vortex955")))",
            "أسهم في تطوير [موسوعة «غرس»](https://syrian.zone/ghars) و[بوصلة القبلة](https://syrian.zone/muslim/qibla) و[أذكار الصباح والمساء](https://syrian.zone/muslim/adhkar) في الركن الإسلامي، و[لعبة «جسر» الجغرافية](https://syrian.zone/games/jisr) (تابعه على [X](https://x.com/Vortex955))."
          ),
          .entry("[منصة تأكد (Verify-Sy)](https://www.verify-sy.com/ar)", "تستند غالبية مواد التحقّق في لعبة «هل تميّزها؟» إلى تقاريرها المنشورة."),
          .entry(
            "[مرصد جَرد (jard.chat)](https://jard.chat/jobs)",
            "يرفد [قسم «الوظائف»](https://syrian.zone/jobs) يومياً بموجز إعلانات التوظيف الحكومية المنشورة على القنوات الرسمية في تلغرام مع حفظ الروابط الأصلية."
          ),
          .entry(
            "[فريق معيار التطوعي (Meayar)](https://meayar.sy)",
            "مبادرة مجتمعية مفتوحة المصدر لنظام التصميم الموحّد للخدمات الرقمية السورية، نعرضها ضمن [صفحة الهوية البصرية](https://syrian.zone/syid) مع حفظ كامل حقوق [القائمين عليها ومساهميها](https://meayar.sy/volunteers)."
          )
        ]
      ),
      Section(
        title: "مساهمو GitHub",
        links: [Link(title: "مساهمو المستودع على GitHub", url: "https://github.com/syrianzone/syrianzone/graphs/contributors")]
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
        links: [
          Link(title: "المستودع على GitHub", url: "https://github.com/syrianzone/syrianzone"),
          Link(title: "سجلّ التحديثات", url: "https://syrian.zone/changelog")
        ]
      ),
      Section(
        title: "حقوق الموارد والأيقونات (Attributions)",
        blocks: [
          .paragraph("أيقونات معظم أقسام المنصة مرسومة خصيصاً ضمن طقم «المدار الكلاسيكي»، بينما تستند بعض أيقونات الأدوات (مثل أيقونة بوصلة القبلة) إلى مجموعات Streamline Icons بموجب رخصة Creative Commons Attribution 4.0 International (CC BY 4.0)."),
          // NOTE: the first clause is added: this app draws its interface icons with SF Symbols.
          .paragraph("أيقونات واجهة هذا التطبيق من رموز SF Symbols التي توفّرها Apple، وأيقونات واجهة الموقع مأخوذة من Lucide عبر lucide-react بموجب رخصة ISC."),
          .paragraph("صور شخصيات «بوصلة سوريا» مصدرها Wikimedia Commons وWikipedia، أغلبها في الملكية العامة، وبعضها بموجب رخص CC BY وCC BY-SA. القائمة الكاملة بالمصادر والرخص محفوظة في ملف credits.json ضمن مجلد الصور."),
          // NOTE: the last sentence is added: this app draws its maps with MapKit.
          .paragraph("بيانات الخرائط التفاعلية في «ترانزيت» و«مشوار» وخريطة بوصلة القبلة مستندة إلى OpenStreetMap وCARTO وMapLibre GL JS بموجب رخصة ODbL / Open Data Commons، وتعتمد خرائط «أطلس سوريا» و«المعابر الحدودية» على رسوم SVG مشتقة من حدود OCHA COD-AB الإدارية. ويعرض هذا التطبيق خرائطه عبر خرائط Apple (MapKit)."),
          .paragraph("بيانات «أطلس سوريا» المفتوحة مستمدة من IOM DTM (الجولات التاريخية 2 إلى 20) وWorldPop (R2025A) وWFP وCHIRPS للأمطار وOpen-Meteo (مناخ ERA5 والطقس وجودة الهواء الحية)."),
          .paragraph("توثيق النباتات والغطاء النباتي في موسوعة «غرس» يعتمد على POWO / WCVP (Royal Botanic Gardens, Kew) وGBIF وFAO EcoCrop وFAO GIEWS ASIS وPlants For A Future (PFAF) وWorld Flora Online (WFO)، مع صور مرخّصة من Wikimedia Commons (CC0 وPublic Domain وCC BY وCC BY-SA)."),
          .paragraph("بيانات الشبكة الرئيسية في «خريطة اتصالات سوريا» تستند إلى مصادر منشورة ومجموعة ITU BBmaps، بينما تتكامل بيانات «الوظائف» مع بوابات التوظيف الرسمية ومرصد جَرد (jard.chat/jobs) والمنظمات."),
          .paragraph("خريطة لعبة «جسر» مبنية على بيانات Natural Earth (في الملك العام، مع تعديلات لأغراض اللعبة) وتُعرض عبر MapLibre GL JS (رخصة BSD-3-Clause) وإضافة mapbox-gl-rtl-text وخطوط IBM Plex Sans Arabic (رخصة SIL OFL 1.1)."),
          .paragraph("نص مصحف المدينة بخط حفص والرسم العثماني في الركن الإسلامي من مجمع الملك فهد لطباعة المصحف الشريف، وعلامة نهاية الآية من مشروع quranpedia/ayah-markers."),
          .paragraph("بيانات أذكار الصباح والمساء من مشروع Seen-Arabic/Morning-And-Evening-Adhkar-DB (رخصة MIT) المستندة إلى «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني، وحسابات الانحراف المغناطيسي في بوصلة القبلة تعتمد على مكتبة geomagnetism (رخصة Apache-2.0) ونموذج NOAA WMM2025."),
          .paragraph("التلاوات الصوتية وتوقيتات الآيات والكلمات والحروف مقدَّمة عبر واجهة MP3Quran v4 (ملفات الصوت من cdn.mp3quran.net) مع EveryAyah مصدراً احتياطياً، ومواقيت الصلاة عبر AlAdhan API، وبيانات الطقس من Open-Meteo وOpenWeatherMap، وتحديد الموقع التقريبي عبر ipwho.is.")
        ]
      ),
      Section(links: [
        Link(title: "سجلّ التحديثات", url: "https://syrian.zone/changelog"),
        Link(title: "سياسة الخصوصية", url: "https://syrian.zone/privacy"),
        Link(title: "الشروط والأحكام", url: "https://syrian.zone/terms")
      ])
    ]
  )
}
