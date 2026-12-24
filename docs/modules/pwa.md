# Installable app (PWA) and notifications

A visitor can put the site on a phone's home screen. It then opens in its own
window, from its own icon. A visitor can also ask for notifications, with no
account. On an iPhone, notifications work only after the install.

| Part | Where |
|---|---|
| Manifest and icons | `public/manifest.json`, `public/assets/icon-*`, `public/assets/apple-touch-icon-v3.png` |
| Offline cache | `public/sw.js` |
| Which steps to show, and when | `resources/js/Lib/installApp.ts` |
| The card | `resources/js/Components/InstallCard.tsx`, loaded by `Components/ConditionalLayout.tsx` |
| Notification topics | `resources/data/push-topics.json`, read by PHP and TypeScript |
| The page where a visitor picks topics | `/notifications`, `resources/js/Pages/Notifications/Index.tsx` |
| The browser's subscription | `resources/js/Domain/push/push.ts` |
| Rules, sending, digest, prayer alerts | `app/Services/Push/` |
| What the phone shows, and the tap | the `push` and `notificationclick` handlers in `public/sw.js` |

## The install card

The card opens by itself on a phone or tablet, 3 seconds after the page loads.
The user agent selects the steps:

| Browser | The card shows |
|---|---|
| iPhone and iPad (Safari, Chrome, Edge, Firefox) | «مشاركة», «إضافة إلى الشاشة الرئيسية», «إضافة». iOS has no install API, so written steps are the only way |
| Android, after the browser sends `beforeinstallprompt` | One «تثبيت» button that opens the browser's own dialog |
| Android, before that event or without it (Firefox) | The menu steps. The button replaces them if the event arrives |
| A browser inside another app (Facebook, Instagram, any Android web view) | How to open the page in the phone's browser, because these cannot install |

The card does not open:

- on a computer;
- when the site already runs from the home screen;
- in the native apps. The iOS app's web view has no `Safari/` token. The Android
  app puts its package name in the referrer (`ExternalActions.openWeb`), and the
  tab remembers it. Two cases remain: an Android app older than that line, and the few pages the iOS
  app opens in Safari's own sheet, which sends Safari's user agent;
- on transit and full-viewport pages, or in a game's focus mode;
- on `/notifications`, which shows the same steps itself;
- while the analytics consent card waits for an answer;
- for 14 days after «ليس الآن», and never again after an install or «أضفتها».

The answer is in `localStorage['sz-install-card']`: `done`, or the time in
milliseconds until which the card stays away. The site popup does not open on a
page load that has the install card.

Safari and the home screen app do not share storage. A visitor who installs on
iOS but does not press «أضفتها» sees the card in Safari again.

## Icons

`apple-touch-icon` and the `maskable` icons must have no transparent pixels.
iOS paints transparency black, and Android crops the icon to its own shape.
`tests/Feature/Pwa/ManifestTest.php` checks this. The icons are the `any` art
flattened on `#3442a3`.

`/assets/*` is cached for a day, so give a changed icon a new file name.

## Notifications

`PUT /api/v1/push-subscription` sets the topics of one browser. An empty list
deletes its row. `push_subscriptions` has one row per browser: the address its
push service gave it, its two keys, its topics and, for prayer times, a
governorate. No account is linked.

| Topic | When it sends | Source |
|---|---|---|
| `prayer` | At each prayer time in the visitor's governorate, by the site's default method | `push:prayer`, every minute |
| `jobs` | Once a day from 10:00 in Damascus, if jobs were added | `push:digest` |
| `promises` | The same, if a promise was published or changed status | `push:digest` |
| `appointments` | The same, if an appointment of the last 14 days was added | `push:digest` |

Design decisions:

- **A digest, not a message per change.** Editors publish many rows at once.
  50 appointments in the tracker have the same date.
- **The server sends only to the browsers' own push services** (`PushRules`).
  A visitor supplies the address, so any other host is refused.
- **Each message goes out once.** `SendPush` does not retry, because a retry
  would send it again to phones that already have it.
- **Nothing depends on one exact minute.** The production scheduler sleeps 60
  seconds after each run, so it skips a minute now and then. A prayer is due for
  5 minutes. The digest has two hours to go out, and remembers where the last
  one stopped, for each topic (`push:digest:cutoff:*` in the cache).
- **An address must parse the way the sender parses it.** The library builds 100
  requests at once, so one address that throws would lose the batch.
- **A browser that is gone is deleted** when its push service answers 404 or 410.
- **The browser keeps its own copy of the choice** in `localStorage['sz-push']`.
  Browsers drop subscriptions without notice. `repairPushSubscription()` makes a
  new one on the next visit and deletes the old one from the server. Changes in
  two tabs wait for each other through `navigator.locks`.
- **The image needs `bcmath`** (or `gmp`). Without both, the library raises a
  notice, Laravel turns it into an error, and every `SendPush` job fails. Signing
  up still works, so nothing looks wrong. `composer.json` requires the extension,
  so an image without it does not build.
