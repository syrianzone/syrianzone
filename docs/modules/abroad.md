# Syrians abroad (`/abroad`) — a directory of sources

`/abroad` lists, per host country, the resources a Syrian living there may
need: the Syrian missions, the host country's official bodies, the UN and
international organisations, free legal aid, Arabic-language media and data.
`/abroad/{country}` is one country; the hub also lists the resources that apply
in every country.

## What it is not

Syrian Zone is not a government site. The directory **never** writes a guide to
a government procedure and **never** states a rule, fee, deadline, amount or
eligibility condition: those change without notice and belong on the page of
the body that owns them. Each record says only *who runs a resource, what it
is, which languages it is in, and when its link was last checked*.

Allowed: official bodies (Syrian and host country), UN agencies, the ICRC,
registered NGOs, established media, official statistics. Not allowed: commercial
"service offices", brokers, lawyers' adverts, unofficial Facebook/Telegram
groups, news articles and dated PDFs (they turn into rules by another name).

## Data model

| Table | Holds |
|---|---|
| `abroad_countries` | slug, ISO-2 code, Arabic/English name, order, `is_active` |
| `abroad_resources` | slug, country (null = every country), optional `official_entity_id` FK → `official_entities.id`, `kind`, Arabic name, original name, publisher, URL, languages, topics, one-sentence Arabic description, official channels, optional internal link, `sensitive`, `source_url`, `verified_at`, `verified_via`, order, `is_active` |

- Vocabulary: `resources/data/abroad-vocabulary.json` (kinds in display order,
  topics, languages, channel platforms, verification methods). The server
  validates against it (`App\Services\Abroad\AbroadRules`); the pages read the
  labels through `Domain/abroad/vocabulary.ts`.
- Seed: `resources/data/abroad.json`, loaded by `AbroadSeeder` through
  `php artisan datasets:seed-once abroad` (once per installation).
- Reader: `App\Services\Abroad\AbroadDirectory`, the only reader. Pages,
  API, share previews and the sitemap take their rows from it.
- `kind = mission` records come **only** from the ministry's missions page
  (`meta.missions_source_url`): their `url` is that page (address, phone and
  email live there), and their `channels` are the accounts the ministry lists.
  A website the ministry does not link to a mission is not listed.
- **Official entity channel inheritance (`official_entity_id`)**: central Syrian
  government resources (`kind = syrian_gov`, such as `mofa-portal`, `moed`,
  `mohe`, `moj`, `gaca`, `ncmp`, `nctj`, `cb-sy`) link to their canonical
  `official_entities.id` so `AbroadResource::resolvedChannels()` inherits their
  verified social channels live from SyOfficial without manual duplication.
  Embassy/consulate `kind = mission` rows intentionally keep
  `official_entity_id = null` so they continue serving embassy-specific channels
  rather than inheriting global MoFA channels.
- `sensitive = true` marks an official return programme. The card shows a fixed
  sentence that applying may affect residence or protection status and points
  to the official page; it never repeats the programme's terms.
- `verified_via`: `browser` (opened and read in a browser, used for every page
  that refuses automated requests) or `http` (the page text was fetched and read).

`tests/Feature/AbroadTest.php` holds the dataset to these rules: vocabulary keys
only, https links, a source and a past check date for every record, every
mission sourced from the ministry page, no digits in any description (so no fee,
date or amount creeps in), and a list of hosts a review found unsafe.

## Surfaces

| Surface | Path |
|---|---|
| Pages | `/abroad` (`Pages/Abroad/Index.tsx`), `/abroad/{slug}` (`Pages/Abroad/Show.tsx`), `AbroadController` |
| Public API | `GET /api/v1/abroad/countries`, `GET /api/v1/abroad/countries/{slug}`, `GET /api/v1/abroad/resources?country=&kind=&topic=&language=&q=` (`Api\AbroadApiController`, envelope + ETag) |
| SEO | `/abroad` in `resources/data/seo.json` (card `abroad`) with an `ItemList` of the countries; each country through `AbroadCountryPreview`: a title and description that name its Syrian missions by city, an `ItemList` of its resources, and its own card (`/og/r/abroad/{country}.png`); all in the sitemap and `llms.txt` |
| Navigation | Module `abroad` in `resources/data/site-modules.json` (group «اليوم والخدمات», icon `abroad`) |
| Link check | `php artisan abroad:check-links` (monthly, production): records `ok`, `blocked` (bot walls: 401/403/429/503), `broken` (an error answer) or `unreachable` (no answer) per resource; it never hides a resource |
| Analytics | `abroad_resource_click` (resource slug, country slug or `global`, kind, target, platform), consent-gated like every event |
| Mobile and agents | `datasetVersions.abroad` in `GET /api/v1/bootstrap`; the public MCP tool `list-abroad-resources` |

## Copy

