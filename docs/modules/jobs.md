# Jobs (`/jobs`)

`/jobs` lists the openings Syrian ministries and public bodies publish on their
own official websites, the openings of organisations and companies, and
link-only hiring portals (including chamber and university portals). Each card
gives the facts a reader needs to decide
(title, organisation, place, last day to apply) and opens the original
announcement. Applying always happens there.

The page copies facts only, never the text of an announcement.

## Where the jobs come from

Every organisation is in the sites (`/sites`), ministries
(`/ministries`) or official accounts (`/syofficial`) directories, or is named by
the job board that lists its openings. `resources/data/job-sources.json`
holds both lists:

- `sources`: 12 synced sources `php artisan jobs:sync` reads every day — 7
  direct government hiring portals, the deduplicated government Telegram feed
  from [جَرد (`jard.chat/jobs`)](https://jard.chat/jobs) (skipping MOAD/direct-portal
  mirrors and preserving attribution to Jard alongside the official Telegram
  URL), 2 major Syrian NGOs (`syriadirect`, `molham`), and the two lists of a
  job board read through its partner API: the openings of organisations
  (`board-ngo`) and of companies (`board-companies`). Each of these jobs
  carries its employer's name and opens its page on the board, where the
  reader applies. The board's government listings are left out: the
  government sources above already cover them. Cross-source
  duplicates with MOAD (`moad.gov.sy`) are deduplicated at read time in
  `JobDirectory` (MOAD wins as canonical); multi-governorate openings keep
  their distinct per-governorate apply links in the database and API, and are
  grouped visually into one card on `/jobs`.
- `portals`: 7 official hiring pages it cannot read (a login, a CAPTCHA,
  announcements written as news, or nothing published yet), including
  government, chamber, and university portals. `/jobs` shows them as links. The
  sync never works around a login or a bot check.

## The daily check

`jobs:sync` runs every day at 03:30 UTC in production (`routes/console.php`).
`--source=<key>` reads one page. For each source it:

1. opens the page (`JobPageFetcher`: public addresses only, pinned DNS, 5 MB;
   a source's access token goes to that source's own HTTPS site only);
2. reads the list (`JobSourceReader`) as the source's entry describes it;
3. adds new jobs, updates known ones and closes the ones that left the page
   (`JobSyncService`).

Then it closes every job past its deadline, and every job added by hand whose
own page now answers 404 or 410. Days are Syrian calendar days (`JobClock`).

**A page that cannot be trusted changes nothing.** The reader refuses a page
that does not answer 200, has lost its marker, holds a job without a title,
repeats a part of its list, has more than 20 parts, changes its total between
parts, no longer states its total, or lists fewer jobs than it announces. A
source whose access token is not set is not opened. A list that becomes empty
at once is
believed only when the next check agrees. One source is read by one run at a
time. `/admin/jobs` → «المصادر» shows the
last result of every page.

The sync guesses a job's `field` from its title. An editor's correction to the
field, or to the governorate where the page names none, is kept until the
title or unit changes. A hidden job stays hidden.

## Adding a source

Add an entry to `sources`, then run `php artisan jobs:sync --source=<key>`.

| Field | Meaning |
|---|---|
| `key` | Stable id, also the start of each job's slug |
| `organization`, `org_type` | Arabic name and a key of `org_types` in `jobs-vocabulary.json`. A portal that lists other employers' jobs names each one with the `organization` field |
| `page_url` | The page a reader would open; also the link of a job without its own page |
| `fetch_url` | The address to read when it is not `page_url` (an API) |
| `token` | For a source that asks for an access token: its name under `services.job_sources.tokens` (`config/services.php`). The token itself is set in `.env` and sent as a `Bearer` header. `fetch_url` and `pages` must then be on the site of `page_url` |
| `format` | `html`, `json` for a list of objects, `next` for the data a Next.js page carries in its HTML, or `jard` for Jard's deduplicated `/api/v1/jobs` feed |
| `marker` / `marker_text` | A selector, or words, always on the page, even with no jobs |
| `item` | Selector of one job; with `next`, the key that holds `{data, meta: {total}}`; with `json`, the key that holds the list when the answer is not the list itself (`data`) |
| `total` | Where the page states how many jobs it lists; with `json` and `item`, the path of that number (`meta.total`), required |
| `pages` | `url` with `{page}` or `{offset}`, and the page `size`, for a list in parts. `first` is the number of the first page (0 when left out) |
| `fields` | `title` (required), `id`, `link`, `organization`, `unit`, `place`, `type`, `vacancies`, `posted`, `deadline` |
| `defaults` | `place` or `employment_type` the organisation states for all its jobs |
| `closed_text` | Words that mark a job as closed |

