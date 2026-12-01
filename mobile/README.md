# Mobile

Native apps for [Syrian Zone](https://syrian.zone), built on the public `/api/v1` API.

| App | Stack | Docs |
|---|---|---|
| [`android/`](android/) | Kotlin, Jetpack Compose (Material 3), Hilt, Navigation 3 | [android/README.md](android/README.md) |
| [`ios/`](ios/) | SwiftUI + The Composable Architecture | [ios/README.md](ios/README.md) |

API models are generated from [`docs/reference/openapi.json`](../docs/reference/openapi.json), so the apps follow the backend's documented contract.
