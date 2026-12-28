# Section icons — «المدار الكلاسيكي»

The icons of the site's sections (home tiles, navigation, the panel, the exported module SVGs and the OG cards). The drawings,
their source geometry and the scripts are in [`docs/design/section-icons/`](docs/design/section-icons/README.md); the app reads them
from `resources/data/project-icons.json`.

## Rules

- **Canvas:** viewBox `0 0 32 32`, shown at 32px (`h-8 w-8` on the home tiles, `ProjectIcon` defaults to `w-7 h-7`). With the stroke,
  everything stays inside 2.5–29.5.
- **Weight:** a stroke of 2 with round caps and joins, for every line.
- **Corners:** large shapes have a radius of 3.5–4 (about the cards' 0.5rem `--radius`); small parts 1–2.5.
- **Tones:** the body is stroked in the group colour and filled with it at 15%. Secondary closed parts are stroked in the group colour
  and filled with the group's second tone at 35%. Open lines use the group colour. Nothing else, apart from the saffron mark.
- **The mark («العقدة»):** one saffron mark per icon (`--sz-node`), whose shape names the group. It sits on the part that names the
  object (a head, a pin's centre, a seal) and keeps about 1 unit of clear space from the lines.
- **No frame:** no tile or background behind the drawing.

## Groups

The group comes from `resources/data/site-modules.json`. Colours are the nili (light) and nili-night (dark) tokens.

| Group | Colour | Second tone | Mark | Mark geometry (centred on the node point) |
|---|---|---|---|---|
| `daily` اليوم والخدمات | `--sz-utility` | `51 47.9% 41.4%` / dark `52 62.5% 68.6%` | circle | r 2.6 |
| `state` الدولة والمرصد | `--sz-politics` | `21 53% 54.1%` / dark `23 100% 77.6%` | rounded square; three stars on house, ministries, justice and syofficial | 4.8 × 4.8, rx 1.36 |
| `maps` سوريا والخرائط | `--sz-maps` | `195 44.9% 48.4%` / dark `195 93.3% 76.7%` | diamond | 4.2 × 4.2, rx 1.1, rotated 45° |
| `interactive` تفاعل وترفيه | olive `84 62% 29%` / dark `84 50% 58%` | `100 32% 45%` / dark `100 38% 68%` | four-point spark | `M0-3.5C.5-.5.5-.5 3.5 0 .5.5.5.5 0 3.5-.5.5-.5.5-3.5 0-.5-.5-.5-.5 0-3.5Z` |
| `community` الهوية والمجتمع | `--sz-community` | `329 35.4% 61.2%` / dark `329 100% 85.9%` | three stars (the flag's) | three five-point stars, outer r 2, inner r 0.84, at x −4, 0, 4 |

`interactive` has no token in `app.css`; its olive lives only in the icons. External sections keep their own icons (below).

## The set

| Key | Section | Group | Object |
|---|---|---|---|
| `roznama` | الروزنامة | daily | Wall calendar |
| `currency` | محوّل الليرة | daily | Banknote between two exchange arrows |
| `muslim` | الركن الإسلامي | daily | Crescent |
| `sham` | أحاديث الشام | daily | Dome and minaret of the Umayyad Mosque |
| `quran` | قارئ القرآن | daily | Open mushaf under the saffron circle |
| `quran_radio` | إذاعة القرآن | daily | Tabletop radio with antenna and tuning dial |
| `board` | لوح | daily | Tiled board |
| `crossings` | المنافذ الحدودية | daily | Border barrier |
| `abroad` | السوريون في الخارج | daily | Globe with a suitcase |
| `jobs` | فرص العمل | daily | Briefcase |
| `phonebook` | دليل الهاتف | daily | Handset with a call wave |
| `govapps` | التطبيقات الحكومية | daily | App grid, the fourth app is the badge |
| `on_this_day` | في مثل هذا اليوم | daily | Clock turned back |
| `ministries` | وزارات سوريا | state | Pediment building |
| `promises` | عداد الوعود | state | Hourglass: sand left on top, the node is the pile below |
| `govtcvs` | السير الذاتية للمسؤولين | state | CV document with a portrait |
| `syofficial` | الحسابات الرسمية | state | Shield with a check |
| `house` | مجلس الشعب 2026 | state | Domed parliament |
| `justice` | العدالة الانتقالية | state | Scales |
| `martyrs` | شهداء الثورة | state | Standing memorial panel |
| `liberation` | هكذا تحررت | state | Crossed swords |
| `transit` | ترانزيت | maps | Bus |
| `mishwar` | مشوار | maps | Aleppo citadel: walls on the glacis, the gate tower and its rising bridge |
| `atlas` | أطلس | maps | Globe under a magnifier |
| `governorates` | محافظات سوريا | maps | Syria's outline |
| `news_map` | ما الذي تغيّر؟ | maps | Folded map under a pin |
| `wild` | الحياة البرية | maps | Gazelle head with lyre horns |
| `compass` | بوصلة سوريا | interactive | Two-axis political chart |
| `games` | الألعاب | interactive | Die, the centre pip is the spark |
| `game_2048` | 2048 | interactive | Sliding tile grid with a glowing merged corner |
| `solitaire` | سوليتير | interactive | Cascading playing cards |
| `tarneeb` | طرنيب | interactive | Trump spade emblem |
| `trix` | تركس | interactive | Kingdom crown with jewel |
| `microbus` | ورا الشوفير | interactive | Microbus from the side |
| `tawla` | طاولة الزهر | interactive | Open backgammon board |
| `kahraba` | إجت الكهربا | interactive | Light bulb |
| `guesswho` | من هو؟ | interactive | Mystery silhouette with a question mark |
| `fakenews` | هل تميّزها؟ | interactive | Magnifier that spots something |
| `tierlist` | تقييم الحكومة | interactive | Podium |
| `priorities` | أولويات سوريا | interactive | Target hit by an arrow |
| `contributors` | المساهمون | community | GitHub-style cat (head, neck, tail) under three stars |
| `recipes` | وصفاتنا | community | Domed cooking pot with side handles under three stars |
| `answers` | إجابات سوريا | community | Question and answer bubbles |
| `sites` | دليل المواقع | community | Chain link |
| `syid` | الهوية البصرية | community | The identity eagle, solid; its three stars are the saffron accent |
| `museum` | كنوز سوريا | community | Columns of Palmyra under a broken beam, one of them snapped |
| `codex` | مجتمع كوديكس | community | Discord-style face under three stars |

Two icons trace official artwork instead of being drawn:

- **`syid`** is the identity eagle from `public/syid-assets/materials/logo.ai.svg`, solid in the group colour, with its three stars as
  the saffron accent (no separate mark). An outlined version loses the feather slits at a 2-unit stroke.
- **`governorates`** is Syria's outline from `public/syid-assets/materials/Blank_Syria_map.svg`, simplified, with the diamond inside.

In `contributors` and `codex` the three stars above the face are the saffron accent and the eyes are plain dots in the group colour.
They hint at GitHub and Discord without using either logo.

## Own icons

These sections keep their own logos or images and are not part of the set: `news`, `jard`, `joory` (external),
`flag_replacer` and `president`.

## In the code

- `resources/data/project-icons.json`: each colour is a Tailwind arbitrary class with a `dark:` pair, and the saffron mark is
  `fill="hsl(var(--sz-node))"`, so it follows the theme. `PROJECT_ICON_PAINT_TOKENS` in `Components/Icons/ProjectIcons.tsx` lists the
  classes for Tailwind's scan.
- The Blade component (`project-icon.blade.php`), `scripts/export-module-icons.mjs` and the OG cards (`scripts/og/lib/draw.mjs`) draw
  without the stylesheet; they resolve the mark from `resources/og/tokens.json`.

To change an icon, edit `docs/design/section-icons/scripts/icons.mjs`, then run the steps in that folder's README.

## Neighbours

Check a new or changed icon beside `roznama`, `ministries` and `transit`, at 32px, in light and dark.
