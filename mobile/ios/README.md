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
SyrianZone/
  App/        AppFeature (root), Route (every pushable screen)
  Core/       APIClient dependency, shared views and helpers
  Features/   one folder per website feature: reducer + view
  Generated/  OpenAPI types + client — never edit by hand
```

## API models are generated

Request and response types come from the backend's spec, `docs/reference/openapi.json`, via Apple's [swift-openapi-generator](https://github.com/apple/swift-openapi-generator). Only the operations listed in `openapi-generator-config.yaml` are generated. `Core/APIClient.swift` gives the generated payloads short names (`Crossing`, `PromiseDetail`, …) and exposes one closure per endpoint as a TCA dependency.

`scripts/generate.sh --check` fails when `SyrianZone/Generated` no longer matches the spec.

## Adding a feature

1. Add the endpoint's `operationId` (from `openapi.json`) to `openapi-generator-config.yaml`.
2. Run `scripts/generate.sh`.
3. Add a closure to `APIClient`, and a typealias for its payload.
4. Create `Features/<Name>/<Name>Feature.swift` with the reducer (Dependencies, State, Action, Logic) and its view.
5. Add a case to `Route` and to `RouteView`, and a row in `HomeView`.
