# Legacy mobile apps

These apps are retired. They are superseded by the native apps in
[`mobile/android`](../mobile/android) and [`mobile/ios`](../mobile/ios).

| Folder | What it was |
| --- | --- |
| `android/` | Bubblewrap TWA wrapper around the PWA |
| `ios-app/` | Expo / React Native iOS app |
| `mobile-2.0/` | Flutter app |

They are kept for reference only. CI does not build, lint or test them, and
nothing in the website or in `mobile/` depends on them. Scripts inside these
folders may still assume their old top-level location, so expect them to need
path fixes before they run.
