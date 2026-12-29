# Syrian Zone Project (المساحة السورية)

مرحباً بكم في مشروع **المساحة السورية (Syrian Zone)**! هذا المشروع جهد تعاوني مفتوح المصدر وغير تجاري يهدف إلى توفير أدوات رقمية وبيانات موثّقة وموارد مفتوحة تخدم المجتمع السوري في الداخل والاغتراب.

- الموقع الرسمي: [syrian.zone](https://syrian.zone)
- سجلّ التحديثات: [syrian.zone/changelog](https://syrian.zone/changelog)
- البيانات المفتوحة وMCP: واجهة `/api/v1/*` وخادم `/mcp/public` (مع `/.well-known/mcp.json` و`/llms-full.txt`)
- تطبيقات الجوال الأصلية: `mobile/ios` (SwiftUI) و`mobile/android` (Kotlin + Jetpack Compose)
- دليل المطوّرين والتوثيق التقني: [AGENTS.md](AGENTS.md) و[docs/INDEX.md](docs/INDEX.md)

بدأ المشروع بمجهود شخصين:
- هادي الأحمد ([@hadealahmad](https://twitter.com/hadealahmad))
- نور صوفناتي ([@Nour_Sofanati](https://twitter.com/Nour_Sofanati))

## أبرز أقسام المنصة

* **الدولة والمرصد:** عداد الوعود، والسير الذاتية للمسؤولين، ووزارات سوريا وهيئاتها التابعة، ومرصد المواقع الحكومية (`/gov-web`)، ومجلس الشعب 2026، والحسابات الرسمية، وبوصلة سوريا، والعدالة الانتقالية، وشهداء الثورة (`/martyrs`)، و«هكذا تحررت» (`/liberation`).
* **الخرائط والجغرافيا والبيئة:** «مشوار» للأماكن والفنادق، و«ترانزيت» لخطوط النقل العام واستوديو الرسم التشاركي، وأطلس سوريا (14 محافظة و70 منطقة رسمية)، وخريطة الاتصالات (`/atlas/telecom`)، ومحافظات سوريا، وموسوعة «غرس» للنباتات والغطاء النباتي (`/ghars`)، ودليل الحياة البرية.
* **اليوم والخدمات:** الروزنامة، وفي مثل هذا اليوم (`/on-this-day`)، والركن الإسلامي (مواقيت الصلاة، والقرآن الكريم، وإذاعة القرآن، وبوصلة القبلة، وأذكار الصباح والمساء)، وقسم «الوظائف» (`/jobs`)، وموسوعة «وصفاتنا» للمطبخ السوري (`/recipes`)، ومركز «أمان» للسلامة الرقمية (`/aman`)، ودليل المغتربين (`/abroad`)، ودليل المواقع السورية، والمنافذ الحدودية، ومحوّل الليرة، ودليل الهاتف، والتطبيقات الحكومية، ولوح الأدوات اليومية.
* **التفاعل والهوية:** متحف «كنوز سوريا» (`/museum`)، وساحة الألعاب الفردية والجماعية المصنّفة عبر الإنترنت («شطرنج» و«الأربعة تربح» و«طرنيب» و«تركس» و«لودو» و«برسيس» و«من هو؟» و«وجوه الدولة» و«جسر» و«ورا الشوفير» و2048 وسوليتير)، واختبار «هل تميّزها؟» ضمن مركز «أمان»، وتقييم الحكومة، وأولويات سوريا، ودليل الهوية البصرية السورية ونظام التصميم «معيار» (`/syid`).

## ما هي البرمجيات مفتوحة المصدر؟

البرمجيات مفتوحة المصدر (Open Source Software) هي برمجيات تتاح شيفرتها المصدرية للجمهور للاطلاع عليها وتعديلها وتوزيعها. يشجّع هذا النموذج على التعاون والشفافية، إذ يمكن لأي شخص المساهمة في تطوير البرمجية أو تكييفها لتناسب احتياجاته الخاصة، ما يسهم في الابتكار ويتيح للمستخدمين فهم طريقة عمل المنصة وتحسينها.

## الترخيص تحت رخصة MIT

هذا المشروع مرخّص برخصة **MIT** الحرة. تسمح هذه الرخصة بإعادة استخدام الشيفرة المصدرية لأي غرض تقريباً، بما في ذلك الاستخدام التجاري، بشرط تضمين نسخة من الرخصة وإشعار حقوق النشر الأصلي في جميع النسخ أو الأجزاء المهمة من البرنامج.

## المساهمات

يرحّب المشروع بمساهمات الجميع بمختلف أشكالها: إضافة محتوى، وتحسين الشيفرة، والإبلاغ عن المشكلات، وتقديم الاقتراحات، والمساعدة في الترجمة. نؤمن بأن قوة المشروع تكمن في مساهمات المجتمع في تطويره وتوسيعه.

نخصّ بالذكر المساهمين والجهات التالية لمجهوداتهم القيّمة:
* أسهم **مكدوس** ([https://x.com/macdoos](https://x.com/macdoos)) في تطوير قسم تقييم الوزراء بالكامل.
* **الحارث الموسى** ([@tirh25](https://x.com/tirh25)) أضاف عدداً كبيراً من الحسابات الرسمية إلى صفحة الحسابات الرسمية السورية ووثّقها.
* وفّر **haiueida** ([@haiueida](https://x.com/haiueida)) الترجمة الكردية لصفحة الحسابات الرسمية السورية.
* أسهم **Waleed Khamees** ([@WaleedKhamees](https://github.com/WaleedKhamees)) في ضغط الصور وتحسين أداء الموقع.
* أسهم [**Mohammad Aladlan**](https://github.com/SourceM7) ([@mohamad0x](https://x.com/mohamad0x)) في تطوير أطلس سوريا وجمع البيانات، وتطوير صفحتي الحياة البرية وترانزيت.
* أسهم **مجهول** في تحسين الخريطة في أطلس سوريا لتضمين الجولان بالكامل وبشكل أوضح.
* وفّر **وحيد شعّار** ([https://x.com/WaheedShaar](https://x.com/WaheedShaar)) نسخة DWG من العلم السوري في صفحة الهوية البصرية السورية.
* أعدّ **عبد الرحمن حداد** ([@abd_hmh](https://x.com/abd_hmh)) الدليل الإرشادي للعلم السوري في صفحة الهوية البصرية.
* صمّمت **ولاء** ([X / Twitter](https://x.com/walaa_akdesign) | [Instagram](https://www.instagram.com/walaa_akdesign/)) حزمة أيقونات المحافظات والمعالم السورية في صفحة الهوية البصرية.
* صمّم **يوري دندشي** ([@yuri.dandashi](https://www.instagram.com/yuri.dandashi/)) الشعار وأيقونة الموقع والهوية البصرية العامة.
* طوّر **عمر البيك** ([X / Twitter](https://x.com/omaralbeik) | [الموقع الشخصي](https://omaralbeik.com)) عداد الوعود وتطبيقَي أندرويد وiOS الأصليَّين، وقاد توحيد واجهات البرمجة OpenAPI / API v1، وحسّن أداء الموقع وأمانه وظهوره في محركات البحث.
* أعدّت **Shahlaa** ([X / Twitter](https://x.com/shahlaapro) | [الموقع الشخصي](https://shahlaa.pro)) النسخة الأولى من خريطة اتصالات سوريا، وقد حلّت محلها [خريطة الاتصالات في الأطلس](https://syrian.zone/atlas/telecom).
* أسهم **صبحي عبد اللطيف** ([@Vortex955](https://x.com/Vortex955)) في تطوير [موسوعة «غرس»](https://syrian.zone/ghars) و[بوصلة القبلة](https://syrian.zone/muslim/qibla) و[أذكار الصباح والمساء](https://syrian.zone/muslim/adhkar) في الركن الإسلامي و[لعبة «جسر» الجغرافية](https://syrian.zone/games/jisr).
* أسهم [**Ibrahim Kani**](https://github.com/ibra315-alt) ([X / Twitter](https://x.com/Ibrahim__kk_)) في تحسين تجربة [لوح الأدوات اليومية](https://syrian.zone/board) و[دليل الهاتف](https://syrian.zone/phonebook) وبطاقات الأدلة الرسمية والتطبيقات والمواقع، ودقّة بيانات [الوزارات](https://syrian.zone/ministries) و[مرصد المواقع الحكومية](https://syrian.zone/gov-web)، والبحث بالأرقام الهندية والإنجليزية والأداء وإتاحة الوصول.
* [**منصة تأكد (Verify-Sy)**](https://www.verify-sy.com/ar): تستند غالبية مواد التحقّق في لعبة [«هل تميّزها؟»](https://syrian.zone/aman/fakenews) إلى تقاريرها المنشورة.
* [**مرصد جَرد (jard.chat)**](https://jard.chat/jobs): يرفد [قسم «الوظائف»](https://syrian.zone/jobs) يومياً بموجز إعلانات التوظيف الحكومية المنشورة على قنوات تلغرام الرسمية مع حفظ الروابط الأصلية.
* [**فريق معيار التطوعي (Meayar)**](https://meayar.sy): مبادرة مجتمعية مفتوحة المصدر لنظام التصميم الموحّد للخدمات الرقمية السورية، نعرضها ضمن [صفحة الهوية البصرية](https://syrian.zone/syid) مع حفظ كامل حقوق [القائمين عليها ومساهميها](https://meayar.sy/volunteers).

حزمة الهوية البصرية لمنصة المساحة السورية («المدار»): [تنزيل الحزمة](https://syrian.zone/downloads/syrianzone-brand-kit.zip) أو معاينتها في [صفحة عن المنصة](https://syrian.zone/about#brand-kit).

نقدّر كل مساهمة، كبيرة كانت أم صغيرة، وندعوكم للانضمام والمساهمة في تطوير هذا المشروع.

## المستودع على GitHub

المستودع العام للمشروع متاح على GitHub:

- [github.com/syrianzone/syrianzone](https://github.com/syrianzone/syrianzone)

نرحّب بأي مساهمات واقتراحات وتحسينات عبر Issues وPull Requests، ويمكنكم البدء من [دليل المساهمة والتوثيق](docs/INDEX.md) أو التواصل مع المساهمين الرئيسيين عبر حساباتهم المذكورة أعلاه.

## الإسنادات والترخيص للموارد (Attributions & Licenses)

* **أيقونات الأقسام والمشاريع (Project Icons)**: أيقونات معظم الأقسام مرسومة خصيصاً ضمن طقم «المدار الكلاسيكي»، بينما تستند بعض أيقونات الأدوات (مثل أيقونة بوصلة القبلة) إلى مجموعات [Streamline Icons](https://www.streamlinehq.com/) عبر [Icones](https://icones.js.org/) بموجب رخصة [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
* **أيقونات الواجهة (UI Icons)**: أيقونات واجهة المستخدم مأخوذة من [Lucide](https://lucide.dev/) عبر `lucide-react` بموجب رخصة [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE).
* **الخطوط (Typography)**: خطا `Beiruti` و`IBM Plex Sans Arabic`، و`Amiri` لعناوين متحف «كنوز سوريا» (رخصة SIL OFL 1.1).
* **الخرائط التفاعلية والمتجهة (Maps)**: خرائط «ترانزيت» و«مشوار» وبوصلة القبلة تعتمد على [OpenStreetMap](https://www.openstreetmap.org/) و[CARTO](https://carto.com/) و[MapLibre GL JS](https://maplibre.org/) (رخصة BSD-3-Clause) بموجب رخصة ODbL / Open Data Commons؛ وخرائط «أطلس سوريا» و«المعابر الحدودية» مشتقة من حدود [OCHA COD-AB](https://data.humdata.org/).
* **أطلس سوريا (Atlas datasets)**: البيانات المفتوحة مستمدة من [IOM DTM](https://dtm.iom.int/) (الجولات 2 إلى 20) و[WorldPop](https://www.worldpop.org/) (R2025A) و[WFP](https://www.wfp.org/) و[CHIRPS](https://www.chc.ucsb.edu/data/chirps) و[Open-Meteo](https://open-meteo.com/) (ERA5 والطقس وجودة الهواء الحية).
* **بلدتي اليوم (`/atlas/my-town`)**: العائدون إلى كل بلدة من [IOM DTM](https://dtm.iom.int/)، وأسماء البلدات العربية من [OCHA Populated Places](https://data.humdata.org/dataset/syrian-arab-republic-pop-places) (رخصة CC BY-IGO)، وضوء الليل من [NASA Black Marble](https://doi.org/10.5067/VIIRS/VNP46A3.002).
* **موسوعة «غرس» (Ghars botanical & vegetation data)**: التوثيق العلمي ومؤشرات الغطاء النباتي مستمدة من [POWO / WCVP (Royal Botanic Gardens, Kew)](https://powo.science.kew.org/) و[GBIF](https://www.gbif.org/) و[FAO EcoCrop](https://www.fao.org/) و[FAO GIEWS ASIS](https://www.fao.org/giews/earthobservation/) و[Plants For A Future (PFAF)](https://pfaf.org/) و[World Flora Online (WFO)](https://www.worldfloraonline.org/)، مع صور مرخّصة من [Wikimedia Commons](https://commons.wikimedia.org/) (`CC0` و`Public Domain` و`CC BY` و`CC BY-SA`).
* **خريطة الاتصالات (`/atlas/telecom`)**: سرعات الإنترنت من [Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps](https://github.com/teamookla/ookla-open-data) (رخصة CC BY-NC-SA 4.0، للاستخدام غير التجاري)، والكابلات من تقارير منشورة و[ITU BBmaps](https://bbmaps.itu.int/) و[TeleGeography](https://www.submarinecablemap.com/).
* **قسم «الوظائف» (Jobs)**: مزامنة يومية من بوابات التوظيف الرسمية وموجز [جَرد (jard.chat/jobs)](https://jard.chat/jobs) والمنظمات.
* **خريطة لعبة «جسر» (Jisr)**: مبنية على بيانات [Natural Earth](https://www.naturalearthdata.com/) (في الملك العام، مع تعديلات لأغراض اللعبة) وتُعرض عبر MapLibre GL JS (BSD-3-Clause) وإضافة `mapbox-gl-rtl-text`؛ نص الإشعارات والرخص الكامل محفوظ في `public/licenses/jisr.txt`.
* **صور شخصيات بوصلة سوريا (Compass portraits)**: صور الشخصيات التاريخية والمعاصرة في بوصلة سوريا مأخوذة من [Wikimedia Commons](https://commons.wikimedia.org/) و[Wikipedia](https://wikipedia.org/)، أغلبها في الملكية العامة (Public Domain)، وبعضها بموجب رخص [CC BY](https://creativecommons.org/licenses/by/4.0/) و[CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). القائمة الكاملة بالمصادر والرخص محفوظة في `public/images/compass/figures/credits.json`.
* **صور شهداء الثورة (Martyrs portraits)**: صور صفحة شهداء الثورة قُصّت ووُحّد لونها، وما يُعرف عن مصدر كل صورة ورخصتها مدوّن في [`public/images/martyrs/credits.json`](public/images/martyrs/credits.json). بعضها من [Wikimedia Commons](https://commons.wikimedia.org/) برخص حرة، وبعضها زوّدنا به مساهمون ولا نعرف رخصته، والبقية صور صحفية حقوقها لناشريها. وتُزال أي صورة عند الطلب.
* **«هكذا تحررت» (`/liberation`)**: خطوط السيطرة مستمدة من تاريخ تعديلات [خريطة الحرب السورية في ويكيبيديا](https://en.wikipedia.org/wiki/Module:Syrian_Civil_War_detailed_map) (رخصة [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/))، والتضاريس من [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) على AWS، وحدود الجولان والمنطقة العازلة من [Natural Earth](https://www.naturalearthdata.com/) (في الملك العام)، ومصدر كل سطر من الحكاية مذكور في الصفحة.
* **«كنوز سوريا» (`/museum`)**: صور القطع من [Wikimedia Commons](https://commons.wikimedia.org/) ومن المجموعات المفتوحة للمتاحف، ومع كل قطعة اسم المصوّر والرخصة ورابط الصورة الأصلية ومصدر المعلومة. قُصّت خلفيات بعض الصور وأُزيلت منها مشابك العرض وصُغّر حجمها، وتبقى النسخ المعدّلة تحت رخصة أصلها (CC BY أو CC BY-SA حيث ذُكرت).
* **نص المصحف وخطه (Quran text & font)**: نص مصحف المدينة بخط حفص وخط النسخ العثماني مأخوذ من [مجمع الملك فهد لطباعة المصحف الشريف](https://qurancomplex.gov.sa/) (King Fahd Glorious Quran Printing Complex).
* **علامة نهاية الآية (Ayah marker)**: زخرفة علامة نهاية الآية مأخوذة من مشروع [quranpedia/ayah-markers](https://github.com/quranpedia/ayah-markers) (الملف `015-regular`، عائلة DigitalKhatt عبر [fonts.quran.ws](https://fonts.quran.ws/)).
* **التلاوات والتوقيتات (Recitations & timings)**: التلاوات الصوتية لكل سورة، وتوقيتات الآيات والكلمات والحروف مقدَّمة عبر [واجهة MP3Quran v4](https://mp3quran.net/) (ملفات الصوت من `cdn.mp3quran.net`)، مع [EveryAyah](https://everyayah.com/) مصدراً احتياطياً للتلاوة لكل آية.
* **مواقيت الصلاة (Prayer times)**: الحسابات مقدمة عبر [Aladhan API](https://aladhan.com/prayer-times-api).
* **أذكار الصباح والمساء (Morning & Evening Adhkar)**: قاعدة بيانات الأذكار مأخوذة من مشروع [Seen-Arabic/Morning-And-Evening-Adhkar-DB](https://github.com/Seen-Arabic/Morning-And-Evening-Adhkar-DB) (رخصة MIT)، المستندة إلى كتاب «حصن المسلم» للشيخ سعيد بن علي بن وهف القحطاني.
* **أحاديث الشام (Hadiths on al-Sham)**: نصوص الأحاديث وأحكام المحدّثين عليها وتخريجها من [الموسوعة الحديثية](https://dorar.net/hadith) في موقع الدرر السنية، ومع كل حديث رابطه فيها.
* **الانحراف المغناطيسي لبوصلة القبلة (Qibla magnetic declination)**: الحساب المحلي للانحراف المغناطيسي يعتمد على مكتبة `geomagnetism` (رخصة Apache-2.0 في `public/licenses/geomagnetism.txt`) وفق نموذج المجال المغناطيسي العالمي NOAA WMM2025.
* **فكّ رموز QR في «أمان» (Aman QR scanner)**: يستخدم المتصفح واجهة `BarcodeDetector` الأصلية عند توفرها مع مكتبة `jsQR` احتياطياً لفكّ الرموز محلياً داخل الجهاز (رخصة Apache-2.0 في `public/licenses/jsqr.txt`).
* **الطقس (Weather)**: البيانات مقدمة من [Open-Meteo](https://open-meteo.com/) و[OpenWeatherMap](https://openweathermap.org/).
* **تحديد الموقع التقريبي (Geolocation)**: خدمة [ipwho.is](https://ipwho.is/).
