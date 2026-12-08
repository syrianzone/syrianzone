# Syria Telecom Map (خريطة اتصالات سوريا)

Static page: `public/telecom-map/index.html` · Served at `/telecom-map/` · No backend, no database, no build step.

Interactive, RTL Arabic map of Syria's telecommunications as of late 2026: reported service status per governorate, fiber backbone segments, international cables and land routes, the planned SilkLink corridors, raw ITU BBmaps transmission data, Starlink usage, and 26 towns and border crossings on fiber routes.

## How it works

- One self-contained HTML file (inline CSS, JS, SVG and data). Only Google Fonts (IBM Plex Sans Arabic) loads from outside.
- Governorate boundaries: Natural Earth admin-1 (public domain), simplified and embedded.
- Light and dark themes via `light-dark()`; layers toggle with buttons; region zoom via `viewBox`.
- Every governorate, fiber segment and Starlink point opens a side panel with numbered sources; the full source list is at the bottom of the page.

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

Edit the data arrays near the top of the `<script>` block (`D`, `SEG`, `ROUTES`, `OPS`, `TL`, `STAR`, `STL`, `SRC`). Source references are 1-based indexes into `SRC`.
