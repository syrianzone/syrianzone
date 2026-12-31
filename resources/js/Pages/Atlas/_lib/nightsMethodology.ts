/**
 * The methodology disclosure is the one place allowed to name the source grid
 * and radiance products directly, because it has to explain what the stored
 * fields are. Reader-facing labels and readings live in `nightsCopy.ts`.
 */
export const nightsMethodology = {
  resolutionLead: 'دقة المصدر {resolution}. تُعرض البيانات في مربّعات تقارب',
  resolutionRest: 'تحسب نسبة التغطية المربّعات التي تضم عيّنات مقبولة بأعلام الجودة 0 و1 و2، بما فيها العيّنات ضعيفة الجودة والمعبّأة فجواتيًا. تُحسب نسبة المربّعات المضيئة من المربّعات ذات البيانات المقبولة، وتُعطى كل مربّع الوزن نفسه.',
  detailNote: ' تعرض التفاصيل عيّنات شبكة المصدر في أشهر مختارة للسياق البصري. لا تمثّل هذه العيّنات دقة على مستوى الشارع. ',
  regionalNote: 'تُحسب أرقام المحافظات قبل الترميز عندما تتوفر متوسطات المربّعات الأصلية. وعند استخدام قيم البيانات المخزّنة، يحسب الحد الأدنى لنسبة الإضاءة المربّعات التي بلغت العتبة يقينًا، ويضيف الحد الأعلى المربّعات التي لا تسمح دقّة التخزين بحسم موقعها من العتبة.',
  scaleLead: 'المقياس اللوني لوغاريتمي وثابت بين',
  scaleTail: 'لجميع الأشهر. المصدر VIIRS/DNB دون دمج مع بيانات DMSP.',
} as const;
