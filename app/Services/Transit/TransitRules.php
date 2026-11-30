<?php

namespace App\Services\Transit;

use App\Services\TransitKmlImportService;
use App\Support\Facts;
use App\Support\RejectionReason;

/**
 * The transit rules that more than one entry point validates.
 *
 * Route and draft statuses, the `color_index` ceiling and the submitted GeoJSON
 * contract used to be restated in the HTTP controllers and again in the agent
 * tools — which is how two tools ended up accepting a colour index above the
 * ceiling the rest of the module enforces. Places, polls and promises each have
 * one rules object; this is transit's.
 */
final class TransitRules
{
    /** Route publication states, in the order the admin UI lists them. */
    public const STATUSES = ['published', 'disapproved', 'hidden'];

    /** Draft review states. */
    public const DRAFT_STATUSES = ['pending', 'approved', 'rejected'];

    /**
     * The Arabic name of each route state, for the audit log and the admin UI.
     *
     * @var array<string, string>
     */
    public const STATUS_LABELS = [
        'published' => 'منشور',
        'disapproved' => 'ملغى (مرفوض)',
        'hidden' => 'مخفي',
    ];

    /** Keys one feature's `properties` may carry; the studio and imports send one. */
    public const MAX_FEATURE_PROPERTIES = 20;

    /** Encoded size of one feature's `properties`, in bytes. */
    public const MAX_FEATURE_PROPERTIES_BYTES = 2048;

    /**
     * Encoded size of a whole submitted route, in bytes: about twice what the
     * vertex and feature ceilings allow a real route to reach.
     */
    public const MAX_GEOJSON_BYTES = 512 * 1024;

    public static function colorIndexMax(): int
    {
        return (int) Facts::transit()['color_index_max'];
    }

    /**
     * @return array<int, string>
     */
    public static function colorIndex(): array
    {
        return ['nullable', 'integer', 'min:0', 'max:'.self::colorIndexMax()];
    }

    /** `in:` rule for a route's publication status. */
    public static function statusRule(bool $withAll = false): string
    {
        return 'in:'.implode(',', $withAll ? [...self::STATUSES, 'all'] : self::STATUSES);
    }

    /** `in:` rule for a draft's review status. */
    public static function draftStatusRule(bool $withAll = false): string
    {
        return 'in:'.implode(',', $withAll ? [...self::DRAFT_STATUSES, 'all'] : self::DRAFT_STATUSES);
    }

    /**
     * Approving a draft: an optional colour for the published route.
     *
     * @return array<string, mixed>
     */
    public static function approval(): array
    {
        return ['color_index' => self::colorIndex()];
    }

    /**
     * Rejecting a draft: an optional reason, shown to the contributor.
     *
     * @return array<string, mixed>
     */
    public static function rejection(): array
    {
        return ['reason' => RejectionReason::rules()];
    }

    /**
     * @return array<string, string>
     */
    public static function rejectionMessages(): array
    {
        return RejectionReason::messages();
    }

    /**
     * @return array<string, string>
     */
    public static function routeStatus(): array
    {
        return ['status' => 'required|string|'.self::statusRule()];
    }

    /**
     * Moving a route to another governorate city.
     *
     * @return array<string, string>
     */
    public static function routeMove(): array
    {
        return ['city_id' => 'required|string|exists:cities,id'];
    }

    /**
     * Editing a route's names, colour and fares.
     *
     * @return array<string, mixed>
     */
    public static function routeEdit(): array
    {
        return [
            'name_ar' => 'sometimes|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'color_index' => self::colorIndex(),
            'price_new' => 'nullable|integer',
            'price_old' => 'nullable|integer',
        ];
    }

    /**
     * Combining two routes into one new route.
     *
     * @return array<string, string>
     */
    public static function combine(): array
    {
        return [
            'route_a_id' => 'required|string|exists:routes,id',
            'route_b_id' => 'required|string|different:route_a_id|exists:routes,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'price' => 'nullable|integer',
        ];
    }

    /**
     * Splitting a route in two at one of its stops.
     *
     * @return array<string, string>
     */
    public static function split(): array
    {
        return [
            'route_id' => 'required|string|exists:routes,id',
            'split_stop_id' => 'required|string|exists:stops,id',
            'name_a_ar' => 'required|string|max:255',
            'name_a_en' => 'nullable|string|max:255',
            'name_b_ar' => 'required|string|max:255',
            'name_b_en' => 'nullable|string|max:255',
        ];
    }