Arabic copy follows the [Arabic Content Style Guide](https://csg.uxwritingar.com)
and the [arabic-content-master](https://github.com/mmouahidi/arabic-content-master)
rules: say what a resource is and what the reader finds there, active voice,
no «تم», no adjectives that promise more than the page does, link text that
names its destination, headings without end punctuation, Western digits. A
resource description is one or two short sentences and never contains a
number (the dataset test enforces it).

Markup follows the card pattern of [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance):
each resource is an `<article>` with a header, its content and a footer of
native links; every country on the hub is one link around one article; the
sections below the fold use `content-visibility: auto` with
`contain-intrinsic-size`.

## Verification record (first import, 2026-11-30)

Phase 1 covers Türkiye, Germany, the Netherlands, Lebanon, France, the United
Kingdom and Sweden, plus the resources for every country: 79 records. Every
URL was opened that day. The research notes behind the selection (search
results, agents' notes) are not part of the repository.

Syrian government bodies other than the foreign ministry were taken from the
official websites already recorded in the SyOfficial directory
(`official_entities`), then opened one by one; only those with something an
expatriate can use were added (education and higher education, justice, civil aviation, the missing-persons and transitional-justice
commissions, the Central Bank, and the Interior Ministry's two apps).

Editorial decision: SNHR stays listed. It has an office in Damascus and
documents violations by every party; its card describes it neutrally.

### Found unsafe or unconfirmed (not listed)

| What | Why |
|---|---|
| `syrianembassy.co.uk` | Presented by a search as the Syrian embassy in London. It is a parked domain **offered for sale** ("Buy this domain"). The ministry lists no mission in the UK. Blocked by `AbroadTest`. |
| `ambassadesyrie.fr` | Looks like the Paris embassy (notices dated November 2026), but the ministry's missions page does not link it, it redirects to plain `http`, and a review found it inactive. Not listed (decision, 2026-11-30). |
| `moi.gov.sy` (Interior Ministry) | Shows only «قيد الإنشاء» (under construction). Its two apps are listed instead. |
| `ecsc-expat.sy` (electronic consular centre for expatriates) | Cloudflare error 521: the origin server is down. |
| `ecsc.gov.sy` / `anjez.gov.sy` (Citizen Service Centre, «معاملاتي» / «أنجز») | Does not open from outside Syria (confirmed by review); `anjez.gov.sy` is only a frame around `ecsc.gov.sy`. Not useful to readers abroad, so not listed. |
| `gabc.gov.sy` (Ports and Customs Authority) | Some news items look like placeholders (one is titled «فرصة استثمارية لانشاء منتجع سياحي2»). Removed by review decision. |
| `sytpra.gov.sy` (telecom regulator) | Licensing information only; no page for travellers or phone registration was found. |
| Beirut embassy Telegram | The ministry lists `t.me/saemBot`, a bot, not a channel. Not listed (decision); the embassy keeps its Facebook page. |
| `france-visas.gouv.fr` family page | Answered 503 on the day. |
| `informationsverige.se` | Useful Arabic information site, but the publisher is not stated on the page. |
| UNMAS Syria page | Empty page on the day. |
| RefugeeHelp.nl | Operator not stated on the page. |

### Needs a person's review before publishing

- **Missions not listed by the ministry.** Press reports say missions reopened in
  London, Washington, Tripoli (Lebanon) and Doha, and one opened in Jeddah; the
  ministry page lists Jeddah without channels, and none of the others. Decision:
  leave them out until the ministry lists them.
- **Return programmes** (`sensitive`): Germany (returningfromgermany.de),
  Sweden (återvandringsbidrag), UK (Returning to Syria). Keep the fixed notice;
  never copy amounts.
- **Central Bank** (`cb.gov.sy`): the page source contains a hidden template line «نسخة تجريبية للعرض — هذا ليس الموقع الحكومي الرسمي»; the visible banner reads «موقع حكومي رسمي تابع لحكومة الجمهورية العربية السورية». Listed; re-check the banner on the next review.
- **Interior Ministry apps on Google Play** («الشؤون المدنية», «صوتك وصل»): published under the developer account "MOFA SY", the same account as the foreign ministry's app. The package names belong to the ministry (`civilaffairs.moi.gov.sy.mica`, `sy.moi.sw_app`).
- **Gaziantep consulate accounts**: the X handle `sycgggaziantep` (as the ministry lists it, three g's) and the Facebook page `SyCGGaziantep` were confirmed by review; the ministry's own Facebook entry is a post link, so the page URL is used instead.
- **Social links.** Facebook and Instagram pages cannot be opened without an
  account; their URLs are exactly as the ministry lists them.
- **Pages that refuse automated requests** (UNHCR help sites, SNHR, InfoMigrants,
  Radio Sweden, Sweden Abroad): an automated link check sees 403 for them;
  they were read in a browser.

### Gaps

No registered Syrian community organisation was confirmed in any Phase 1 country;
no Arabic-language outlet for Syrians in Türkiye, France or the Netherlands; Gulf
countries, Jordan, Iraq and Egypt are not covered yet (research notes exist but
are thin).

## Adding a country or a resource

1. Open the page in a browser and read it. Record what it is and who runs it,
   in one Arabic sentence with no numbers.
2. For a Syrian mission, copy only what the ministry's missions page lists.
3. Prefer a stable entry point (a homepage or a standing service page) over an
   article or a PDF.
4. Set `verified_at` to the day you read it and `verified_via` to how.
5. Add the record to `resources/data/abroad.json` (seed) and run
   `vendor/bin/pest tests/Feature/AbroadTest.php`.