- **A message has an end time**, counted from when it is made. A prayer alert
  that waits in the queue for 10 minutes is not sent.

Limits:

- A visitor who changed the calculation method or uses custom coordinates on
  `/muslim/prayer` still gets alerts by governorate and default method.
- An official who is published, hidden, given a new post and published again is
  not announced, because `published_at` keeps its first value.
- A scheduled command that runs longer than 5 minutes at prayer time, such as a
  backup, loses that alert, because the scheduler runs one command at a time.
- One queue worker sends everything, 1000 followers per job. A job that dies
  loses its own 1000, because a retry would repeat the message to the rest.

### The key pair

Notifications are off on a server without a key pair. `/notifications` then
says that they are not available.

Production's pair is in the GitHub secrets `WEB_PUSH_PUBLIC_KEY` and
`WEB_PUSH_PRIVATE_KEY`. Each deploy writes them to the server's `.env`. Keep the
pair: a new one ends every subscription until its visitor changes a topic on
`/notifications`.

For another server, such as staging, make a separate pair and put it in that
server's `.env`:

`php artisan tinker --execute='print_r(Minishlink\WebPush\VAPID::createVapidKeys());'`

`php artisan push:digest --dry-run` prints today's messages without sending them.

### Add a topic

1. Add it to `resources/data/push-topics.json`. The page and the validation
   read that file.
2. Queue `SendPush` with a `PushMessage` where the news happens. For news that
   editors publish in groups, add it to `DailyDigest` instead.
3. Regenerate the API spec, because the topic list is part of it.

## Where the site can notify

A review of every section on 2026-12-22. A section qualifies if something
changes, the visitor cannot know when, and the site has the data at that time.

### Built

`/muslim/prayer`, `/jobs`, `/promises`, `/govtcvs/movements`.

### Next, by value to the visitor

| Section | Notification | What it needs |
|---|---|---|
| `/crossings` | A crossing closes or opens again | **A bug fix first.** The page draws the bundled `crossings.json` and ignores the rows the server sends (`initialCrossings`). A status an admin saves reaches the API but not the page, so an alert would contradict it |
| Weather (home, `/roznama`, `/board`) | Heavy rain, snow, a storm or heat tomorrow, by governorate | A decision on the thresholds. `WeatherService::currentMany()` already returns tomorrow for many places in one call |
| `/muslim/adhkar` | Morning and evening reminder | Little: the same clock as `PrayerAlerts` |
| `/muslim/ramadan` | Suhoor and iftar | Little, before 2027-02-08. Fajr and Maghrib alerts cover part of it |
| Submissions: `/mishwar`, `/recipes`, `/transit/studio`, `/promises/suggest`, directory suggestions | "Your place was approved", or the reason it was not | A link from a subscription to an account. [mishwar-places.md](mishwar-places.md) lists this as a non-goal, so that decision must change first |
| `/games/arbaa`, daily pace | Your turn: a player has 24 hours per move | The same account link |
| `/games/chess`, `/games/tarneeb`, `/games/trix`, `/games/ludo`, `/games/barsis` | A friend joined your table | The same account link |
| `/admin` | A submission waits for review | The same account link. `AdminOverview::pendingCountsFor()` has the counts |

### Possible, lower value

| Section | Notification | Why it waits |
|---|---|---|
| `/tierlist` | A rank changed | `TierlistChangeDetector` finds it, but only when the X account is configured |
| `/polls` | A new poll opened | Rare. An announcement would cover it |
| `/changelog`, `/aman` | A new section, or an urgent fraud warning | Their content ships with the code. Needs an admin form that sends to everyone, with a confirmation step |
| `/roznama` events | Today's events in your governorate | A daily message for most followers, from an outside service |
| `/transit` | A route changed in your city | Needs a city choice. Changes are rare |
| `/recipes` | Recipe of the day | A reason to visit, not news |
| `/muslim/quran` | Daily reading reminder | A personal hour for each visitor |
| News feed (`/board`) | Headlines | High volume, and the publishers have their own apps |

### No reason to notify

- **Reference pages that change rarely:** `/phonebook`, `/govapps`,
  `/syofficial`, `/sites`, `/abroad`, `/ministries`, `/governorates`, `/house`,
  `/justice`, `/syid`, `/atlas`, `/wild`, `/ghars` and its pages, `/atlas/telecom`,
  `/syrian-contributors`.
- **`/currency`:** it converts old lira to new lira and has no live rate.
- **`/gov-web`:** the scan is monthly, so an outage alert would be weeks late.
- **Used alone, with nothing to wait for:** `/compass`, `/priorities`,
  `/alignment`, `/shawarma`, `/board`, `/aman/reels`, `/aman/simulator`,
  `/aman/fakenews`, `/aman/checklist`,
  `/games/solitaire`, `/games/2048`, `/games/officials`, `/games/jisr`, `/muslim/radio`,
  `/muslim/qibla`.
- **`/guesswho`:** both players are already in the room.
- **Outside this site:** answers, Codex, Joory, Jard, news, the president game
  and the flag replacer. They need their own subscription.
