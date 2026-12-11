# Syrian Zone — iOS

Native iOS app built with SwiftUI and [The Composable Architecture](https://github.com/pointfreeco/swift-composable-architecture) (TCA), on top of the public `/api/v1` API.

## Setup

Requirements: Xcode 26+ (built with Xcode 27; iOS 18 deployment target), [XcodeGen](https://github.com/yonaskolb/XcodeGen) 2.46+, [Bun](https://bun.sh) for the compass and Roznama data exports, and jq.

```bash
brew install xcodegen oven-sh/bun/bun jq
mobile/ios/scripts/generate.sh
open mobile/ios/SyrianZone.xcodeproj
```

`SyrianZone.xcodeproj` is generated from `project.yml` and not tracked (only its `Package.resolved` is). Run `scripts/generate.sh` after pulling changes to `project.yml`.

To run on a device, copy `Config/Local.xcconfig.example` to `Config/Local.xcconfig` and set your `DEVELOPMENT_TEAM`. Don't set the team in Xcode's UI: the next `xcodegen generate` would drop it.

## Sign-in (optional)

Sign-in with Google is hidden unless the build has a Google OAuth **iOS** client. To enable it, set both values in `Config/Local.xcconfig` (see `Config/Local.xcconfig.example`):

```
GOOGLE_IOS_CLIENT_ID = 1234-abc.apps.googleusercontent.com
GOOGLE_REVERSED_CLIENT_ID = com.googleusercontent.apps.1234-abc
```

- The client is created in Google Cloud Console (APIs & Services → Credentials → OAuth client ID → iOS) for bundle ID `zone.syrian.ios`.
- The backend must accept it too: add the client ID to `GOOGLE_ALLOWED_CLIENT_IDS`, or `/v1/auth/google/token` refuses the token.
- The app doesn't use Google's SDK. `Core/Auth/GoogleOAuth.swift` runs the OAuth flow for installed apps (authorization code with PKCE) in `ASWebAuthenticationSession`, so the reversed client ID needn't be registered as a URL type.
- `Core/Auth/AccountClient.swift` exchanges Google's ID token at `/v1/auth/google/token`, keeps the app's token in the Keychain, and refreshes it within a week of expiry. Only its own requests carry the token, so the public API's responses stay cacheable.
- Mishwar saves sync both ways on sign-in and from Settings; nothing is deleted on either side.

## Format and lint

From `mobile/ios` (`brew install swiftformat swiftlint`):

```bash
swiftformat .
swiftlint
```

Both skip `SyrianZone/Generated`, which `scripts/generate.sh` owns.

## Tests

`SyrianZoneTests` holds the unit tests ([Swift Testing](https://developer.apple.com/documentation/testing), hosted by the app, `@testable import SyrianZone`). Run them from Xcode with ⌘U, or:

```bash
xcodebuild test -project SyrianZone.xcodeproj -scheme SyrianZone -destination 'platform=iOS Simulator,name=iPhone 18 Pro' -skipMacroValidation
```

Logic with rules of its own (a rules engine, a parser, a schedule) gets a test here. Keep new logic of that kind in files that import only Foundation, so it can also be compiled and tested off a Mac. The link table is the exception: it builds feature states, so its test needs the app.

## CI

`.github/workflows/ios.yml` runs on every PR that touches `mobile/ios` or the API spec:

- **generated files & scope** (Linux): runs `scripts/generate.sh --check` (with cached `Tools/.build`) to verify `Generated/`, `Resources/` and `SectionIcons/` match `docs/reference/openapi.json` and the web data. If a PR only touched `docs/reference/openapi.json` and not `mobile/ios/`, the macOS jobs are skipped once this check passes.
- **lint** (Linux): SwiftFormat and SwiftLint, the versions pinned in the workflow.
- **build & unit tests** (macOS, Xcode 27, single runner): builds the app once with cached SwiftPM packages and `DerivedData`, fails on any warning in the app's own sources, and runs the unit tests on `iPhone 18 Pro`.
- **screenshots** (macOS, Xcode 27, one job per phone): reuses the built `SyrianZone.app` artifact from `build & unit tests` without recompiling and runs `scripts/screenshots.sh`. On PRs, add the `ios-screenshots` label to trigger it (both phones); on `workflow_dispatch`, it runs unless `links=none`.

`scripts/screenshots.sh` opens every link in `scripts/screenshot-links.txt` on an iPhone 18 Pro and an iPhone Duo simulator and saves a PNG per screen. It fails when the app dies on a link, or when a link shows the same picture as the screen before it, so it is also a smoke test. In CI the PNGs are the artifacts `ios-screenshots-iphone-18-pro` and `ios-screenshots-iphone-duo`. The iPhone Duo has two displays, so each of its screens has two PNGs.

The script starts the app once per link with the launch argument `-link syrianzone://<link>`, which only a Debug build reads (`AppView`). The build stops itself when that link does not open its screen, so a wrong link fails the run. `xcrun simctl openurl` would stop at the system's "Open in the app?" question. A new screen adds its link to `scripts/screenshot-links.txt`.

The simulators are named `ci iPhone 18 Pro` and `ci iPhone Duo`. `scripts/simulator.sh` creates each one the first time and reuses it after that, because a first boot takes minutes.

To run the job on a branch that has no PR, and open only some screens:

```bash
gh workflow run ios.yml --ref my-branch -f links='crossings promises/9'
gh workflow run ios.yml --ref my-branch -f links='crossings' -f phones=both
```

An empty `links` opens every screen. `links=none` skips the screenshots. A run from the command line uses the iPhone 18 Pro only, unless `phones` says `iPhone Duo` or `both`: the macOS runners are few. A PR with the `ios-screenshots` label runs both.

To run the same check on a Mac:

```bash
scripts/ci.sh 'iPhone 18 Pro' 'iPhone Duo'
scripts/ci.sh --links 'crossings promises/9' 'iPhone 18 Pro'
```

To run only the screenshots after a simulator build:

```bash
scripts/screenshots.sh path/to/SyrianZone.app screenshots 'iPhone 18 Pro' 'iPhone Duo'
LINKS='crossings promises/9' scripts/screenshots.sh path/to/SyrianZone.app screenshots 'iPhone 18 Pro'
```

## Layout

```
project.yml                     XcodeGen spec (one app target, one module)
openapi-generator-config.yaml   which API operations become Swift
scripts/generate.sh             regenerates API types + the Xcode project
Tools/                          pins swift-openapi-generator (not part of the app)
Config/                         xcconfigs; Local.xcconfig is per-developer
Icon/AppIcon.icon               the app icon (Icon Composer document)
SyrianZone/
  App/        AppFeature (root), Route (every pushable screen)
  Core/       APIClient dependency, shared views and helpers
  Features/   one folder per website feature: reducer + view
  Generated/  OpenAPI types + client — never edit by hand
```

## App icon

`Icon/AppIcon.icon` is a layered [Icon Composer](https://developer.apple.com/icon-composer/) document, added to the target in `project.yml`. Its three layers come from the site's coloured mark, `public/assets/favicon-v2.svg` (the ring mark of `mark-v2.svg`): `outer-ring.svg`, `inner-arc.svg` and `squares.svg` under `Icon/AppIcon.icon/Assets/`, each a 1024 pt canvas. The document also sets the background gradient and the dark and tinted (mono) appearances.

To edit it, open `Icon/AppIcon.icon` in Icon Composer (`/Applications/Xcode.app/Contents/Applications/Icon Composer.app`), change it and save; the next build picks it up. Never edit the logo under `public/` for the app: change the layer SVGs here. To preview a rendition without the app:

```bash
"/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool" Icon/AppIcon.icon --export-image --output-file icon.png --platform iOS --rendition Dark --width 1024 --height 1024 --scale 1
```

## Section icons

The sections use the website's own icons. `scripts/generate.sh` copies `public/assets/icons/modules` (a light and a dark SVG per section, plus the aliases in its `manifest.json`) into `SyrianZone/Assets.xcassets/SectionIcons`, and a section shows the one named by its `iconKey` from the site navigation. Sections the website has no icon for fall back to an SF Symbol in `Core/Sections.swift`. Don't edit `SectionIcons` by hand: change the website's icons and rerun the script.

## API models are generated

Request and response types come from the backend's spec, `docs/reference/openapi.json`, via Apple's [swift-openapi-generator](https://github.com/apple/swift-openapi-generator). Only the operations listed in `openapi-generator-config.yaml` are generated. `Core/APIClient.swift` gives the generated payloads short names (`Crossing`, `PromiseDetail`, …) and exposes one closure per endpoint as a TCA dependency.

The generator reads a patched copy of the spec. `scripts/openapi-patch.jq` holds each patch and the reason for it: places where the generator, or the spec itself, cannot say what the server does. Remove a patch when the backend's spec says the same thing.

`scripts/generate.sh --check` fails when `SyrianZone/Generated` no longer matches the spec.

## Adding a feature

1. Add the endpoint's `operationId` (from `openapi.json`) to `openapi-generator-config.yaml`.
2. Run `scripts/generate.sh`.
3. Add a closure to `APIClient`, and a typealias for its payload.
   A feature with several endpoints keeps a client of its own in its folder instead: a `@DependencyClient` built on `Client.site` (public), or on `AccountSession.shared` for signed-in calls (call `renewIfNeeded()` first and throw `refused()` on a 401).
4. Create `Features/<Name>/<Name>Feature.swift` with the reducer (Dependencies, State, Action, Logic) and its view.
5. Add a case to `Route` and to `RouteView`, its links to `App/Route+Links.swift`, and a line in `AppSection.nativeRoutes` (`Core/Sections.swift`).
6. If the screen is a list whose rows open details, open them with `RouteLink(state:)` instead of `NavigationLink(state:)`, and add the screen to `Route.State.showsDetailsBeside`. Give its details a `parentSectionID`.

## Offline and data use

Syria's connections are slow and paid by the megabyte, so the app asks for as little as it can:

- **Saved answers.** `Core/Offline/ResponseCache.swift` keeps the last successful answer of every screen in Application Support. A screen shows it at once and, when it's older than its policy allows (`CachePolicy`: live 10 min, hourly, daily, weekly), refreshes it in the background. Pull to refresh always asks. Features load through `Effect.cached(key, policy:, force:, fetch:loaded:failed:)`.
- **Clear indicators.** A bar under the navigation bar says when the device is offline (`OfflineBar`). A screen whose refresh failed says it shows a saved copy and how old it is (`.freshness(key)`).
- **HTTP caching.** Requests still go through a 128 MB disk `URLCache`, so ETags turn repeat requests into 304s. Contributors, hotels and the atlas now send ETags too.
- **Bundled data.** Pages whose content ships with the site are bundled by `scripts/export-app-data.ts` and need no request at all: the Quran text, the imsakiya, the currency facts, the visual identity, the fake-news claims, the games list, the priorities and justice content (refreshed weekly from `/v1/priorities` and `/v1/justice`), the governorates table and the transit palette.
- **Per-day data.** Prayer times and events are kept per day, so a saved copy never stands in for another day's.
- **Settings → للاستخدام دون اتصال** shows how much is saved and clears it.

Debug builds never send fake-news answers or results, so testing can't change the public statistics.

## Navigation

- **Narrow windows** (iPhone, a folded iPhone Duo, a slim iPad window): three tabs, Home, Sections and Search, each with its own stack.
- **Wide windows** (iPad, an unfolded iPhone Duo): a sidebar with Home, Search and every section, grouped as on the website.
  - Each section is its own tab (`SectionTab`).
  - A list sits in a column with the chosen row's screen beside it (`RouteStack`, `RouteLink`).
  - Website-only sections show their page inline.
- **Changing width** (rotation, Stage Manager, folding or unfolding): `AppFeature.widthChanged` moves the open section between the Sections stack and its sidebar tab, so nothing is lost.
- **One place for links:** every section link goes through `AppFeature.openSection`, and every URL through `AppFeature.openURL`.
- **Windows:** each window has its own store. What's kept with `@Shared` (favourites, saved items, settings) is shared across windows.
