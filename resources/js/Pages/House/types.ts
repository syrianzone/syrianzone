import { governorateByAnyName } from '@/Domain/geography/governorates';

export interface HouseRow {
    Name: string;
    BirthYear: string;
    __nameNorm: string;
    __placeNorm: string;
    __sexNorm: string;
    __ageGroup: string;
    __appealStatus: string;
    [key: string]: string;
}

export type Mode = 'voters' | 'candidates' | 'winners' | 'presidential';

// Static historical CSV snapshots committed under public/data/house/<key>.csv
// (originally exported from the 2025/2026 electoral archive spreadsheet).
// Keys are spellings that resources/data/governorates.json knows.
const PROVINCE_KEYS = [
    'all',
    'qunaitra',
    'idlib',
    'hama',
    'damascus',
    'rural-damascus',
    'daraa',
    'latakia',
    'tartus',
    'homs',
    'aleppo',
    'deir-ez-zor',
    'raqqa',
    'hasakah',
] as const;

export const PROVINCES = PROVINCE_KEYS.map((key) => ({
    key,
    file: `/data/house/${key}.csv`,
    label: key === 'all' ? 'الكل' : (governorateByAnyName(key)?.nameAr ?? key),
}));

export const CANDIDATES_SHEET = { file: '/data/house/candidates.csv' };
export const WINNERS_SHEET = { file: '/data/house/winners.csv' };
// الثلث الرئاسي (presidential third): 70 appointed members
export const PRESIDENTIAL_SHEET = { file: '/data/house/presidential.csv' };
