# Syrian Zone: Transit Module Deep Dive Map

This document maps out the architecture of the **Syrian Transit (ترانزيت)** module. It covers the geospatial database schema, geographical queries, client-side mapping layers, state management, and the lifecycle workflows of route creations and moderations.

---

## 1. Geospatial Database Schema & Models

The Transit backend uses MySQL/MariaDB with **Spatial (PostGIS-compatible) extensions** to store and query coordinates, geometries, and polygons.

```mermaid
erDiagram
    CITIES {
        string id PK
        string name_ar
        string name_en
        point center
        polygon bounds
        int zoom
        string status
    }
    ROUTES {
        string id PK
        string city_id FK
        string name_ar
        string name_en
        int color_index
        int price_old
        int price_new
        string status
    }
    ROUTE_GEOMETRIES {
        int id PK
        string route_id FK
        geometry geometry "LINESTRING or MULTILINESTRING"
    }
    STOPS {
        string id PK
        string city_id FK
        string name_ar
        point geometry
    }
    ROUTE_STOP {
        string route_id FK
        string stop_id FK
        int order
    }
    ROUTE_DRAFTS {
        int id PK
        int user_id FK
        string city_id FK
        string name_ar
        string name_en
        int price
        text notes
        json geojson
        string status "pending | approved | rejected"
        text rejection_reason
    }

    CITIES ||--o{ ROUTES : "contains"
    CITIES ||--o{ STOPS : "contains"
    CITIES ||--o{ ROUTE_DRAFTS : "collects"
    ROUTES ||--|| ROUTE_GEOMETRIES : "has path"
    ROUTES ||--o{ ROUTE_STOP : "maps"
    STOPS ||--o{ ROUTE_STOP : "maps"
```

### Database Tables Breakdown
1.  **`cities`**: Defines active operational boundaries.
    *   `center` (`POINT`): Map initial focal coordinates.
    *   `bounds` (`POLYGON`): Geofence limits.
2.  **`routes`**: Represents transit line metadata (Service paths).
3.  **`route_geometries`**: Segregated table storing geographic tracks.
    *   `geometry` (`GEOMETRY`): Stores coordinates for `LineString` or `MultiLineString` paths.
4.  **`stops`**: Points of passenger boarding.
    *   `geometry` (`POINT`): Geographic coordinate.
5.  **`route_stop`**: Pivot table mapping routes to stops.
    *   `order` (`INTEGER`): Visual traversal sequence of stops on the route.
6.  **`route_drafts`**: Stores community submissions from the **Transit Studio**.
    *   `geojson` (`JSON`): Complete client-designed map collection combining paths and points.

---

## 2. SQL & Spatial Operations

The backend performs advanced PostGIS spatial queries to handle search, geo-decoding, and distance lookups:

### A. Arabic name search
`GET /api/v1/transit/search?q=…` matches `routes.name_ar_fold` / `stops.name_ar_fold` with the folded query (`App\Support\ArabicSearch::fold()`), so «احمد» finds «أحمد» and «صلاه» finds «صلاة»; ids, `city_id` and `name_en` are compared with the raw query. The fold is stored on write by `App\Models\Concerns\FoldsSearchColumns` (`App\Support\SearchFold::COLUMNS`), never computed in SQL.

### A. Distance Calculation (Nearby Stops)
Finds all bus stops within $R$ meters (default: 500m) of the user's location coordinates.
*   **API**: `GET /api/v1/stops/nearby?lat=33.513&lng=36.291`
*   **SQL Logic** (`TransitController@getNearbyStops`):
    ```sql
    SELECT id, name_ar, city_id, ST_AsGeoJSON(geometry) as geojson 
    FROM stops 
    WHERE ST_Distance_Sphere(geometry, ST_GeomFromText('POINT(lng lat)')) <= radius
    ```

### B. GeoJSON Rendering (Map Data Load)
Instead of retrieving raw columns, Laravel converts database geometric fields into GeoJSON-compliant strings at query time, and `TransitPresenter` turns each row into its Feature.
*   **API**: `GET /api/v1/transit/cities/{id}/map-data`
*   **SQL Logic** (`TransitController@getMapData`):
    ```sql
    -- Load route paths
    SELECT routes.*, ST_AsGeoJSON(route_geometries.geometry) as geojson
    FROM route_geometries
    INNER JOIN routes ON route_geometries.route_id = routes.id
    WHERE routes.city_id = ? AND routes.status = 'published';

    -- Load stop locations
    SELECT id, name_ar, ST_AsGeoJSON(geometry) as geojson
    FROM stops
    WHERE city_id = ?;
    ```

### C. The user's location
The city map does not own geolocation: «أظهر موقعي» calls
`Domain/location`'s `resolveGps()`, stores the fix with `setGeo()` and then keeps
a watch only for live dot updates. The stored point is the same one the prayer
timings and the weather act on, and a point resolved from those settings reaches
the map through `LOC_CHANGED_EVENT`.

---

## 3. Client-Side Mapping & Layering (MapLibre GL)