A field is a CSS selector inside the item: `h3 a` for its text, `h3 a@href` for
an attribute, `@data-id` for an attribute of the item, `""` for the item's own
text, and `{"label": "…"}` for the text after a visually hidden label. With
`json` and `next`, a field is a key, a path (`title.ar`), or a text with keys in
braces (`/jobs/{code}`). A list of plain values reads as
one text. A job whose `place` is a list in more than one governorate names them
all and is counted under none.

`vacancies` is how many people one announcement asks for. Only a whole number
above zero is kept. Anything else is null, which means unknown: the ministry's
portal (`moad`), the one source that states the number today, sends 0 when an
announcement gives none.

A source with a `token` needs its line in `config/services.php` and in
`.env.example`; the token is never written in the entry. Ask the site for one,
set it in `.env`, then run the source once.

## Visitors' suggestions

«إضافة وظيفة أو اقتراح تعديل» uses the shared suggestion queue (module `jobs`,
see [directories.md](directories.md)): a signed-in visitor sends a job with its
organisation and official link, or a correction to a listed one. An editor
reviews it in `/admin/jobs` or `/admin/suggestions`, then adds or edits the
job. Nothing is published by itself.

## Data model

| Table | Holds |
|---|---|
| `job_listings` | One row per opening. `origin` is `sync` (unique by `source_key` + `external_id`) or `manual`; `status` is `open` or `closed`; `is_active` is the editors' switch |
| `job_listing_sources` | When each source was last checked and read, how many jobs it had, and the last error |

`resources/data/jobs.json` seeds a new installation
(`datasets:seed-once jobs`); the first daily check brings it up to date.

## Surfaces

| Surface | Path |
|---|---|
| Page | `/jobs` (`Pages/Jobs/Index.tsx`, `JobsController`): map, search and filters |
| Admin | `/admin/jobs` (`JobsAdminController`): suggestions, jobs, sources. Capabilities `jobs.create`, `jobs.edit`, `jobs.toggle`. A synced job accepts only its field, governorate and visibility |
| Public API | `GET /api/v1/jobs?governorate=&field=&org_type=&employment_type=&q=`; `datasetVersions.jobs` in `GET /api/v1/bootstrap` |

Every filter takes several choices: the places on the map, and the rest in
dropdowns. Jobs match any choice inside a filter and all the filters together. The number beside a choice is what it would
show under the other filters (`countsFor` in `useDirectory`).

The line above the list keeps three numbers apart (`openingsLabel`): jobs, one
card each; announcements, one per governorate; and vacancies, the sum of the
numbers the announcements state. It says «على الأقل» (at least) when some of
them state none, and leaves vacancies out when none does.

The map reuses the atlas drawing (`resources/data/atlas-map.json`). It is
hidden from assistive technology: the place chips under it do the same work
from the keyboard, and also hold the jobs that are remote, abroad or without a
stated place. On phones both start folded, so the search and the jobs come first.

## Tests

`tests/Feature/Jobs/JobSyncTest.php` (reading and syncing, with pages served by
a fake fetcher) and `tests/Feature/Jobs/JobsTest.php` (page, API, admin,
suggestions). No test opens a real website.
