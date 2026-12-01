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

## Format and lint

From `mobile/ios` (`brew install swiftformat swiftlint`):

```bash
swiftformat .
swiftlint
```

Both skip `SyrianZone/Generated`, which `scripts/generate.sh` owns.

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

`scripts/generate.sh --check` fails when `SyrianZone/Generated` no longer matches the spec.

## Adding a feature

1. Add the endpoint's `operationId` (from `openapi.json`) to `openapi-generator-config.yaml`.
2. Run `scripts/generate.sh`.
3. Add a closure to `APIClient`, and a typealias for its payload.
4. Create `Features/<Name>/<Name>Feature.swift` with the reducer (Dependencies, State, Action, Logic) and its view.
5. Add a case to `Route` and to `RouteView`, and a line in `AppSection.nativeRoutes` (`Core/Sections.swift`).
6. If the screen is a list whose rows open details, open them with `RouteLink(state:)` instead of `NavigationLink(state:)`, and add the screen to `Route.State.showsDetailsBeside`. Give its details a `parentSectionID`.

## Navigation

- **Narrow windows** (iPhone, a folded iPhone Duo, a slim iPad window): three tabs, Home, Sections and Search, each with its own stack.
- **Wide windows** (iPad, an unfolded iPhone Duo): a sidebar with Home, Search and every section, grouped as on the website.
  - Each section is its own tab (`SectionTab`).
  - A list sits in a column with the chosen row's screen beside it (`RouteStack`, `RouteLink`).
  - Website-only sections show their page inline.
- **Changing width** (rotation, Stage Manager, folding or unfolding): `AppFeature.widthChanged` moves the open section between the Sections stack and its sidebar tab, so nothing is lost.
- **One place for links:** every section link goes through `AppFeature.openSection`, and every URL through `AppFeature.openURL`.
- **Windows:** each window has its own store. What's kept with `@Shared` (favourites, saved items, settings) is shared across windows.