The map canvas loads vector tiles using MapLibre GL and layers them in order of rendering priority.

```
+-------------------------------------------------------+
|  Top: NearbyTransitDrawer / GlobalSearchBox (UI overlays) |
+-------------------------------------------------------+
|  Layer 5: UserLocationLayer (Active GPS position)      |
+-------------------------------------------------------+
|  Layer 4: StopsLayer (Interactive red/blue stop dots) |
+-------------------------------------------------------+
|  Layer 3: RouteLayer (Active / Highlighted Route path) |
+-------------------------------------------------------+
|  Layer 2: Background reference lines (Opacity 0.22)   |
+-------------------------------------------------------+
|  Layer 1: MapLibre Base Vector (theme's basemap style) |
+-------------------------------------------------------+
```

### Style Scheme
Every MapLibre map (city map, admin, studio) resolves its basemap through
`Components/map/resolveStyle.ts`: `light-vector.json` for a light scheme and
`dark-matter-vector.json` for a dark one, both hosted under
`public/styles/styles/` so no API key or third party is involved. The canvas is
created by `Components/map/createMap.ts` (RTL text plugin, compact attribution +
navigation controls) and restyles the live instance with `setStyle` when the
visitor switches theme — the camera, the loaded GeoJSON and the current
selection survive the switch.

### Hover and Selection Store (`useMapStore.ts`)
Tracks the user's interactions with map entities:
*   `selectedRouteId` (string | null): The currently selected service line. Triggers focus fitting on that specific line.
*   `hoveredStopId` (string | null): Active stop marker highlighted.
*   `mapBounds` (`[[number, number], [number, number]]`): Dynamic map bounding coordinates.

---

## 4. Workflows

### A. Community Contribution Lifecycle (Transit Studio)

```mermaid
sequenceDiagram
    autonumber
    actor Contributor as Contributor Browser
    participant Store as Zustand (useStudioStore)
    participant Map as MapLibre Canvas
    participant BE as Laravel API
    actor Admin as Admin Portal

    Contributor->>Store: 1. Select City (Step 1)
    Store->>Map: Update bounding box focus
    Contributor->>Map: 2. Draw route path (Step 2 - LineString)
    Map->>Store: Save path coordinates
    Contributor->>Map: 3. Plot stops (Step 3 - Points)
    Map->>Contributor: Open inline name dialog
    Contributor->>Store: Save Stop names & coordinates
    Contributor->>Store: 4. Fill details (Step 4 - Name, Price, Notes)
    Contributor->>Store: 5. Submit contribution (Step 5)
    Store->>BE: POST /api/v1/transit/studio/routes (Send combined GeoJSON)
    BE->>BE: Create RouteDraft record (status: pending)
    BE-->>Contributor: Response OK with Draft ID
    BE->>Admin: Sync new draft in list
```

#### Detailed Studio States (`useStudioStore.ts`)
*   `WizardStep`: 1 (City Select) $\rightarrow$ 2 (Draw Line) $\rightarrow$ 3 (Add Stops) $\rightarrow$ 4 (Details) $\rightarrow$ 5 (Review).
*   `drawnLine`: `[longitude, latitude]` arrays.
*   `stops`: Objects consisting of `id: Date.now()`, coordinate array, and localized `nameAr`.

---

### B. Admin Moderation Lifecycle (Transit Admin)

The canonical Transit Admin console lives at **`/admin/transit`** (wrapped by `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx`; the legacy `/transit/admin` path is kept working for backwards compatibility). Pending route drafts also surface in the cross-section inbox at `/admin/suggestions` for moderators holding `transit.review_drafts` (scoped via `allowedTransitCities()`).

The Admin section verifies community drafts and converts them into published database routes in a single database transaction.

```mermaid
stateDiagram-v2
    [*] --> Pending : Contribution Submitted
    
    state Pending {
        [*] --> ListShow : Load in Sidebar
        ListShow --> MapPreview : Admin selects Draft
        MapPreview --> RefLinesOverlay : Load existing routes (yellow)
        RefLinesOverlay --> DraftPathOverlay : Draw draft (orange)
    }

    Pending --> Approved : "Admin clicks 'Approve'"
    Pending --> Rejected : "Admin clicks 'Reject'"

    state Approved {
        [*] --> DbTxBegin : DB Transaction Start
        DbTxBegin --> GenerateRouteId : Generate Slug ID
        GenerateRouteId --> CreateRoute : Insert into routes
        CreateRoute --> InsertGeometry : ST_GeomFromGeoJSON(LineString)
        InsertGeometry --> InsertStops : ST_GeomFromGeoJSON(Points)
        InsertStops --> InsertPivot : Write route_stop order sequence
        InsertPivot --> UpdateDraftStatus : Set draft as 'approved'
        UpdateDraftStatus --> DbTxCommit : Transaction Commit
        DbTxCommit --> CacheBuster : TransitCache::forgetCity()
    }

    state Rejected {
        [*] --> UpdateDraftStatusRejected : Set draft as 'rejected'
        UpdateDraftStatusRejected --> SaveReason : Write rejection_reason
    }

    Approved --> [*] : Route is Live
    Rejected --> [*] : Draft is Closed
```

