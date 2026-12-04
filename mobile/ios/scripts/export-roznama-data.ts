// Exports the data the Roznama page bundles to one JSON file the iOS app ships:
// the reviewed variable holiday dates (the app computes the other years with
// the web's rules, in VariableHolidays.swift), the expected Ramadan dates from
// the imsakiya tables, the prayer calculation methods, and the Arabic weather
// labels. Run through scripts/generate.sh (needs Bun).
//
// Sources: resources/js/Pages/Roznama/_lib/variableHolidays.ts,
// resources/data/imsakiya/*.json, resources/data/prayer.json and
// resources/data/weather.json.

import { readdir } from 'node:fs/promises';
import { VARIABLE_HOLIDAYS_MAP } from '../../../resources/js/Pages/Roznama/_lib/variableHolidays';
import prayer from '../../../resources/data/prayer.json';
import weather from '../../../resources/data/weather.json';

const out = new URL('../SyrianZone/Resources/roznama.json', import.meta.url);
const imsakiyaDir = new URL('../../../resources/data/imsakiya/', import.meta.url);

// The announced dates, which follow the moon sighting: one date per holiday.
const holidays = Object.fromEntries(
  Object.entries(VARIABLE_HOLIDAYS_MAP).map(([year, dates]) => [
    year,
    Object.fromEntries(Object.entries(dates).map(([id, at]) => [id, [at]])),
  ]),
);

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
    methods: prayer.methods.map((m: { id: number; name_ar: string; detail: string }) => ({ id: m.id, name: m.name_ar, detail: m.detail })),
  },
  // The weather endpoint sends an English description and raw WMO codes; the
  // web translates both from this table. A description can be a WMO code's
  // wording or an OpenWeather one, merged in the web's order
  // (`Domain/weather/weather.ts`).
  weather: {
    codes: Object.fromEntries(weather.codes.map((c: { code: number; short: string }) => [c.code, c.short])),
    descriptions: Object.fromEntries(
      [
        ...weather.codes.map((c: { en: string; label: string }) => [c.en, c.label]),
        ...weather.descriptions.map((d: { en: string; label: string }) => [d.en, d.label]),
      ].map(([en, label]) => [en.trim().toLowerCase(), label]),
    ),
  },
};

await Bun.write(out, JSON.stringify(data, null, 1) + '\n');
console.log(`roznama.json: ${Object.keys(holidays).length} reviewed years, ${ramadan.length} Ramadan tables`);
