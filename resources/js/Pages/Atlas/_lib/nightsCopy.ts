/**
 * Reader-facing Arabic for `/atlas/nights`.
 *
 * This is the one place to fix language. Three words in the data model mislead
 * Arabic readers on a page about electricity, so they are banned here:
 *   - «الشبكة» reads as the power grid, not a data grid;
 *   - «الإشعاع» reads as radiation, not night light;
 *   - «خلية» reads as a biological or prison cell.
 * Say «الخريطة / البيانات المخزّنة», «شدة الضوء», and «المربّع» instead.
 *
 * `nightsCopy.test.ts` scans this file for those terms. The methodology
 * disclosure (`nightsMethodology.ts`) is the only place allowed to define them
 * once, because it has to name what the source products contain.
 */
export function fillNightsCopy(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

export const nightsCopy = {
  // Scope and header
  pageLead: 'أين السماء مظلمة بما يكفي للتصوير، وكيف تغيّر ضوء سوريا ليلًا منذ 2012.',
  scopeLabel: 'نطاق الخريطة',
  scopeAll: 'كل سوريا',
  scopeGovernorate: 'محافظة {place}',
  seriesGroup: 'سجلات الأقمار الصناعية',
  seriesUnavailable: 'السجل المطلوب غير متاح. يُعرض سجل Suomi NPP.',
  monthUnavailable: 'الشهر المطلوب غير متاح في هذا السجل. يُعرض أحدث شهر متاح.',
  noMonths: 'لا توجد أشهر متاحة',

  // Mode tabs
  modeGroup: 'طريقة العرض',
  modeSky: 'السماء المظلمة',
  modeLight: 'الضوء عبر الزمن',
  modeChange: 'مقارنة شهرين',
  recurrenceTitle: 'أين يتكرّر الضوء؟',

  // Comparison
  comparisonGroup: 'طريقة عرض المقارنة',
  compareSwipe: 'مقارنة التاريخين',
  compareChange: 'أين تغيّرت الإضاءة؟',
  referenceDate: 'تاريخ البداية',
  selectedDate: 'تاريخ النهاية',
  swapMonths: 'تبديل التاريخين',
  splitLabel: 'موضع الفاصل بين التاريخين',
  splitValueText: 'تاريخ البداية {split}%، تاريخ النهاية {rest}%',
  compareSample: 'قارن {from} بـ{to}',
  changeNoData: 'لا تتوفر مقارنة من دون بيانات صالحة للتاريخين.',
  changePlaceSummary: 'في محافظة {place}: أُضيء {lit} مربّعًا، وانطفأ {dark} مربّعًا.',
  changePlaceNone: 'في محافظة {place}، لم يتغيّر شيء بين التاريخين.',
  changeUncertain: 'مربّعات قريبة من العتبة لم تُحسم: {count}',
  changeCommon: 'قارنّا {common} من {total} مربّعًا.',
  changeNoneCommon: 'تعذّرت المقارنة لعدم وجود مربّعات لها بيانات في التاريخين.',
  changeExactNote: 'رقم دقيق من متوسط كل مربّع قبل تخزينه.',
  changeApproxNote: 'مقارنة تقديرية من البيانات المخزّنة؛ قد لا تُحسم المربّعات القريبة من العتبة.',
  changeMeaning: 'تصف هذه الأعداد ما بقي مضيئًا، وما أُضيء، وما انطفأ بين التاريخين.',
  thresholdLine: 'نعدّ المكان مضيئًا عند {threshold} {units} فأكثر',
  classAOnly: 'مضيء في {date} فقط',
  classBOnly: 'مضيء في {date} فقط',
  classBoth: 'مضيء في التاريخين',
  classNeither: 'مظلم في التاريخين',
  classUncertain: 'غير محسوم',
  classMissing: 'لا بيانات',

  // Month readout
  pairHeading: '{from} و{to}',
  readoutLabel: 'متوسط شدة الضوء',
  readoutScopeAll: 'في كل سوريا',
  readoutScopePlace: 'محافظة {place}',
  readoutUnitNote: 'ليلًا',
  litShare: 'نسبة المربّعات المضيئة',
  litRule: 'نعدّ المربّع مضيئًا عند {threshold} {units} فأكثر',
  notHours: 'يقيس القمر الصناعي الضوء الموجود ليلًا. لا تُظهر الخريطة عدد ساعات وصول الكهرباء إلى المنازل.',
  notArea: 'النسبة حصّة من عدد المربّعات، لا من المساحة.',
  yoyUp: 'ارتفع {percent}% عن {month}',
  yoyDown: 'انخفض {percent}% عن {month}',
  yoyFlat: 'بلا تغيّر يُذكر عن {month}',
  yoyNoData: 'لا تتوفر قراءة سنوية للمقارنة.',
  readoutDetails: 'تفاصيل الشهر',
  maxLabel: 'أشدّ نقطة',
  coverageLabel: 'المربّعات المتوفر لها بيانات',
  coverageOf: '{valid} من {total} مربّعًا',
  coverageRegional: '{valid} / {total}',
  coverageDifference: 'اختلاف المربّعات المتوفّر لها بيانات',

  // Recurrence
  recurrenceHeadline: 'في {count} مربّعًا، بلغت الإضاءة العتبة في كل {month} {span}.',
  recurrenceSpan: 'من {from} إلى {to}',
  recurrenceYearsAvailable: 'السنوات المتوفرة {available} من {total}',
  recurrenceExactNote: 'رقم دقيق من متوسط كل مربّع قبل تخزينه.',
  recurrenceApproxNote: 'تقدير من البيانات المخزّنة.',
  recurrenceCaveat: 'تشمل البيانات قياسات ضعيفة الجودة وفجوات عُوّضت. لا تثبت هذه القراءات استمرار الإضاءة ولا عدد ساعات الكهرباء.',
  recurrenceMonthLabel: 'الشهر عبر السنوات',
  recurrenceExit: 'العودة إلى شهر واحد',
  recurrenceNoCounts: 'لا تتوفر أعداد المربّعات من دون بيانات صالحة.',
  recurrenceLegendHead: 'عدد سنوات بلوغ العتبة',
  recurrenceLegendCells: 'المربّعات',
  recurrenceLegendNote: 'النقاط تعني أنّ القرب من العتبة يترك احتمال فئتين. الخطوط المائلة تعني غياب قراءة.',
  recurrenceIsolate: 'إبراز فئة {label}',
  recurrenceLegendNoteExact: 'الخطوط المائلة تعني غياب قراءة.',
  recurrenceTableLabel: 'فئات تكرار الضوء وأعداد المربّعات',

  // Map chrome
  mapLabel: 'خريطة شدة الضوء الليلية في سوريا',
  mapDetailLabel: 'خريطة التفاصيل. استخدم الأسهم للتحريك بعد التكبير.',
  zoomGroup: 'تكبير خريطة التفاصيل وتحريكها',
  zoomIn: 'تكبير',
  zoomOut: 'تصغير',
  zoomReset: 'إعادة ضبط التكبير',
  legendTitle: 'شدة الضوء',
  legendScaleNote: 'المقياس ثابت لكل الأشهر',
  legendNone: 'لا بيانات',
  explore: 'سجل مكان محدد',
  exploreEnd: 'إنهاء القراءة',
  detailFine: 'عرض أدق',
  detailCancel: 'إلغاء التنزيل',
  detailRetry: 'أعد التنزيل',
  detailBack: 'عرض الخريطة العامة',
  detailLoading: 'الخريطة العامة معروضة. جارٍ تنزيل التفاصيل…',
  detailError: 'تعذّر تحميل التفاصيل. الخريطة العامة معروضة.',
  detailActive: 'تفاصيل المصدر · 15 ثانية قوسية',
  detailReturned: 'الخريطة العامة معروضة.',
  inspectNote: 'استكشاف المربّعات يستخدم الخريطة العامة.',
  loadingMonths: 'جارٍ تحميل بيانات الأشهر…',
  retry: 'إعادة المحاولة',
  mapErrorFetch: 'تعذّر تحميل بيانات الإضاءة.',
  mapErrorDecode: 'تعذّرت قراءة بيانات الإضاءة.',
  mapErrorRender: 'تعذّر رسم الخريطة.',
  mapErrorPlace: 'تعذّر تحميل نطاق الخريطة.',
  mapErrorPair: 'تعذّرت مطابقة المربّعات بين التاريخين.',
  playbackMonth: '{month}',
  playbackProgress: 'تقدّم التشغيل: {percent}%',

  // Hover tooltip
  hoverGovernorate: 'محافظة {place}',
  hoverNoData: 'لا بيانات هنا',
  hoverDelta: '{delta}% عن {month}',

  // Top places rail
  topTitle: 'أشدّ المحافظات ضوءًا',
  topHint: 'اختر محافظة لقراءتها على الخريطة.',

  // Quality
  qualityOpen: 'ما جودة الصورة؟',
  qualityPauseNote: 'أوقف التشغيل لعرض جودة الصورة.',
  qualityLoading: 'جارٍ تحميل بيانات جودة الصورة…',
  qualityUnavailable: 'بيانات جودة الصورة غير متاحة لهذا الشهر.',
  qualityGood: 'جيدة',
  qualityPoor: 'ضعيفة',
  qualityPrior: 'من رصد سابق',
  qualityMissing: 'مفقودة',
  qualityUnknown: 'رمز جودة غير معروف',
  qualityNoSamples: 'لا توجد عيّنات مقبولة في هذا النطاق.',
  qualityAccepted: 'محسوبة من {count} عيّنة مقبولة.',
  qualityExplain: 'الجودة الجيدة أكثر من 3 عمليات رصد، والضعيفة 3 أو أقل.',
  qualityPriorNote: 'استُكملت بعض القيم من رصد سابق.',
  qualityObservations: 'في كل سوريا، وسيط عدد عمليات الرصد لكل عيّنة {median}، من {eligible} عيّنة لها عدد مسجّل.',
  qualityStability: 'وسيط تقلّب القراءة عبر الزمن {value} {units}، من {eligible} عيّنة لها قيمة مسجّلة.',
  qualityNoneGood: 'مربّعات لها عيّنات مقبولة بلا رصد جيد: {count}',
  qualityMark: 'أبرِز المربّعات بلا رصد جيد',
  qualityMarked: 'الإطار المتقطّع يحدّد المربّعات التي لا رصد جيد فيها.',
  qualityTableLabel: 'أعداد عيّنات الجودة حسب المحافظة',
  qualityGovernorate: 'المحافظة',

  // Place note / inspection
  placeMethodExact: 'محسوب من متوسطات المربّعات قبل تخزينها',
  placeMethodApprox: 'تقدير من البيانات المخزّنة',
  placeDamascus: 'تمثّل دمشق {count} مربّعًا فقط في هذه الخريطة. لا يمكن تمييز الأحياء.',
  placeCells: '{count} مربّعًا في هذه الخريطة',
  placeLoading: 'جارٍ تحميل بيانات محافظة {place}…',
  placeAll: 'كل سوريا',
  placeAtlasLink: 'المحافظة في أطلس سوريا',
  placeNoReadings: 'لا تتوفر قراءات لبعض الأشهر في هذه المحافظة.',
  scopeAllShort: 'كل سوريا',
  readingSummaryNoData: '{label}، لا تتوفر قراءة.',
  readingSummary: '{label}، متوسط شدة الضوء {mean} {units}، ونسبة المربّعات المضيئة {lit}.',

  // Status notes shown when temporary actions return to the ordinary map
  noteMonthOverview: 'عُدت إلى الخريطة العامة عند تغيير الشهر.',
  noteRecurrenceOverview: 'يستخدم عرض التكرار الخريطة العامة.',
  notePlaybackOverview: 'يستخدم التشغيل الخريطة العامة.',
  noteCompareOverview: 'تستخدم المقارنة الخريطة العامة للشهرين.',
  noteCsvOverview: 'يستخدم ملف البيانات القراءات من الخريطة العامة.',
  noteOverview: 'الخريطة العامة معروضة.',
  noteCompareSame: 'أُنهِيت المقارنة لأن تاريخ النهاية يطابق تاريخ البداية.',
  detailSize: '{count} ك.ب',

  // Cell inspection
  cellTitle: 'سجل الضوء في المكان',
  cellApprox: 'قراءات تقديرية · {units}',
  cellOutside: 'خارج فترة السجل',
  cellGap: 'الشهر غير متاح',
  cellCalendarLabel: 'تقويم القراءات الشهرية للمربّع',
  cellMonth: 'الشهر',
  cellMeanNote: 'متوسط الضوء في هذا المربّع. قد يضمّ المربّع أجزاءً من المدينة والمناطق المحيطة.',
  cellNear: 'نحو 4 كم',
  cellPickAnchor: 'اختر مكانًا على الخريطة',
  cellSelected: 'المربّع المحدّد على الخريطة',
  cellMoveGroup: 'تحريك المربّع',
  cellMoveNorth: 'حرّك المربّع شمالًا',
  cellMoveEast: 'حرّك المربّع شرقًا',
  cellMoveSouth: 'حرّك المربّع جنوبًا',
  cellMoveWest: 'حرّك المربّع غربًا',
  cellReferenceYear: 'السنة للمقارنة',
  cellChooseYear: 'اختر سنة',
  cellCompare: 'قارن هذا الشهر بسنة أخرى',
  cellCompareNote: 'تشمل المقارنة المربّعات داخل سوريا كلها.',
  cellLabelNear: 'مربّع قرب {place}',
  cellLabelCoord: 'مربّع عند {lat}° شمالًا، {lon}° شرقًا',
  cellReadingSummary: '{label}، {date}، {value}',
  cellValueZero: '0',
  cellValueBelowFloor: 'نحو {value} (أقل من {min}، حدّ المقياس)',
  cellValueNear: 'نحو {value}',
  cellValueMissing: 'لا بيانات هنا',
  cellNorth: 'شمالًا',
  cellEast: 'شرقًا',
  cellSouth: 'جنوبًا',
  cellWest: 'غربًا',
  cellReadingAria: '{date}، {value}',

  // Timeline
  timelinePlay: 'تشغيل',
  timelinePause: 'إيقاف مؤقت',
  timelinePrev: 'الشهر السابق',
  timelineNext: 'الشهر التالي',
  timelineYear: 'السنة',
  timelineChartTitle: 'متوسط شدة الضوء عبر الزمن',
  timelineSliderLabel: 'الشهر',
  timelineSliderLabelCompare: 'تاريخ النهاية على المخطط',

  // Years gallery
  yearsToggle: '{month} عبر السنوات',
  yearsBack: 'العودة إلى الخريطة',
  yearsUnavailable: 'الشهر غير متاح',
  yearsApprox: 'تقدير من البيانات المخزّنة. تُترك القراءات غير المتاحة فارغة.',
  yearsFailed: 'تعذّر رسم بعض الخرائط المصغّرة.',
  yearsCurrent: 'الشهر الحالي',
  yearsBase: 'تاريخ البداية',
  yearsOpen: 'افتح هذا الشهر',
  yearsMean: 'متوسط شدة الضوء',

  // Tables and source
  dataMonths: 'بيانات الأشهر',
  dataGovNote: 'محافظة {place}. «تقريبي» يعني قراءة محسوبة من البيانات المخزّنة. تُترك القراءات غير المتاحة فارغة.',
  downloadCsv: 'تنزيل بيانات الأشهر',
  monthsTableLabel: 'جدول بيانات الأشهر',
  colMonth: 'الشهر',
  colMean: 'متوسط شدة الضوء',
  colLit: 'المربّعات المضيئة',
  colMax: 'أشدّ نقطة',
  colCoverage: 'المربّعات المتوفر لها بيانات',
  approximate: 'تقريبي',
  sourceTitle: 'المصدر والمنهجية',
  sourceReport: 'تنزيل تقرير إصدار البيانات',
  sourceSatellite: 'القمر الصناعي',
  sourceInstrument: 'أداة الرصد',

  // Links
  copyLink: 'نسخ الرابط',
  copyMapLink: 'نسخ رابط الخريطة',

  // Dark sky
  skyMapLabel: 'خريطة ظلمة السماء في سوريا. استخدم الأسهم لاختيار مكان.',
  skyLoading: 'جارٍ تحميل خريطة السماء…',
  skyError: 'تعذّر تحميل خريطة السماء.',
  skyPickTitle: 'أين السماء مظلمة؟',
  skyPickHint: 'اضغط على الخريطة أو استخدم موقعك لتعرف حال السماء هناك.',
  skySyria: 'سوريا',
  skyNational: '{percent}% من مساحة {area} سماؤها مظلمة وتصلح لتصوير درب التبانة.',
  skyLocate: 'استخدم موقعي',
  skyLocating: 'جارٍ تحديد الموقع…',
  skyLocateOutside: 'موقعك خارج حدود الخريطة. اختر مكانًا داخل سوريا.',
  skyClear: 'إلغاء الاختيار',
  skyMyPlace: 'موقعك',
  skyNear: 'قرب {place}',
  skyRatioLow: 'الوهج الصناعي أقل من {percent}% من سطوع السماء الطبيعي.',
  skyRatioPercent: 'الوهج الصناعي يعادل {percent}% من سطوع السماء الطبيعي.',
  skyRatioTimes: 'الوهج الصناعي أسطع من السماء الطبيعية {times} مرة.',
  skyCityMost: 'أكثر الوهج من {city} نفسها.',
  skyCityHere: 'أقوى وهج من {city} نفسها.',
  skyCityAway: 'أقوى وهج من {city}، {direction}، على بعد {km} كم.',
  skyOtherHere: 'أقوى وهج من أضواء قريبة جدًا من هذا المكان.',
  skyOtherAway: 'أقوى وهج من موقع مضاء لا نعرف اسمه، {direction}، على بعد {km} كم. قد يكون بلدة أو حقل نفط أو غاز.',
  skySourceNone: 'الوهج موزّع على مصادر كثيرة، ولا يغلب فيه مصدر واحد.',
  skyLegendTitle: 'درجات السماء',
  skyLegendShare: 'النسبة من مساحة {area}',
  skyClassPristine: 'مظلمة جدًا',
  skyClassDark: 'مظلمة',
  skyClassFair: 'متوسطة',
  skyClassBright: 'مضاءة',
  skyClassCity: 'سماء مدينة',
  skyMeansPristine: 'لا أثر يُذكر للأضواء. الأنسب لتصوير درب التبانة.',
  skyMeansDark: 'وهج خفيف قرب الأفق. مناسبة لتصوير درب التبانة.',
  skyMeansFair: 'درب التبانة مرئي، لكن الوهج يخفي أجزاءه الخافتة.',
  skyMeansBright: 'درب التبانة باهت. جرّب القمر والكواكب.',
  skyMeansCity: 'درب التبانة لا يُرى. يبقى القمر والكواكب وألمع النجوم.',

  // Dark sky: the chosen night
  skyNightTitle: 'القمر والعتمة',
  skyNightDate: 'الليلة',
  skyNightPlace: 'بتوقيت سوريا، {place}',
  skyMoonLit: '{phase}، مضاء {percent}%',
  skyMoonless: 'عتمة بلا قمر',
  skyMoonlessNone: 'القمر فوق الأفق طوال العتمة هذه الليلة.',
  skyWindow: 'من {from} إلى {to}',
  skyNewMoon: 'المحاق القادم: {date}. الليالي القريبة منه هي الأنسب.',

  // Dark sky: places
  skyPlacesTitle: 'أماكن للتصوير، من الأكثر ظلمة',
  skyPlacesSource: 'من أماكن مشوار المنشورة: التاريخية والطبيعية والإطلالات.',
  skyPlacesLoading: 'جارٍ تحميل الأماكن…',
  skyPlacesError: 'تعذّر تحميل الأماكن.',
  skyPlacesEmpty: 'لا توجد أماكن منشورة هنا بعد.',
  skyPlacesAdd: 'أضف مكانًا في مشوار',
  skyPlacesMore: 'عرض المزيد ({count})',
  skyPlaceOpen: 'صفحة المكان',
  skySafetyShort: 'قد توجد ألغام في المنطقة.',
  skySafetyLink: 'اقرأ التحذير قبل أن تذهب',
  skySafetyTitle: 'قبل أن تخرج ليلًا',
  skySafety: 'ما زالت الألغام ومخلّفات الحرب في البادية وأرياف كثيرة. لا تغادر الطرق المستخدمة، واسأل أهل المنطقة، وتأكد أن الدخول مسموح. الخريطة لا تعرف إن كان المكان آمنًا.',

  // Dark sky: method
  skyMethodTitle: 'كيف حُسبت ظلمة السماء؟',
  skyMethodInput: 'أخذنا القيمة الوسطى لضوء كل نقطة بين {from} و{to} من بيانات NASA Black Marble، داخل سوريا وفي الدول المجاورة.',
  skyMethodModel: 'ثم جمعنا أثر الأضواء حتى 300 كم حول كل مكان، وكلما بعد الضوء قلّ أثره. أهملنا الضوء الأضعف من 0.5 كما تفعل الدراسة. المعادلة وحدود الدرجات من دراسة',
  skyMethodSplit: 'قسمنا الدرجة الأفضل في الدراسة إلى «مظلمة جدًا» و«مظلمة».',
  skyMethodLimits: 'هذا تقدير لليلة صافية قليلة الغبار، ولم نقارنه بقياسات من الأرض في سوريا. لا يحسب الجبال التي تحجب الوهج، ولا الأضواء القريبة منك مباشرة. ولا تشمل البيانات أضواء تبعد أكثر من 255 كم جنوب درعا تقريبًا.',

  // More data
  moreTitle: 'بيانات أكثر',

  // Comparison readout details
  pairMethod: 'طريقة الحساب',
  diffLabel: 'الفرق:',
  percentagePoint: 'نقطة مئوية',
  differentFootprintsNote: 'قد تختلف المربّعات المتوفّر لها بيانات بين التاريخين. تغطي أرقام كل تاريخ المربّعات التي تتوفّر فيها بياناته.',
} as const;

const BANNED = ['الشبكة', 'الإشعاع', 'إشعاع', 'خلية', 'خلايا', 'KiB', 'المرجعي', 'المختار', 'التغطية', 'أعلى قيمة'];

export function bannedTermsIn(text: string) {
  return BANNED.filter((term) => text.includes(term));
}