#### Database Cache Busting
Every write goes through `TransitCache`: the keys are composed there
(`routesKey()`, `mapDataKey()`, `CITIES`, `CITIES_API`) and `forgetCity()`
clears the whole map group a city belongs to, so Damascus and Rif Dimashq —
which share one map — can never keep a stale half:

```php
app(TransitCache::class)->forgetCity($cityId);  // the group's map + route keys, then the city lists
```

The published-route list (`PublishedRoutes`) and the city list (`TransitCities`)
read through the same class, so a key cannot be forgotten under a name the
writer never used.

### The city list (`cities` table, not a JSON mirror)

`GET /api/v1/transit/cities` and the `/transit` pages serve the same rows, built once by
`App\Services\Transit\TransitCities` (`forPage()` without icons, `forApi()` with
the governorate outline) and mapped once by `TransitPresenter::city()`. The
payload carries the map group (`mapGroup`, `mapGroupLabel`) so the client renders
the Damascus/Rif Dimashq banner and the sidebar's per-city sections from the
server's declaration in `City::SHARED_MAPS` instead of spelling the pair itself.

`TransitCities::forCards()` is the same rows reduced to what a city card draws
(names, status, the published-route count) and without the map geometry, so the
404 page can send them from the exception handler: that query must stay plain
SQL, because `forPage()`/`forApi()` read their geometry through `ST_AsGeoJSON()`.
Every surface reads a server payload — there is no checked-in copy of the cities
table, and a route count cannot go stale.

### Map payload

The map's GeoJSON is written once, by `TransitPresenter::routeFeature()` and
`stopFeature()` — the public map and the admin geometry endpoint both call them.
A route's colour travels under one key, `colorIndex`; the browser
(`_lib/mapColors.ts`) and the Flutter client read that key and nothing else.

---

## 5. Google My Maps Import (Transit Admin → استيراد tab)

Admins can import routes from Google My Maps shares (`google.com/maps/d/...?mid={mid}`) instead of hand-drawing them.

### Flow
```
paste My Maps link (or upload KML/KMZ/GeoJSON)
  → POST /api/v1/admin/routes/import-preview   (read-only, no DB writes)
  → preview on the admin map (bright line = import, faint = published)
  → edit name / price / city / color / stop names, delete stray stops
  → POST /api/v1/admin/routes/import-publish { mode: 'draft' }  (recommended)
  → pending RouteDraft → existing Approve flow publishes it
```

`mode: 'direct'` skips the draft queue and publishes immediately (same
spatial transaction as approve's new-route branch, `TransitRouteLog`
action `imported`). Draft mode is the default and should stay so.

### Backend
* `app/Services/TransitKmlImportService.php` — pure KML/GeoJSON parsing:
  `mid` extraction/validation, `fetchKmlByMid()` (allow-listed Google KML
  host only, 15s timeout, 5MB cap, 1h `transit:import:{mid}` cache),
  `parseKml()` / `parseUploadedFile()` / `parseGeoJsonDocument()` → 1..N
  candidates of `{ name_ar, price (Arabic-Indic digits parsed), notes,
  geojson (LineString + Point[nameAr]), vertex/stop counts, bounds,
  warnings }`. Duplicate stops (<15m, My Maps repeats stops across folders)
  are merged; multi-LineString maps split into one candidate per line with
  stops assigned to the nearest line.
* `app/Http/Controllers/TransitImportController.php` — `preview`
  (`transit.review_drafts`, throttle 30/min), `publish`
  (`transit.edit_routes`, throttle 30/min). Publish re-validates the full
  studio GeoJSON contract plus deep `[lng, lat]` range checks, then either
  creates a pending `RouteDraft` (with `mid` provenance appended to notes)
  or runs the direct-publish transaction + `TransitCache::forgetCity()`.
* City is auto-suggested by testing the candidate centroid against city
  bounds; the admin can always override.

### Frontend
* `resources/js/Pages/Transit/admin/ImportTab.tsx` — fetch form (URL +
  city override + KML/KMZ/GeoJSON upload for private maps), multi-route
  selector, edit form, draft/direct publish buttons. Emits live preview via
  `onPreview(geojson, colorIndex, cityId)`.
* `resources/js/Pages/Transit/admin/Index.tsx` — hosts the `استيراد` tab
  and renders the preview through the existing `draft-source` layer +
  `getGeoJsonBounds()` fit, so no new map sources were added.

### Tests
`tests/Feature/TransitImportTest.php` + `tests/Fixtures/transit-{single,multi}.kml`
cover mid extraction, KML→candidate mapping, Arabic-digit prices,
multi-line stop assignment, endpoint auth (guest 401 / user 403 /
transit_admin 200), faked-Google preview incl. private-map 422, file
upload, draft creation, and degenerate-geometry rejection.