    /**
     * Previewing an import: a My Maps link or id, or an uploaded file, and an
     * optional city to assign every candidate to.
     *
     * @return array<string, string>
     */
    public static function importPreview(): array
    {
        return [
            'url' => 'nullable|string|max:2048',
            'mid' => 'nullable|string|max:128',
            'city_id' => 'nullable|string|exists:cities,id',
            'file' => 'nullable|file|max:5120',
        ];
    }

    /**
     * Publishing one reviewed import candidate, as a draft or directly.
     *
     * @return array<string, mixed>
     */
    public static function importPublish(): array
    {
        return [
            'city_id' => 'required|string|exists:cities,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'price' => 'nullable|integer|min:0|max:1000000',
            'color_index' => self::colorIndex(),
            'notes' => 'nullable|string|max:5000',
            'mode' => 'nullable|string|in:draft,direct',
            'source_mid' => 'nullable|string|max:128',
        ] + self::routeGeoJson();
    }

    /**
     * A new studio draft: a city, a name, optional details, an optional live
     * route it edits, and the GeoJSON.
     *
     * @return array<string, mixed>
     */
    public static function studioDraft(): array
    {
        return [
            'city_id' => 'required|exists:cities,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'price' => 'nullable|integer|min:0|max:1000000',
            'color_index' => self::colorIndex(),
            'notes' => 'nullable|string|max:5000',
            'route_id' => 'nullable|exists:routes,id',
        ] + self::routeGeoJson();
    }

    /**
     * An edit to a studio draft: any of the draft's fields.
     *
     * @return array<string, mixed>
     */
    public static function studioDraftUpdate(): array
    {
        return [
            'city_id' => 'sometimes|exists:cities,id',
            'name_ar' => 'sometimes|string|max:255',
            'name_en' => 'nullable|string|max:255',
            'price' => 'nullable|integer|min:0|max:1000000',
            'color_index' => self::colorIndex(),
            'notes' => 'nullable|string|max:5000',
        ] + self::routeGeoJson(sometimes: true);
    }

    /**
     * The nearby-stops query: a point, and an optional radius in metres up to
     * the configured ceiling.
     *
     * @return array<string, string>
     */
    public static function nearbyStops(): array
    {
        return [
            'lat' => 'required|numeric|between:-90,90',
            'lng' => 'required|numeric|between:-180,180',
            'radius' => 'nullable|numeric|min:1|max:'.Facts::transit()['nearby_stops_radius_max_m'],
        ];
    }

    /**
     * The route and stop search: an optional query (the search box sends from
     * the first character), optionally within one city.
     *
     * @return array<string, string>
     */
    public static function search(): array
    {
        return [
            'q' => 'nullable|string|max:100',
            'city_id' => 'nullable|string|max:64',
        ];
    }

    /**
     * The POI search on the transit map: a query of at least three characters,
     * optionally within one city.
     *
     * @return array<string, string>
     */
    public static function poiSearch(): array
    {
        return [
            'q' => 'required|string|min:3|max:100',
            'city_id' => 'sometimes|string|exists:cities,id',
        ];
    }

    /**
     * An agent naming one draft.
     *
     * @return array<string, mixed>
     */
    public static function draftRef(): array
    {
        return ['draft_id' => 'required|integer|min:1'];
    }

    /**
     * An agent naming one route.
     *
     * @return array<string, mixed>
     */
    public static function routeRef(): array
    {
        return ['route_id' => 'required|string|max:191'];
    }

    /**
     * An agent approving a draft: the draft, and the optional colour.
     *
     * @return array<string, mixed>
     */
    public static function draftApproval(): array
    {
        return [...self::draftRef(), ...self::approval()];
    }

    /**
     * An agent rejecting a draft: the draft, and the optional reason.
     *
     * @return array<string, mixed>
     */
    public static function draftRejection(): array
    {
        return [...self::draftRef(), ...self::rejection()];
    }

    /**
     * An agent changing a route's status.
     *
     * @return array<string, mixed>
     */
    public static function routeStatusChange(): array
    {
        return [...self::routeRef(), ...self::routeStatus()];
    }

    /**
     * An agent moving a route to another governorate.
     *
     * @return array<string, mixed>
     */
    public static function routeRelocation(): array
    {
        return [...self::routeRef(), ...self::routeMove()];
    }

    /**
     * An agent editing a route: the route, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function routeChanges(): array
    {
        return [...self::routeRef(), ...self::routeEdit()];
    }

    /**
     * The agents' draft queue: a review status (or `all`), one governorate,
     * and how many to return.
     *
     * @return array<string, mixed>
     */
    public static function draftFilters(): array
    {
        return [
            'status' => 'sometimes|'.self::draftStatusRule(withAll: true),
            'city_id' => 'sometimes|string|max:64',
            'limit' => 'sometimes|integer|min:1|max:500',
        ];
    }

