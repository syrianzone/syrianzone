// Exports the data other website pages bundle, for the iOS app to ship:
//   abroad-vocabulary.json  labels of the Syrians-abroad directory
//   currency.json           the pound redenomination: rates, notes, timeline
//   syid.json               the visual identity: palettes, emblem, flag, free font files
//   syid-stamps.json        its governorate stamps as paths, and their colour themes
//   imsakiya.json           the Ramadan imsakiya rows per governorate
//   quran.json              the Quran text (Hafs), ayah by ayah, with pages and juz starts
//   quran-hafs.woff2        the font the web's reader sets it in, unmodified
//   transit-palette.json    the route colours a city's map draws (`colorIndex`)
//   governorates.json       the governorates: names, pcodes, centres, aliases
//   fakenews.json           هل تميّزها؟: the claims, categories, rank tiers and tips
//   games.json              the games hub's registry, each game with its icon's name
//   priorities.json         أولويات سوريا, as GET /v1/priorities serves it (refreshed weekly)
//   justice.json            العدالة الانتقالية, as GET /v1/justice serves it (refreshed weekly)
// Run through scripts/generate.sh (needs Bun).
//
// Sources: resources/data/{abroad-vocabulary,currency,syid,media,transit,governorates,games}.json,
// resources/js/Pages/SyId/SyidClient.tsx, public/syid-assets/icons/governorates/
// with-frame/*.svg, resources/data/imsakiya/*.json,
// public/quran-data/mushaf-unified.json (the text the web's reader draws, with
// its page numbers) and its manifest (public/quran-data/hafs-16/manifest.json,
// the juz starts), and public/fonts/quran-hafs.woff2.

import { readdir } from 'node:fs/promises';
import vocabulary from '../../../resources/data/abroad-vocabulary.json';
import currency from '../../../resources/data/currency.json';
import syid from '../../../resources/data/syid.json';
import media from '../../../resources/data/media.json';
import transit from '../../../resources/data/transit.json';
import governorates from '../../../resources/data/governorates.json';
import games from '../../../resources/data/games.json';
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
import { stamps } from './syid-stamps';

const resources = new URL('../SyrianZone/Resources/', import.meta.url);
const write = (name: string, value: unknown) =>
  Bun.write(new URL(name, resources), JSON.stringify(value, null, 1) + '\n');

// Labels only: the app never validates against the vocabulary.
const { $comment: _vocabularyComment, ...labels } = vocabulary as Record<string, unknown>;
await write('abroad-vocabulary.json', labels);
await write('currency.json', currency);
// The identity page keeps some of its content as constants in its component.
// They are read from its source, so the app never carries a second copy.
const syidPage = await Bun.file(new URL('../../../resources/js/Pages/SyId/SyidClient.tsx', import.meta.url)).text();
const syidConstant = (name: string) => {
  const literal = syidPage.match(new RegExp(`^const ${name}\\b[^=]*= ([\\s\\S]*?^[\\]}]);`, 'm'))?.[1];
  if (!literal) throw new Error(`${name} is no longer a literal in SyidClient.tsx`);
  return new Function(`return ${literal}`)();
};
// `media_base` is where the official archive lives (the web's MEDIA_BASE).
await write('syid.json', {
  ...syid,
  media_base: media.public_base,
  fonts: (syidConstant('HAYYAKUM_WEIGHTS') as { nameAr: string; file: string }[]).map((weight) => ({
    name_ar: weight.nameAr,
    file: weight.file,
  })),
});
// The governorate stamps in the page's order (the governorates table's),
// drawn from the same files the page shows.
{
  const artwork = syidConstant('GOVERNORATE_ARTWORK') as Record<string, { landmark: string; file: string }>;
  const listed = governorates.filter((g) => artwork[g.id]);
  const files = new URL('../../../public/syid-assets/icons/governorates/with-frame/', import.meta.url);
  const drawn = stamps(listed.map((g) => new URL(artwork[g.id].file, files)));
  await write('syid-stamps.json', {
    themes: syidConstant('POSTER_THEMES'),
    ...drawn,
    stamps: listed.map((g, index) => ({
      id: g.id,
      name_ar: g.name_ar,
      landmark_ar: artwork[g.id].landmark,
      file: artwork[g.id].file,
      layers: drawn.stamps[index].layers,
    })),
  });
}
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

// The games hub. The web attaches each game's icon in Domain/games/games.ts.
// Here it is the name of the bundled section icon, which two slugs differ from.
const gameIcons: Record<string, string> = { '2048': 'game_2048', solitare: 'solitaire' };
await write(
  'games.json',
  games.map((game) => ({ ...game, icon: gameIcons[game.slug] ?? game.slug })),
);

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
// Kashida runs (ـــ) only justify the printed lines, so they go. A run that a
// mark or a small letter stands on (ـٰ ـٔ ـۧ ـۥ ـۨ) is its seat: one tatweel stays.
const mushaf = (await Bun.file(new URL('../../../public/quran-data/mushaf-unified.json', import.meta.url)).json()) as [
  number, number, number, [number, string, number, number][],
][][];
const manifest = (await Bun.file(new URL('../../../public/quran-data/hafs-16/manifest.json', import.meta.url)).json()) as {
  juz: [number, number, number][];
};
const rows = mushaf.flat();
const surahs = SURAH_NAMES_AR.slice(1).map((name, index) => {
  const own = rows.filter((row) => row[0] === index).sort((a, b) => a[1] - b[1]);
  const first = own.findIndex((row) => row[3].some((part) => part[1].includes('﴿')));
  const ayahs = own.slice(first).map(([, row, page, parts]): [string, number] => {
    const source = parts
      .map((part) => part[1])
      .join(' ')
      .replace(/﴿[٠-٩]+﴾/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const text = source.replace(/ـ+(?=([\p{M}\p{Lm}]?))/gu, (_run, rider: string) => (rider ? 'ـ' : ''));
    // The same rule said a second way, so no edit of the line above can lose
    // a letter, a mark or a seat unseen: a tatweel goes only where another
    // tatweel or a base letter follows it.
    const kept = [...source].filter((ch, i, all) => ch !== 'ـ' || !/^[ـ\p{Lo}]$/u.test(all[i + 1] ?? ''));
    if (text !== kept.join('')) {
      throw new Error(`surah ${index + 1}, ayah ${row - 1}: the export changed more than its kashida`);
    }
    return [text, page];
  });
  if (ayahs.length !== SURAH_AYAH_COUNTS[index + 1]) {
    throw new Error(`surah ${index + 1}: ${ayahs.length} ayahs, expected ${SURAH_AYAH_COUNTS[index + 1]}`);
  }
  // The title is the surah's first row with text. For 21 surahs the mushaf
  // prints it at the foot of the page before the first ayah.
  const title = own.find((row) => row[3].some((part) => part[1].trim()));
  if (!title) throw new Error(`surah ${index + 1}: no title row`);
  return { name, page: title[2], ayahs };
});
// A juz start is [surah index, row index, page], and ayah n is row n + 1. The
// page is the one the web's reader counts the juz from (`juzNumberForPage`).
const juz = manifest.juz.map(([surah, row, page]) => ({ surah: surah + 1, ayah: row - 1, page }));
await write('quran.json', { juz, surahs });
// The font's licence (in the file) allows copying it, not altering it.
await Bun.write(new URL('quran-hafs.woff2', resources), Bun.file(new URL('../../../public/fonts/quran-hafs.woff2', import.meta.url)));
console.log(`quran.json: ${surahs.reduce((n, s) => n + s.ayahs.length, 0)} ayahs`);
