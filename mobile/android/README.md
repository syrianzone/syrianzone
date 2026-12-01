# Syrian Zone — Android

Native Android app for المساحة السورية, written in Kotlin with Jetpack Compose and Material 3 on the public `/api/v1` API.

- **Architecture:** MVVM. One Hilt `ViewModel` per screen exposes a `StateFlow`, and small repositories sit over the generated Retrofit client.
- **Navigation:** Navigation 3, with one back stack per tab. The tabs are Home, one section the person chooses in Settings (the Roznama by default, or none), and Sections. `NavigationSuiteScaffold` shows them as a navigation bar on phones and a rail on tablets and foldables, and the list-detail scene puts the crossing and place lists beside their details on wide screens.
- **Look:** the website's own themes (the 15 from `/v1/bootstrap`, with the automatic one following the device's dark setting) and its colourful section icons. On Android 12+ the wallpaper's colours (Material You) are offered too.
- **Platform:** Android 8 (API 26) and up, edge-to-edge, predictive back, and an RTL Arabic UI.
- **Web sections:** sections without a native screen open in a Custom Tab.

## Setup

Requirements: JDK 17+ and the Android SDK (Android Studio installs both), plus [Bun](https://bun.sh) and jq for `scripts/generate.sh`.

```bash
brew install --cask android-studio android-commandlinetools
brew install oven-sh/bun/bun jq
sdkmanager "platform-tools" "emulator" "platforms;android-37.2" "build-tools;36.1.0" \
  "system-images;android-37.0;google_apis_playstore;arm64-v8a"
avdmanager create avd -n SyrianZone -k "system-images;android-37.0;google_apis_playstore;arm64-v8a" -d pixel_9
```

To build from the command line, point Gradle at the SDK. Either export `ANDROID_HOME` (Android Studio uses `~/Library/Android/sdk`) or create `local.properties` with `sdk.dir=…`, which is gitignored. Opening `mobile/android` in Android Studio writes `local.properties` for you.

## Build, run, check

From `mobile/android`:

```bash
./gradlew :app:assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:installDebug      # onto the running emulator or device
./gradlew spotlessApply          # format (ktlint + Compose rules)
./gradlew spotlessCheck :app:lintDebug :app:testDebugUnitTest
```

Android Lint treats warnings as errors, and `app/lint.xml` lists the few deliberate exceptions. ktlint skips `api/src/main/kotlin`, which the generator owns.

## API client is generated

The client in `api/src/main/kotlin` (Retrofit interfaces plus kotlinx.serialization models) is generated from the backend's spec, `docs/reference/openapi.json`. The generator is [openapi-generator](https://openapi-generator.tech)'s `kotlin` generator with the `jvm-retrofit2` library, pinned in `gradle/libs.versions.toml` and run through Gradle.

- Only the operations listed in `api/operations.txt` are generated. `scripts/filter-spec.jq` cuts the spec down to them first.
- `scripts/generate.sh` regenerates the client and two sets of bundled web data: `app/src/main/assets/roznama.json`, the Roznama data the web bundles (holidays, Ramadan dates, prayer methods and weather labels), and `app/src/main/assets/section-icons`, the site's section icons (`public/assets/icons/modules`, light and dark SVGs, drawn by Coil).
- `scripts/generate.sh --check` fails when any of them is out of date. It is meant for CI.
- `core/network/Api.kt` gives the generated payloads short names (`Crossing`, `PlaceDetail`, …).

Two generator quirks are handled in the app rather than by editing generated code:

- Retrofit writes enum query parameters with `toString()`, which gives the Kotlin constant name (`deirMinusEzMinusZor`, `_3`). `EnumQueryConverterFactory` sends the wire value instead.
- A property named `entries` is generated as `propertyEntries` (as in `Phonebook.propertyEntries`).

`ApiContractTest` decodes live responses, kept in `app/src/test/resources/fixtures`, with the generated models. After the API changes, refresh the fixtures with `scripts/capture-fixtures.sh`, which paces its requests.

`app/src/main/assets/site.json` is the site's navigation and themes, which the app ships for its first, offline launch. After that, the app refreshes both from `/v1/bootstrap` at most once a day. To update the bundled copy:

```bash
curl -s -A SyrianZoneAndroid https://syrian.zone/api/v1/bootstrap | jq '{navigation: .data.navigation, themes: .data.themes}' > app/src/main/assets/site.json
```

## Data use

Internet in Syria is slow and paid by the megabyte, so the app tries hard not to waste requests:

- One OkHttp client with a 32 MB disk cache that honours the server's `Cache-Control` and `ETag` headers, so a repeat visit costs a 304 or nothing.
- When offline, GET requests are answered from the cache, up to a month old.
- Images go through Coil, sharing that client and keeping a disk cache.
- The phonebook and crossings are each a single cached request, and their search runs on the device.
- Search, and place search, wait for a pause in typing before calling the server.

## Layout

```
api/                     generated API client (JVM module); operations.txt picks the operations
scripts/                 generate.sh, filter-spec.jq, export-roznama-data.ts, export-section-icons.sh, capture-fixtures.sh
app/src/main/java/zone/syrian/android/
  navigation/            destinations, per-tab back stacks, the adaptive app frame
  core/network/          OkHttp/Retrofit (caching, offline fallback), payload aliases
  core/data/             preferences (DataStore), the site snapshot (sections and themes), pins and recents
  core/designsystem/     Material 3 theme from the website's themes (or the wallpaper's colours)
  core/ui/               shared composables, Custom Tabs and other hand-offs
  core/util/             Arabic search folding, Damascus time
  feature/<name>/        one folder per feature: ViewModel + screens
```

## Adding a feature

1. Add the endpoint's `operationId` to `api/operations.txt`, then run `scripts/generate.sh`.
2. Add short type aliases in `core/network/Api.kt` and a `provide…Api` in `NetworkModule`.
3. Create `feature/<name>/` with a `ViewModel` and its screen.
4. Add a destination in `navigation/Destinations.kt` and an `entry<…>` in `SyrianZoneApp`.
5. Map the website's section id to the destination in `AppSection.nativeDestinations`, so the section opens natively from Home, Sections and Search and can be chosen as the navigation-bar tab.
