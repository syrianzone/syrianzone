import { formatArabicCount } from '@/Lib/arabicCount';
import { isExpectedDate, variableHolidays, type VariableHolidayId } from './variableHolidays';

export interface Holiday {
    nameAr: string;
    date: Date;
    description: string;
    isNew?: boolean;
    /** Computed ahead of the moon sighting: the announced day can differ by one. */
    isExpected?: boolean;
}

const VARIABLE_HOLIDAYS: Array<{ id: VariableHolidayId; nameAr: string; description: string }> = [
    { id: 'eid-fitr', nameAr: 'عيد الفطر السعيد', description: 'عطلة عيد الفطر السعيد (3 أيام).' },
    { id: 'eid-adha', nameAr: 'عيد الأضحى المبارك', description: 'عطلة عيد الأضحى المبارك (4 أيام).' },
    { id: 'hijri-new-year', nameAr: 'رأس السنة الهجرية', description: 'رأس السنة الهجرية الجديدة.' },
    { id: 'mawlid', nameAr: 'المولد النبوي الشريف', description: 'ذكرى المولد النبوي الشريف.' },
    { id: 'western-easter', nameAr: 'عيد الفصح المجيد (غربي)', description: 'عيد الفصح المجيد (التقويم الغربي).' },
    { id: 'eastern-easter', nameAr: 'عيد الفصح المجيد (شرقي)', description: 'عيد الفصح المجيد (التقويم الشرقي).' },
];

// Fixed national holidays (Decree 188 of 2025, and Decree 13 of 2026 for Nowruz)
// + the variable (lunar/Easter) ones (reviewed or computed).
export function holidaysForYear(year: number): Holiday[] {
    const list: Holiday[] = [
        { nameAr: 'رأس السنة الميلادية', date: new Date(year, 0, 1), description: 'بداية العام الميلادي الجديد' },
        { nameAr: 'عيد الثورة السورية', date: new Date(year, 2, 18), description: 'ذكرى انطلاق الثورة السورية عام 2011، اعتمد كعيد وطني رسمي بموجب المرسوم 188 لعام 2025.', isNew: true },
        { nameAr: 'عيد النوروز', date: new Date(year, 2, 21), description: 'عيد وطني للربيع والتآخي، اعتمد كعطلة رسمية بموجب المرسوم 13 لعام 2026.', isNew: true },
        { nameAr: 'عيد الأم', date: new Date(year, 2, 21), description: 'تكريم للأم ودورها في المجتمع.' },
        { nameAr: 'عيد الجلاء', date: new Date(year, 3, 17), description: 'ذكرى جلاء آخر جندي فرنسي عن الأراضي السورية عام 1946.' },
        { nameAr: 'عيد العمال العالمي', date: new Date(year, 4, 1), description: 'تكريم للعمال وجهودهم.' },
        { nameAr: 'عيد التحرير الوطني', date: new Date(year, 11, 8), description: 'العيد الوطني الجديد المعتمد بموجب المرسوم 188 لعام 2025 احتفاءً بسقوط الاستبداد عام 2024.', isNew: true },
        { nameAr: 'عيد الميلاد المجيد', date: new Date(year, 11, 25), description: 'ذكرى ميلاد السيد المسيح عليه السلام.' },
    ];

    // Reviewed dates where the table has the year, computed ones past it.
    const vars = variableHolidays(year);
    for (const { id, nameAr, description } of VARIABLE_HOLIDAYS) {
        for (const at of vars[id] ?? []) {
            list.push({ nameAr, date: new Date(year, at.month - 1, at.day), description, isExpected: isExpectedDate(year, id) });
        }
    }

    return list.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Whole calendar days between two local midnights (rounded: a summer-time day has 23 or 25 hours). */
export function daysUntil(date: Date, today: Date): number {
    return Math.round((date.getTime() - today.getTime()) / 86_400_000);
}

/** The next holiday on or after `today`; holidays that share its day are named together. */
export function nextHolidayFrom(today: Date): Holiday & { daysLeft: number } {
    const year = today.getFullYear();
    const upcoming = [...holidaysForYear(year), ...holidaysForYear(year + 1)].filter((h) => h.date >= today);
    const same = upcoming.filter((h) => h.date.getTime() === upcoming[0].date.getTime());
    return {
        ...same[0],
        nameAr: same.map((h) => h.nameAr).join(' و'),
        description: same.map((h) => h.description).join(' '),
        isExpected: same.some((h) => h.isExpected),
        daysLeft: daysUntil(same[0].date, today),
    };
}

export function daysLeftLabel(days: number): string {
    return formatArabicCount(days, { one: 'يوم واحد', two: 'يومان', few: 'أيام', many: 'يوماً', hundred: 'يوم' });
}
