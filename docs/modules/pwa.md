# Installable app (PWA) and notifications

A visitor can put the site on a phone's home screen. It then opens in its own
window, from its own icon. A visitor can also ask for notifications, with no
account. On an iPhone, notifications work only after the install.

| Part | Where |
|---|---|
| Manifest, icons and install screenshots | `public/manifest.json`, `public/assets/icon-*`, `public/assets/apple-touch-icon-v3.png`, `public/assets/install/` |
| The apps of the games | `app` in `resources/data/games.json`, `app/Support/GameApps.php`, `resources/js/Lib/gameApps.ts`, `public/assets/games/apps/`. See "Game apps" |
| Offline cache | `public/sw.js` |
| Which steps to show, and when | `resources/js/Lib/installApp.ts` |
| When a card opens by itself | `resources/js/Components/AppCards.tsx`, in `Components/ConditionalLayout.tsx` |
| The install card, and the offer inside pages | `resources/js/Components/InstallCard.tsx`, `InstallBand.tsx` |
| The card after the install | `resources/js/Components/NotifyCard.tsx` |
| Notification topics | `resources/data/push-topics.json`, read by PHP and TypeScript |
| The page where a visitor picks topics | `/notifications`, `resources/js/Pages/Notifications/Index.tsx` |
| The browser's subscription | `resources/js/Domain/push/push.ts` |
| Rules, sending, digest, prayer alerts | `app/Services/Push/` |
| What the phone shows, and the tap | the `push` and `notificationclick` handlers in `public/sw.js` |

## Where the site offers the install

In the 30 days to 2026-12-23, 96% of visitors used a phone, two thirds of all
page views were `/govapps`, and a visit had 2.6 page views (`/stats`). So the
offer is on the pages people open, and it comes at a moment when the site was
already useful to them.

| Place | When |
|---|---|
| The card | By itself. See the table below |
| `/govapps`, after the 4th app; the homepage, after the 3rd group | Until «ليس الآن» or the install. Both are below the first screen, so nothing moves while the visitor reads |
| The top of the phone menu | Until the install. After «ليس الآن» it moves to the bottom of the menu, so the offer can still be found |
| `/notifications` on an iPhone | Always, because notifications need the install there |
| Chrome's own install dialog | It shows the `description` and `screenshots` of the manifest, like a store page |

The card waits for one of these signs. `InstallTrigger` names them, and the
`pwa_install_action` event reports which one opened the card:

| Sign | The card opens |
|---|---|
| `return_visit`: the last visit was more than 30 minutes ago | 5 seconds after the page loads |
| `pages`: the third page of a visit | 3 seconds after it opens |
| `came_back`: the visitor left for a store, a call or another site and came back | 2 seconds later |
| `time`: none of these | After 45 seconds on one page |

It does not open while the visitor types, has a dialog, the site popup or the
steps inside a page open, or is in another tab. It tries again every 5 seconds.

The card first says why, with a title about the section the visitor is in
(`PITCHES`). The steps come after a tap on «أضفها إلى شاشتي».

Keep to what is true. The offer does not promise a notification without the
choice on `/notifications`, and does not compare the site with an app store,
because native apps are on the way.

## The steps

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
- on transit and full-viewport pages, or in a game;
- on `/notifications`, which shows the same steps itself;
- while the analytics consent card waits for an answer;
- after «ليس الآن», for 14 days, then 30, then 90 each time;
- after an install or «أضفتها».

The answer is in `localStorage['sz-install-card']`: `done`, or the time in
milliseconds until which the card stays away and the number of refusals
(`1766500000000,2`). The offers inside pages follow the same answer.

A returning visitor gets the install card and not the site popup on that page
load. A new visitor gets the popup first.

Safari and the home screen app do not share storage. A visitor who installs on
iOS but does not press «أضفتها» sees the card in Safari again.

## After the install

The first launch from the home screen opens a card that invites the visitor to
`/notifications`. On an iPhone this is the first moment when notifications are
possible. The card needs a server with a key pair, a browser that can notify and
a visitor who was not asked yet. Its answer is in `localStorage['sz-notify-card']`, with the same quiet
periods.

iOS does not report an install. The event `first_open` with the guide `ios`
counts the first launch instead, once for each device
(`localStorage['sz-first-open']`).

## Game apps

Each game in `resources/data/games.json` that has an `app` can be installed as an
app of its own: its name, its icon and its color, and it opens in the game. The
page of a game, and every page under it, names that app instead of the site in
three tags of `resources/views/app.blade.php`: the manifest
(`/games/<game>/manifest.json`), the `apple-touch-icon` and the color of the
phone's bar. `setPageGame()` in `Lib/installApp.ts` keeps them right when the
visitor moves between pages, because a phone reads them at the moment of the
install.

