# National Early Warning & Emergency Alerts (`/alerts`)

Automated integration with Syria's official national early warning feed operated
by the Ministry of Emergency and Disaster Management (**ClimWeb** / **OASIS CAP 1.2**).

## Overview

- **Public Hub**: `/alerts` — interactive hazard polygon map, active/upcoming
  warnings, searchable historical archive, and honest upstream sync status.
- **Alert Detail**: `/alerts/{slug}` — official Arabic description, highlighted
  safety instructions, affected areas & polygon map, Damascus-time validity
  window, CAP 1.2 metadata, chronological update/cancel history timeline,
  direct link sharing, server-rendered OG preview card (`/og/r/alert/{slug}.png`),
  and downloadable social share card (`BrandShareFrame` + `ShareImageDialog`).
- **Homepage Banner**: `Pages/Home/_components/EmergencyAlertsBanner.tsx` —
  refreshes `GET /api/v1/alerts/active` every minute while visible, keeping the
  homepage HTML edge-cacheable. The homepage displays current warnings.
  Feed health is displayed on the alerts hub and detail pages.

## Official Data Source & Ingestion

- **Feed URL**: `https://climweb.med.gov.sy/api/cap/rss.xml` (configurable via
  `config/alerts.php` / `ALERTS_CAP_RSS_URL`).
- **Portal**: `https://climweb.med.gov.sy/`.
- **SSRF Protection**: sync fetches HTTPS on the standard port only from hosts
  in `ALERTS_ALLOWED_HOSTS` (default `climweb.med.gov.sy`), pins validated public
  addresses, and disables redirects. Public alert source links use the same
  host allowlist.
- **XML Security**: RSS and CAP 1.2 documents are limited to 512 KiB. The
  parser disables external resolution and rejects DTDs.
- **Schedule**: `php artisan alerts:sync` runs every fifteen minutes in production
  (`routes/console.php`, `withoutOverlapping(14)`, `onOneServer()`).
- **Historical Backfill**: `php artisan alerts:import-cap {path}` ingests one
  CAP XML file or an entire directory of official CAP XML archives, preserving
  full chains and raw XML.

## CAP 1.2 Rules & Chain Semantics

1. **Public Actual Only**: only messages with `status="Actual"`,
   `scope="Public"`, and `msgType` in `Alert | Update | Cancel` are ingested.
   `Test`, `Exercise`, `System`, `Draft`, `Restricted`, `Private`, `Ack`, and
   `Error` messages are rejected.
2. **Idempotent Deduplication**: `identifier` (e.g. `urn:oid:2.49.0.1.760...`)
   is unique. Sync saves HTTP validators only after a complete pass. If an
   item cannot be fetched or parsed, the next pass retries even if the RSS
   body has not changed. Identical stored versions skip database writes.
3. **Version Retention & Chain Reconciliation**: every `Alert`, `Update`, and
   `Cancel` is stored permanently in `emergency_alerts` (including `raw_xml`).
   `EmergencyAlertSyncService::reconcileChains()` links versions via CAP
   `<references>` by sender, identifier, and timestamp, including when a
   referenced message arrives later. Versions share a timeline. An update or
   cancellation affects only the messages it references, so separate current
   branches of a timeline remain visible.
4. **Geometry**: `CapGeometry` converts CAP `<polygon>` (`lat,lon`) and
   `<circle>` (`lat,lon radius_km`) elements into RFC 7946 GeoJSON polygons
   (`[lon, lat]`), bounding boxes, and centroids for MapLibre rendering.
5. **Outage Transparency**: `emergency_alert_sources` tracks attempt/success
   timestamps, HTTP status, and consecutive failures. The UI distinguishes
   stale, failed, or uninitialized sync from a healthy feed. The hub and detail
   HTML bypass shared and offline caches because their status changes over time.

## Public API (`/api/v1/alerts`)

| Endpoint | Route Name | Purpose |
|---|---|---|
| `GET /api/v1/alerts` | `api.v1.alerts.index` | Filterable list (`scope`, `severity`, `category`, `governorate`, `status`, `from`, `to`, `q`, `include_superseded`) with counts & sync health |
| `GET /api/v1/alerts/active` | `api.v1.alerts.active` | Compact active/upcoming payload for the homepage banner & widgets (60s public cache + ETag) |
| `GET /api/v1/alerts/{slug}` | `api.v1.alerts.show` | Full alert detail, GeoJSON areas, safety instructions, and chronological `included.timeline` |

## Key Files

- Backend: `config/alerts.php`, `app/Models/EmergencyAlert.php`,
  `app/Models/EmergencyAlertSource.php`, `app/Services/Alerts/*`,
  `app/Console/Commands/SyncEmergencyAlerts.php`,
  `app/Console/Commands/ImportCapAlerts.php`,
  `app/Http/Controllers/EmergencyAlertController.php`,
  `app/Http/Controllers/Api/EmergencyAlertsApiController.php`,
  `app/Support/Seo/Preview/Resolvers/EmergencyAlertPreview.php`.
- Frontend: `resources/js/Domain/alerts/*`,
  `resources/js/Pages/Alerts/Index.tsx`, `resources/js/Pages/Alerts/Show.tsx`,
  `resources/js/Pages/Alerts/_components/*`,
  `resources/js/Pages/Home/_components/EmergencyAlertsBanner.tsx`.
