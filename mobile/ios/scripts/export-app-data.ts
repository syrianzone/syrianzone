// Exports the data other website pages bundle, for the iOS app to ship:
//   abroad-vocabulary.json  labels of the Syrians-abroad directory
//   currency.json           the pound redenomination: rates, notes, timeline
//   syid.json               the visual identity: palettes, emblem, flag
//   imsakiya.json           the Ramadan imsakiya rows per governorate
//   quran.json              the Quran text (Hafs), ayah by ayah, with pages
//   transit-palette.json    the route colours a city's map draws (`colorIndex`)
//   governorates.json       the governorates: names, pcodes, centres, aliases
//   atlas-outlines.json     the governorate outlines the web's atlas map draws
//   fakenews.json           هل تميّزها؟: the claims, categories, rank tiers and tips
//   priorities.json         أولويات سوريا, as GET /v1/priorities serves it (refreshed weekly)
//   justice.json            العدالة الانتقالية, as GET /v1/justice serves it (refreshed weekly)
// Run through scripts/generate.sh (needs Bun).
//
// Sources: resources/data/{abroad-vocabulary,currency,syid,transit,governorates}.json,
// resources/data/imsakiya/*.json, public/quran-data/mushaf-unified.json
// (the text the web's reader draws, with its page numbers) and
// public/assets/population/syr_admin1_opt.geojson (the atlas map).

import { readdir } from 'node:fs/promises';
import vocabulary from '../../../resources/data/abroad-vocabulary.json';
import currency from '../../../resources/data/currency.json';
import syid from '../../../resources/data/syid.json';
import transit from '../../../resources/data/transit.json';
import governorates from '../../../resources/data/governorates.json';
import priorities from '../../../resources/data/priorities.json';
import justice from '../../../resources/data/justice.json';
import {
  CLAIM_KIND_META,
  CLAIM_KIND_ORDER,
  FACT_CHECK_TIPS,
  FAKE_NEWS_CLAIMS,
  ROUND_SIZE,
  getRankTier,
} from '../../../resources/js/Domain/fakenewstest/claims';
import { SURAH_AYAH_COUNTS, SURAH_NAMES_AR } from '../../../resources/js/Domain/quran/quran';

const resources = new URL('../SyrianZone/Resources/', import.meta.url);
const write = (name: string, value: unknown) =>
  Bun.write(new URL(name, resources), JSON.stringify(value, null, 1) + '\n');

// Labels only: the app never validates against the vocabulary.
const { $comment: _vocabularyComment, ...labels } = vocabulary as Record<string, unknown>;
await write('abroad-vocabulary.json', labels);
await write('currency.json', currency);
await write('syid.json', syid);
await write('transit-palette.json', transit.route_palette);
// The atlas names governorates in several English spellings; the aliases and
// the dataset name match them, as the web's Domain/geography does.
await write(
  'governorates.json',
  governorates.map((g) => ({
    id: g.id,
    name_ar: g.name_ar,
    name_en: g.name_en,
    dataset_name_en: g.dataset_name_en,
    pcode: g.pcode,
    lat: g.lat,
    lng: g.lng,
    aliases: g.aliases,
  })),
);

// The atlas map: each governorate's polygons (rings of [longitude, latitude],
// the first ring the outside, the rest holes) and a point inside it, from the
// file the web's atlas draws, in the order the atlas lists governorates. No
// indentation: the file is almost all coordinates.
{
  type Geometry = { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] };
  const map = (await Bun.file(new URL('../../../public/assets/population/syr_admin1_opt.geojson', import.meta.url)).json()) as {
    features: { properties: { ADM1_PCODE: string; center_lon: number; center_lat: number }; geometry: Geometry }[];
  };
  const outlines = governorates
    .toSorted((a, b) => a.sort_order - b.sort_order)
    .map((g) => {
      const feature = map.features.find((f) => f.properties.ADM1_PCODE === g.pcode);
      if (!feature) throw new Error(`atlas map: no outline for ${g.pcode}`);
      const { geometry, properties } = feature;
      return {
        id: g.id,
        center: [properties.center_lon, properties.center_lat],
        polygons: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
      };
    });
  await Bun.write(new URL('atlas-outlines.json', resources), JSON.stringify(outlines) + '\n');
}

// The API's own shape (snake_case keys), so the app decodes the bundled copy
// and the endpoint's answer into the same generated type.
await write('priorities.json', priorities);

