# Syria Telecom Map (خريطة اتصالات سوريا)

Inertia page: `resources/js/Pages/TelecomMap/Index.tsx` · Route: `/telecom-map` · Domain data: `resources/js/Domain/telecomMap/`.

Interactive, RTL Arabic map of Syria's telecommunications as of late 2026: reported service status per governorate, fiber backbone segments, international cables and land routes, the planned SilkLink corridors, raw ITU BBmaps transmission data, Starlink usage, and 26 towns and border crossings on fiber routes.

## How it works

- Rendered inside `MainLayout` with `PageHeader`, `PageBody`, `ResponsiveTable`, `SeoHead` (via `resources/data/seo.json`), and full support for all 14 Syrian Zone themes (`hsl(var(--...))` tokens, light/dark).
- Governorate boundaries: reuses the shared Syria admin-1 GeoJSON asset at `public/assets/population/syr_admin1_opt.geojson` (the same map asset used by the Population Atlas, covering all 14 governorates including full Quneitra/Golan).
- Interactive SVG map (`resources/js/Pages/TelecomMap/TelecomSvgMap.tsx`) with layer toggles, regional zoom via `viewBox`, and full click + keyboard (`Enter`/`Space`) selection for governorates, fiber segments, and Starlink markers.
- Every governorate, fiber segment, and Starlink point opens details in the side panel with numbered links into the verified `SOURCES` list.

## Data classes

| Layer | Meaning |
|---|---|
| Service status | Editorial classification from published reports (outages, complaints, absent operators). Not a field measurement. |
| Fiber — confirmed | Listed in ITU BBmaps, or confirmed by a published outage/repair report. |
| Fiber — assumed | Drawn along main roads; no published route data. |
| ITU (≈2013) | Raw `trx_geocatalogue` segments: "in service" / "planned" at the time Syrian Telecom submitted the data (~2013). |
| SilkLink | Announced nodes and border points; corridors between them are schematic (official route unpublished). |
| Starlink | Points where reports document use or seizures; no licensed service as of Dec 2026. |

## Updating

Edit the typed datasets in `resources/js/Domain/telecomMap/data.ts` (`TELECOM_KPIS`, `GOVERNORATE_STATUS`, `FIBER_SEGMENTS`, `INTERNATIONAL_ROUTES`, `OPERATORS`, `TIMELINE`, `STARLINK_POINTS`, `STARLINK_TIMELINE`, `SOURCES`). Citations reference stable string `SourceId` keys, verified by `resources/js/Domain/telecomMap/projection.test.ts`.
