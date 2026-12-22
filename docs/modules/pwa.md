# Installable app (PWA)

A visitor can put the site on a phone's home screen. It then opens in its own
window, from its own icon.

| Part | Where |
|---|---|
| Manifest and icons | `public/manifest.json`, `public/assets/icon-*`, `public/assets/apple-touch-icon-v3.png` |
| Offline cache | `public/sw.js` |
| Which steps to show, and when | `resources/js/Lib/installApp.ts` |
| The card | `resources/js/Components/InstallCard.tsx`, loaded by `Components/ConditionalLayout.tsx` |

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
- in the native apps. The iOS app's web view has no `Safari/` token, and the
  Android app's Custom Tab has an `android-app://zone.syrian.` referrer;
- on transit and full-viewport pages, or in a game's focus mode;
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