// Justice in the API's shape (App\Services\Civic\JusticeData): snake_case,
// absolute photo URLs, and each blacklist member marked when they are among
// the announced detainees.
{
  const site = (path?: string | null) => (path ? new URL(path, 'https://syrian.zone').toString() : null);
  const detained = new Set(justice.individuals.map((p) => p.name));
  const member = (m: { name: string; role?: string; photo?: string }) => ({
    name: m.name,
    role: m.role ?? null,
    photo_url: site(m.photo),
    detained: detained.has(m.name),
  });
  await write('justice.json', {
    meta: {
      source: justice.meta.source,
      source_handle: justice.meta.sourceHandle,
      source_url: justice.meta.sourceUrl,
      as_of: justice.meta.asOf,
      total_detainees: justice.meta.totalDetainees,
      ranked_total: justice.meta.rankedTotal,
    },
    ranks: justice.ranks.map((r) => ({ name_ar: r.ar, count: r.count })),
    individuals: justice.individuals.map((p) => ({ name: p.name, role: p.role, photo_url: site(p.photo) })),
    hierarchy: {
      source: justice.hierarchy.source,
      source_url: justice.hierarchy.sourceUrl,
      root: member(justice.hierarchy.root),
      groups: justice.hierarchy.groups.map((g) => ({ title: g.title, members: g.members.map(member) })),
    },
  });
}

// The fake-news game: the web's rank tiers are a function of the percentage,
// exported as the lowest percentage of each tier so the app ranks the same way.
const tiers: { min: number; id: string; title: string; subtitle: string }[] = [];
for (let pct = 0; pct <= 100; pct++) {
  const tier = getRankTier(pct, 100);
  if (tiers.at(-1)?.id !== tier.id) tiers.push({ min: pct, ...tier });
}
await write('fakenews.json', {
  round_size: ROUND_SIZE,
  kinds: CLAIM_KIND_ORDER.map((kind) => ({ id: kind, ...CLAIM_KIND_META[kind] })),
  tiers,
  tips: FACT_CHECK_TIPS,
  claims: FAKE_NEWS_CLAIMS,
});

// Imsakiya: one table per Hijri year, rows per governorate.
const imsakiyaDir = new URL('../../../resources/data/imsakiya/', import.meta.url);
const years = [];
for (const file of (await readdir(imsakiyaDir)).filter((f) => f.endsWith('.json')).sort()) {
  const table = await Bun.file(new URL(file, imsakiyaDir)).json();
  years.push({ meta: table.meta, governorates: table.governorates });
}
await write('imsakiya.json', years);

// Quran: the mushaf file is [juz][row], a row being [surah index, row index,
// page, parts] with parts [line, text, …]: one row per ayah, after a title
// row and (except at-Tawbah) a basmala row. Rows end with the ayah's number in
// ﴿…﴾ (one, 13:37, lacks it, so rows are counted rather than marks read).
// Kashida runs (ـــ) only justify the printed lines, so they go, except one
// that carries a superscript alef (ـٰ).
const mushaf = (await Bun.file(new URL('../../../public/quran-data/mushaf-unified.json', import.meta.url)).json()) as [
  number, number, number, [number, string, number, number][],
][][];
const rows = mushaf.flat();
const surahs = SURAH_NAMES_AR.slice(1).map((name, index) => {
  const own = rows.filter((row) => row[0] === index).sort((a, b) => a[1] - b[1]);
  const first = own.findIndex((row) => row[3].some((part) => part[1].includes('﴿')));
  const ayahs = own.slice(first).map(([, , page, parts]): [string, number] => [
    parts
      .map((part) => part[1])
      .join(' ')
      .replace(/﴿[٠-٩]+﴾/g, '')
      .replace(/ـ+(?=\u0670)/g, 'ـ')
      .replace(/ـ+(?!\u0670)/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    page,
  ]);
  if (ayahs.length !== SURAH_AYAH_COUNTS[index + 1]) {
    throw new Error(`surah ${index + 1}: ${ayahs.length} ayahs, expected ${SURAH_AYAH_COUNTS[index + 1]}`);
  }
  return { name, ayahs };
});
await write('quran.json', surahs);
console.log(`quran.json: ${surahs.reduce((n, s) => n + s.ayahs.length, 0)} ayahs`);