    /**
     * The agents' route listing: a publication status (or `all`), and one
     * governorate.
     *
     * @return array<string, mixed>
     */
    public static function routeFilters(): array
    {
        return [
            'status' => 'sometimes|'.self::statusRule(withAll: true),
            'city_id' => 'sometimes|string|max:64',
        ];
    }

    /**
     * The agents' route history: one route, and how many entries.
     *
     * @return array<string, mixed>
     */
    public static function historyFilters(): array
    {
        return [
            'route_id' => 'sometimes|string|max:191',
            'limit' => 'sometimes|integer|min:1|max:200',
        ];
    }

    /**
     * The GeoJSON contract a contributed or imported route is submitted in: one
     * line plus its stops, each geometry typed and coordinate-bearing.
     *
     * @return array<string, string>
     */
    public static function routeGeoJson(bool $sometimes = false): array
    {
        $required = $sometimes ? 'required_with:geojson|' : 'required|';

        return [
            'geojson' => $sometimes ? 'sometimes|array' : 'required|array',
            'geojson.features' => $required.'array|min:1|max:500',
            'geojson.features.*.geometry' => $required.'array',
            'geojson.features.*.geometry.type' => $required.'string|in:LineString,MultiLineString,Point',
            'geojson.features.*.geometry.coordinates' => $required.'array|min:1',
            // GeoJSON: an object of the author's own keys, or null.
            'geojson.features.*.properties' => 'sometimes|nullable|array|max:'.self::MAX_FEATURE_PROPERTIES,
        ];
    }

    /**
     * What is wrong with a submitted route's geometry, in Arabic, or null.
     *
     * The rules above only check structure. This walks the coordinates: every
     * one a finite `[lng, lat]` pair in range, every line at least two
     * vertices and the whole route within the vertex ceiling, so nothing that
     * the spatial insert would refuse at approval is stored, and no draft is
     * larger than a real route can be.
     *
     * @param  array<string, mixed>  $geojson
     */
    public static function geoJsonProblem(array $geojson): ?string
    {
        // Checked first: it also bounds every key the walk below does not read.
        if (strlen((string) json_encode($geojson)) > self::MAX_GEOJSON_BYTES) {
            return 'بيانات المسار أكبر من الحجم المسموح';
        }

        $vertexTotal = 0;

        foreach ($geojson['features'] ?? [] as $feature) {
            $geom = $feature['geometry'] ?? null;
            $type = $geom['type'] ?? null;
            $coords = $geom['coordinates'] ?? null;

            if (! is_array($coords)) {
                return 'إحداثيات غير صالحة في أحد المعالم';
            }

            $properties = $feature['properties'] ?? null;
            if ($properties !== null && strlen((string) json_encode($properties)) > self::MAX_FEATURE_PROPERTIES_BYTES) {
                return 'خصائص أحد المعالم أكبر من المسموح';
            }

            if ($type === 'Point') {
                if (! self::isCoordinatePair($coords)) {
                    return 'إحداثيات محطة غير صالحة — يجب أن تكون [خط طول, خط عرض] ضمن النطاقات';
                }

                continue;
            }

            $rings = $type === 'MultiLineString' ? $coords : [$coords];
            foreach ($rings as $ring) {
                if (! is_array($ring) || count($ring) < 2) {
                    return 'خط المسار يجب أن يحتوي نقطتين على الأقل';
                }
                foreach ($ring as $pair) {
                    if (! self::isCoordinatePair($pair)) {
                        return 'إحداثيات خط غير صالحة — يجب أن تكون [خط طول, خط عرض] ضمن النطاقات';
                    }
                    $vertexTotal++;
                    if ($vertexTotal > TransitKmlImportService::MAX_VERTICES_PER_ROUTE) {
                        return 'عدد نقاط الخط كبير جداً (الحد 5000 نقطة)';
                    }
                }
            }
        }

        return null;
    }

    private static function isCoordinatePair(mixed $pair): bool
    {
        if (! is_array($pair) || count($pair) < 2 || ! is_numeric($pair[0] ?? null) || ! is_numeric($pair[1] ?? null)) {
            return false;
        }
        $lng = (float) $pair[0];
        $lat = (float) $pair[1];

        return is_finite($lng) && is_finite($lat)
            && $lng >= -180 && $lng <= 180 && $lat >= -90 && $lat <= 90
            && ! ($lng === 0.0 && $lat === 0.0);
    }
}
