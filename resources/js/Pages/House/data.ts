import type { DirectoryFacet } from '@/Components/directory/useDirectory';
import { formatArabicCount } from '@/Lib/arabicCount';
import { HouseRow, PROVINCES, CANDIDATES_SHEET, WINNERS_SHEET, PRESIDENTIAL_SHEET, Mode } from './types';

function csvUrlFor(sheet: { file: string }) {
    return sheet.file;
}

function parseNumeric(value: any): number {
    if (typeof value === 'number') return value;
    const str = String(value || '');
    const m = str.match(/-?\d+(?:[\.,]\d+)?/);
    if (!m) return 0;
    return Number(m[0].replace(',', '.')) || 0;
}

function stripArabicDiacritics(str: string): string {
    return (str || '').replace(/[\u064B-\u0652\u0670\u0640]/g, '');
}

function normalizeString(str: string): string {
    let s = String(str || '');
    s = stripArabicDiacritics(s);
    s = s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    s = s.toLowerCase().trim();
    return s;
}

function normalizeSex(value: string): string {
    const v = normalizeString(value);
    if (v === 'ذكر') return 'ذكر';
    if (v === 'انثى' || v === 'انثي' || v === 'مؤنث') return 'أنثى';
    return '';
}

function computeAge(row: Record<string, string>): number | null {
    const by = parseNumeric(row['BirthYear'] || row['سنة الميلاد'] || row['سنة_الميلاد']);
    if (by > 1900 && by < 2100) {
        const nowYear = new Date().getFullYear();
        const computed = Math.max(0, Math.min(120, nowYear - Math.round(by)));
        return computed > 0 ? computed : null;
    }
    const ageRaw = row['Age'] || row['Age 2025'] || row['العمر'] || row['السن'];
    const ageNum = parseNumeric(ageRaw);
    if (ageNum > 0 && ageNum <= 120) {
        return Math.round(ageNum);
    }
    return null;
}

function ageToGroup(age: number | null): string {
    if (age === null) return '';
    if (age < 30) return 'lt30';
    if (age < 40) return '30s';
    if (age < 50) return '40s';
    if (age < 60) return '50s';
    return '60p';
}

function parseCSVRow(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    let i = 0;

    while (i < line.length) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i += 2;
            } else {
                inQuotes = !inQuotes;
                i++;
            }
        } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
            i++;
        } else {
            current += char;
            i++;
        }
    }
    result.push(current.trim());
    return result;
}

function parseCSVToObjects(csvText: string): HouseRow[] {
    const lines = csvText.split(/\r\n|\n/).filter(line => line.trim());
    if (lines.length < 2) return [];

    const headers = parseCSVRow(lines[0]);
    const normalizedHeaders = headers.map(h => h.trim());

    const data: HouseRow[] = [];
    // Only map known appeal column names
    const appealKeys = ['حالة الطعن', 'AppealStatus'];

    for (let i = 1; i < lines.length; i++) {
        const values = parseCSVRow(lines[i]);
        if (values.length < 2) continue;

        const obj: any = {};
        normalizedHeaders.forEach((header, index) => {
            obj[header] = index < values.length ? values[index] : '';
        });

        const appealKey = appealKeys.find(k => obj[k]) || '';

        const sexNorm = normalizeSex(obj['Sex'] || obj['الجنس']);
        const ageNum = computeAge(obj);

        const row: HouseRow = {
            ...obj,
            __nameNorm: normalizeString(obj['Name'] || obj['الاسم']),
            __placeNorm: normalizeString(obj['Place'] || obj['المكان']),
            __sexNorm: sexNorm,
            // computeAge returns null when the sheet has neither a valid age nor a birth year.
            __ageGroup: ageToGroup(ageNum),
            __appealStatus: String(obj[appealKey] || '').trim(),
            'Age': ageNum !== null ? String(ageNum) : ''
        };

        if (!row.__nameNorm && !row.__placeNorm) continue;

        data.push(row);
    }

    return data;
}

const AGE_GROUPS = [
    { value: 'lt30', label: 'أقل من 30' },
    { value: '30s', label: '30-39' },
    { value: '40s', label: '40-49' },
    { value: '50s', label: '50-59' },
    { value: '60p', label: '+60' },
];

export const memberCount = (count: number): string =>
    formatArabicCount(count, { one: 'عضو واحد', two: 'عضوان', few: 'أعضاء', many: 'عضواً', hundred: 'عضو' });

export const isWinnerRow = (row: HouseRow): boolean => (row['النتيجة'] || row['Result'] || '').trim() === 'فائز';

/** One facet per select, and only the selects the tab shows: a filter left over from another tab must not hide rows. */
export function archiveFacets(mode: Mode): DirectoryFacet<HouseRow>[] {
    const facets: DirectoryFacet<HouseRow>[] = [
        { key: 'sex', label: 'الجنس', options: [{ value: 'ذكر', label: 'ذكر' }, { value: 'أنثى', label: 'أنثى' }], valueOf: (row) => row.__sexNorm },
        { key: 'age', label: 'العمر', options: AGE_GROUPS, valueOf: (row) => row.__ageGroup },
    ];
    if (mode === 'voters') facets.push({ key: 'appeal', label: 'حالة الطعن', options: [{ value: 'appealed', label: 'مطعون' }, { value: 'notAppealed', label: 'سليم' }], valueOf: (row) => row.__appealStatus === 'مطعون' ? 'appealed' : 'notAppealed' });
    if (mode === 'candidates') facets.push({ key: 'result', label: 'النتيجة', options: [{ value: 'winner', label: 'فائز' }, { value: 'notWinner', label: 'غير فائز' }], valueOf: (row) => isWinnerRow(row) ? 'winner' : 'notWinner' });
    if (mode === 'winners') facets.push({ key: 'district', label: 'الدائرة الانتخابية', options: [], valueOf: (row) => (row['Electoral District (الدائرة الانتخابية)'] || '').trim() });
    return facets;
}

export async function fetchHouseData(mode: Mode, provinceKey: string = 'damascus', signal?: AbortSignal): Promise<{ rows: HouseRow[], headers: string[] }> {
    try {
        let url;
        if (mode === 'winners') {
            url = csvUrlFor(WINNERS_SHEET);
        } else if (mode === 'candidates') {
            url = csvUrlFor(CANDIDATES_SHEET);
        } else if (mode === 'presidential') {
            url = csvUrlFor(PRESIDENTIAL_SHEET);
        } else {
            const province = PROVINCES.find(p => p.key === provinceKey) || PROVINCES[4]; // Default to Damascus
            url = csvUrlFor(province);
        }

        const timeout = AbortSignal.timeout(10000);
        const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const text = await res.text();
        if (text.includes('<!DOCTYPE html>')) {
            // Handle redirect/error HTML response
            console.error('Received HTML instead of CSV');
            return { rows: [], headers: [] };
        }

        const rows = parseCSVToObjects(text);
        // Header check: a renamed sheet (BOM/extra column) must not silently
        // produce wrong filters/charts — require at least a name-like column.
        const headers = rows.length > 0
            ? Object.keys(rows[0]).filter(k => !k.startsWith('__'))
            : [];
        const hasName = headers.some(h => ['Name', 'الاسم', 'name'].includes(h.trim()));
        if (rows.length > 0 && !hasName) {
            console.error('House CSV missing name header:', headers);
            return { rows: [], headers: [] };
        }

        return { rows, headers };
    } catch (error) {
        console.error('Error fetching house data:', error);
        return { rows: [], headers: [] };
    }
}
