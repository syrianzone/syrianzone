// Exports the data the Roznama page bundles to one JSON file the iOS app ships:
// the variable holiday dates (reviewed where the web has them, otherwise
// computed by the same Umm al-Qura and computus code the web runs), the
// expected Ramadan dates from the imsakiya tables, and the prayer calculation
// methods, and the Arabic weather labels. Run through scripts/generate.sh (needs Bun).
//
// Sources: resources/js/Pages/Roznama/_lib/variableHolidays.ts,
// resources/data/imsakiya/*.json, resources/data/prayer.json and
// resources/data/weather.json.

import { readdir } from 'node:fs/promises';
import { variableHolidays } from '../../../resources/js/Pages/Roznama/_lib/variableHolidays';
import prayer from '../../../resources/data/prayer.json';
import weather from '../../../resources/data/weather.json';

const out = new URL('../SyrianZone/Resources/roznama.json', import.meta.url);
const imsakiyaDir = new URL('../../../resources/data/imsakiya/', import.meta.url);

// A fixed range keeps the output deterministic; the app shows only the fixed
// holidays for a year past it.
const FIRST_YEAR = 2026;
const LAST_YEAR = 2045;

const holidays: Record<string, Record<string, { month: number; day: number }[]>> = {};
for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
  holidays[year] = variableHolidays(year) as Record<string, { month: number; day: number }[]>;
}

const ramadan = [];
for (const file of (await readdir(imsakiyaDir)).filter((f) => f.endsWith('.json')).sort()) {
  const meta = (await Bun.file(new URL(file, imsakiyaDir)).json()).meta;
  if (!meta?.expected_start_date) continue;
  ramadan.push({
    hijriYear: meta.hijri_year,
    start: meta.expected_start_date,
    end: meta.expected_end_date,
  });
}

const data = {
  holidays,
  ramadan,
  prayer: {
    defaultMethod: prayer.default_method,
    methods: prayer.methods.map((m: { id: number; name_ar: string }) => ({ id: m.id, name: m.name_ar })),
  },
  // The weather endpoint sends an English description and raw WMO codes; the
  // web translates both from this table.
  weather: {
    codes: Object.fromEntries(weather.codes.map((c: { code: number; short: string }) => [c.code, c.short])),
    // Both lists, as the web's weatherDescriptionAr reads them ("Overcast").
    descriptions: Object.fromEntries(
      [...weather.codes, ...weather.descriptions].map((d: { en: string; label: string }) => [d.en.trim().toLowerCase(), d.label]),
    ),
  },
};

await Bun.write(out, JSON.stringify(data, null, 1) + '\n');
console.log(`roznama.json: ${LAST_YEAR - FIRST_YEAR + 1} years, ${ramadan.length} Ramadan tables`);
