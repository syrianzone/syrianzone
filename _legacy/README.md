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

The two built APKs of `mobile-2.0/` and the screenshots of `ios-app/` left Git
in #170. Commit `b78995b3` is the last one that has them:

```bash
git show b78995b3:_legacy/mobile-2.0/SyrianZone-Transit-1.0.apk > SyrianZone-Transit-1.0.apk
```