| Place | When |
|---|---|
| The end of a match (`GameAppAtEnd`, in all the end panels) | Until «ليس الآن», the install or «أضفتها». Decided as the panel opens, so nothing moves in it. Hidden on a phone too short for it |
| «خيارات» in every game (`GameAppInMenu`) | Always, for whoever looks for it |

Nothing opens over a table. For this reason the site's own card stays away from
the games, and the offers of the site (`InstallBand`) say nothing on a page that
would install a game.

Design decisions:

- **The scope is the game's own path**, not `/`. With one scope for all, the first
  installed game would take every link to the site, and Chrome would not offer a
  second one. A page outside the path, such as `/games`, opens inside the game's
  window with the browser's thin address bar.
- **On Android the offer needs Chrome's own event.** A browser that does not send
  it has the game already, has the whole site, or cannot install. Written steps
  would be wrong for the first two.
- **Each game has its own answer**, in `localStorage['sz-game-app-<slug>']`, with
  the same quiet periods.
- **An iPhone app starts empty.** Safari does not share its storage with the home
  screen, so the record and the saved match stay in Safari. On Android both share
  them.
- **An installed window hides the site's bar and footer** over a game
  (`display-mode` in `world.css`), so nothing scrolls the table away. The way back
  to `/games` is in the game's own header.

To add one: give the game `app` with an icon name and the `--world-deep` color of
its world (`world.test.ts` compares them), and put six files in
`public/assets/games/apps/`: `<icon>-192.png` and `<icon>-512.png`, the same two as
`<icon>-maskable-…`, `<icon>-shot-1.jpg` and `<icon>-shot-2.jpg`. An icon fills its
square without transparency. What matters in a maskable one stays inside a circle of
two thirds of its width: the standard promises 80%, but an Android home screen showed
no more. The screenshots are 780x1688, without the site's bar.

## Install screenshots

Chrome on Android shows up to 5 screenshots, all of one size and no taller than
2.3 times their width. `tests/Feature/Pwa/ManifestTest.php` checks this. They are
real pages at 400x860 with a device scale of 2.5, saved as JPEG (a game's are 390x844
at 2). Give a new one a
new file name. Do not use `/govapps`: its state emblems would make the dialog
look like an official app.

## Saved copies

`public/sw.js` keeps the pages and the public answers a visitor opened. Rules:

- **A page load waits four seconds for the network**, then the saved copy opens
  and the late answer refreshes it for the next visit. Only a page drawn for a
  guest opens this way (`X-Guest-Page`, set by `PublicHtmlEdgeCache`), so nobody
  sees the page of an account that has signed out. Without internet, any saved
  page opens. A page that answers 404 or 410 loses its saved copy.
- **A saved page says so**, also when a link inside the site opens it. The worker
  puts the date into the page's data (`props.savedCopyAt`), and
  `Components/SavedCopyNotice.tsx` prints it with a button to reload.
- **A saved page about one day checks the day** (`savedOnAnotherDay` in
  `Lib/savedCopy.ts`): `/muslim/prayer` drops the times it was saved with.
- **Answers for one day** (`TODAY_API_PATHS`: prayer times, today's events, the
  recipe of the day) are used only on the day they were saved, in Syria. After
  that the page shows its own failure message instead of an earlier day.
- **The weather is never saved.** An old reading looks like the current one.
- The news headlines come from the network; the saved copy opens only without
  internet, and each headline carries its date.
- Every other public answer shows the saved copy first and refreshes it.

`resources/js/Components/savedCopy.test.ts` checks these.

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
| `/crossings` | A crossing closes or opens again | Little: the page and the API read the same rows, so an alert would agree with both |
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
  `/atlas/my-town`,
  `/syrian-contributors`.
- **`/currency`:** it converts old lira to new lira and has no live rate.
- **`/gov-web`:** the scan is monthly, so an outage alert would be weeks late.
- **Used alone, with nothing to wait for:** `/compass`, `/priorities`,
  `/alignment`, `/shawarma`, `/board`, `/aman/reels`, `/aman/simulator`,
  `/aman/fakenews`, `/aman/checklist`,
  `/games/solitaire`, `/games/2048`, `/games/microbus`, `/games/tawla`, `/games/kahraba`, `/games/siniyeh`, `/games/officials`, `/games/jisr`, `/muslim/radio`,
  `/muslim/qibla`.
- **`/guesswho`:** both players are already in the room.
- **Outside this site:** answers, Codex, Joory, Jard, news, the president game
  and the flag replacer. They need their own subscription.
