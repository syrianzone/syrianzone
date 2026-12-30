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
        string route_id FK "the published line it edits"
        int color_index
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

### B. Distance Calculation (Nearby Stops)
Finds all bus stops within $R$ meters (default: 500m) of the user's location coordinates.
*   **API**: `GET /api/v1/transit/stops/nearby?lat=33.513&lng=36.291` (for other clients; the web page measures over the places it already has)
*   **SQL Logic** (`TransitController@getNearbyStops`):
    ```sql
    SELECT id, name_ar, city_id, ST_AsGeoJSON(geometry) as geojson 
    FROM stops 
    WHERE ST_Distance_Sphere(geometry, ST_GeomFromText('POINT(lng lat)')) <= radius
    ```

### C. GeoJSON Rendering (Map Data Load)
Instead of retrieving raw columns, Laravel converts database geometric fields into GeoJSON-compliant strings at query time, and `TransitPresenter` turns each row into its Feature.
*   **API**: `GET /api/v1/transit/cities/{id}/map-data`
*   **Places**: the payload also has `places`, made by `StopPlaces`: stops that stand together (60 m from one to the next, 100 m across) are shown as one, under the name most of them carry; the search also finds the others. Nothing is merged in the database, and `stops` stays as it was for the mobile app.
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

### D. The user's location
The city map does not own geolocation: «أظهر موقعي» calls
`Domain/location`'s `resolveGps()`, stores the fix with `setGeo()` and then keeps
a watch only for live dot updates. The stored point is the same one the prayer
timings and the weather act on, and a point resolved from those settings reaches
the map through `LOC_CHANGED_EVENT`.

---

## 3. The Maps in the Browser

The city page, the studio and the admin console draw on one kit. `CityCanvas`
(`_components/map/`) is the canvas: the basemap and how far the map may move.
Each layer is a component that renders nothing and attaches itself through
`Components/map/useMapLayer.ts`, which attaches it again after a theme switch.

| Layer | Draws |
| :--- | :--- |
| `LinesLayer` | every published line, outlined and with direction arrows |
| `PlacesLayer` | stops, by zoom, with a ring where lines meet |
| `TripLayer`, `LocationLayer` | the planned trip; the visitor's own location |
| `studio/DrawLayer`, `studio/StopsLayer` | the line being drawn (Terra Draw); its stops |
| `admin/ShapeLayer` | the draft, line or import under review |

Lines that share a street are drawn side by side. `_lib/corridors.ts` finds the
shared stretches and gives each line its lane; a focused line is drawn on its
true path.

### The basemap
`_lib/basemap.ts` picks the source, in this order:

1. the city's own file, when the visitor saved it on the device;
2. our archive on R2, named by `basemap_archive` in `resources/data/transit.json`;
3. the site's shared basemap (`Components/map/resolveStyle.ts`), whose tiles come
   from CARTO, a third party. This is what shows while `basemap_archive` is
   `null`, and when our archive cannot be reached.

The archives are Protomaps extracts of OpenStreetMap, drawn with
`public/styles/styles/transit-{light,dark}.json`. `php artisan transit:basemap`
builds and uploads them: see
[the runbook](../runbooks/cloudflare-and-r2.md#4-publishing-the-transit-basemap).
For local work, `VITE_TRANSIT_BASEMAP` names an archive on any server that
answers range requests.

### The city page
One panel (a bottom sheet on a phone) shows one view at a time: lines, a line, a
stop, what is nearby, or a trip. `_store/useTransitStore.ts` holds the view and
`_lib/url.ts` writes it to the address, so each one can be shared and Back works.
The visitor's location is written as `me`, never as coordinates.

### The trip planner
`_lib/planner.ts` plans over the published lines in the browser, with at most two
transfers. Servees stop where they are hailed, so a rider may board anywhere
along a line. There is no timetable: its costs only rank the options and must
never be shown as a duration. Two rules come from the data:

*   A line named «ذهاب» or «إياب» is ridden only in the direction it is drawn.
    Any other line is offered both ways, marked «تحقق من الاتجاه» when the trip
    goes against the drawing.
*   A fare of 1000 or more was recorded in old pounds. It is not added to fares
    in new pounds: that trip's total is shown as unconfirmed.

### Saving a city
«احفظ المدينة» keeps everything a city needs in one browser cache
(`_lib/savedCity.ts`): its page, its lines, its basemap file, and the code, fonts
and styles that draw them. `public/sw.js` never clears that cache on an update and
answers from it without a connection, so a saved city still opens after a release
has replaced every other file. It is offered only when `basemap_archive` is set.

---

## 4. Workflows

### A. Community Contribution (Transit Studio)

`studio/Index.tsx` is a map with tools beside a form; there are no steps to go
through. `_store/useStudioStore.ts` holds the document (`line` and `stops`) with
its undo history, and `_lib/studio.ts` holds the geometry, as plain functions
with tests.

*   **Drawing** uses Terra Draw, by mouse or touch. Points snap onto published
    lines unless the visitor turns that off.
*   **Stops** are placed on the line. A published stop can be used instead of a
    new one: its feature then has `properties.stopId`.
*   **Signing in** is needed only to send. The work is kept in `localStorage`
    (`transit:studio:pending`) and restored after the sign-in.
*   **`?edit=`** opens a draft or a published line; **`?city=`** picks the city.

Sending posts one GeoJSON `FeatureCollection` to `POST /api/v1/transit/studio/routes`
(`PUT` for a draft) and creates a pending `RouteDraft`.

On approval `TransitAdminService::replaceStopsFromDraft()` attaches the stop a
draft names only if it is on the draft's map and still has that name within 5 m.
Otherwise it creates a new stop, so a draft can never move or rename a stop that
other lines use.

---

### B. Admin Moderation Lifecycle (Transit Admin)

The canonical Transit Admin console lives at **`/admin/transit`** (wrapped by `Components/admin/AdminLayout.tsx` + `AdminSubNav.tsx`; the legacy `/transit/admin` path is kept working for backwards compatibility). Pending route drafts also surface in the cross-section inbox at `/admin/suggestions` for moderators holding `transit.review_drafts` (scoped via `allowedTransitCities()`).

The Admin section verifies community drafts and converts them into published database routes in a single database transaction.

`admin/Index.tsx` decides who sees what and which line the map shows. The lists, the details and the dialogs are in `_components/admin/`, and every action runs through `useAdminActions()`, which reports the result and refreshes what it changed. After a decision the next waiting draft opens.

```mermaid
stateDiagram-v2
    [*] --> Pending : Contribution Submitted
    
    state Pending {
        [*] --> ListShow : Load in Sidebar
        ListShow --> MapPreview : Admin selects Draft, drawn over the published lines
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
  and shows the preview on the same map as drafts and lines (`AdminMap`).

### Tests
`tests/Feature/TransitImportTest.php` + `tests/Fixtures/transit-{single,multi}.kml`
cover mid extraction, KML→candidate mapping, Arabic-digit prices,
multi-line stop assignment, endpoint auth (guest 401 / user 403 /
transit_admin 200), faked-Google preview incl. private-map 422, file
upload, draft creation, and degenerate-geometry rejection.
