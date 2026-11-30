<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\ChecksTransitScope;
use App\Http\Responses\Envelope;
use App\Services\Transit\TransitImports;
use App\Services\Transit\TransitRules;
use App\Services\TransitKmlImportService;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class TransitImportController extends Controller
{
    use ChecksTransitScope;

    public function __construct(private readonly TransitImports $imports) {}

    /**
     * Preview a Google My Maps share (or uploaded KML/KMZ/GeoJSON) without
     * writing anything. Returns 1..N route candidates for the admin to
     * review, edit, then publish one by one.
     */
    public function preview(Request $request, TransitKmlImportService $importer)
    {
        $validated = $request->validate(TransitRules::importPreview());

        $hasUrl = ! empty($validated['url']);
        $hasMid = ! empty($validated['mid']);
        $hasFile = $request->hasFile('file');

        if (! $hasUrl && ! $hasMid && ! $hasFile) {
            return response()->json([
                'message' => 'الصق رابط خريطة Google My Maps أو ارفع ملف KML/KMZ/GeoJSON',
            ], 422);
        }

        try {
            if ($hasFile) {
                $candidates = $importer->parseUploadedFile($request->file('file'));
                $mid = $importer->extractMid($validated['url'] ?? $validated['mid'] ?? '');
            } else {
                $mid = $importer->extractMid($validated['url'] ?? $validated['mid'] ?? '');
                if ($mid === null) {
                    return response()->json([
                        'message' => 'رابط غير صالح — انسخ رابط My Maps الذي يحتوي mid= (مثال: google.com/maps/d/...?mid=...)',
                    ], 422);
                }

                $cacheKey = 'transit:import:'.$mid;
                $kml = Cache::remember($cacheKey, 3600, fn () => $importer->fetchKmlByMid($mid));
                $candidates = $importer->parseKml($kml);
            }
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $override = $validated['city_id'] ?? null;

        if ($override !== null) {
            $this->ensureTransitCityAccess($request, $override, [PermissionCatalogue::TRANSIT_REVIEW_DRAFTS]);
        }

        foreach ($candidates as &$c) {
            $c['suggested_city_id'] = $override ?? $this->imports->suggestCity($c['bounds']);
        }
        unset($c);

        // Scoped staff only see candidates that land in their governorates;
        // candidates without a suggestion stay visible so they can be
        // reviewed manually within scope.
        $allowed = $this->allowedTransitCities($request);
        $scopeFiltered = 0;
        if ($allowed !== null) {
            $before = count($candidates);
            $candidates = array_values(array_filter(
                $candidates,
                fn ($c) => $c['suggested_city_id'] === null
                    || in_array($c['suggested_city_id'], $allowed, true)
            ));
            $scopeFiltered = $before - count($candidates);
        }

        // The candidates are `data`; where they came from and how many the
        // governorate scope hid are `meta`.
        return Envelope::make($candidates, meta: ['mid' => $mid ?? null, 'scope_filtered' => $scopeFiltered]);
    }

    /**
     * Publish one reviewed candidate. Default mode creates a pending
     * RouteDraft so the existing approve flow (audit log, spatial
     * transaction, cache bust) stays the single publish path. `mode=direct`
     * publishes immediately for trusted bulk work.
     */
    public function publish(Request $request)
    {
        $validated = $request->validate(TransitRules::importPublish());

        $this->ensureTransitCityAccess($request, $validated['city_id'], [
            PermissionCatalogue::TRANSIT_REVIEW_DRAFTS,
            PermissionCatalogue::TRANSIT_EDIT_ROUTES,
        ]);

        $geojson = $request->input('geojson');
        $check = $this->validateGeoJsonGeometry($geojson);
        if ($check !== null) {
            return response()->json(['message' => $check], 422);
        }

        $notes = $validated['notes'] ?? null;
        if (! empty($validated['source_mid']) && $notes !== null && ! str_contains($notes, $validated['source_mid'])) {
            $notes .= "\n\nمستورد من Google My Maps (mid: {$validated['source_mid']})";
        } elseif (! empty($validated['source_mid']) && $notes === null) {
            $notes = "مستورد من Google My Maps (mid: {$validated['source_mid']})";
        }

        $mode = $validated['mode'] ?? 'draft';

        if ($mode === 'direct') {
            return $this->publishDirect($validated, $geojson, $notes);
        }

        // As stored, with every column (route_id, rejection_reason) and not
        // only the attributes set here.
        $draft = $this->imports->createDraft([
            'user_id' => auth()->id(),
            'city_id' => $validated['city_id'],
            'name_ar' => trim($validated['name_ar']),
            'name_en' => ! empty($validated['name_en']) ? trim($validated['name_en']) : null,
            'price' => $validated['price'] ?? null,
            'color_index' => $validated['color_index'] ?? 0,
            'notes' => $notes,
            'geojson' => $geojson,
        ]);

        $message = 'تم إنشاء المسودة — راجعها في تبويب المسودات ثم وافق للنشر';

        return Envelope::make($draft, 201, meta: ['message' => $message]);
    }

    /**
     * Deep geometry check beyond the structural `in:` rule above: every
     * coordinate must be a finite [lng, lat] pair in range, every line must
     * have ≥2 vertices. Returns an Arabic error or null when valid.
     */
    private function validateGeoJsonGeometry(array $geojson): ?string
    {
        $vertexTotal = 0;

        foreach ($geojson['features'] ?? [] as $feature) {
            $geom = $feature['geometry'] ?? null;
            $type = $geom['type'] ?? null;
            $coords = $geom['coordinates'] ?? null;

            if (! is_array($coords)) {
                return 'إحداثيات غير صالحة في أحد المعالم';
            }

            if ($type === 'Point') {
                if ($this->cleanPair($coords) === null) {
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
                    if ($this->cleanPair($pair) === null) {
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

    /** @return ?array{0:float, 1:float} */
    private function cleanPair(mixed $pair): ?array
    {
        if (! is_array($pair) || count($pair) < 2 || ! is_numeric($pair[0]) || ! is_numeric($pair[1])) {
            return null;
        }
        $lng = (float) $pair[0];
        $lat = (float) $pair[1];
        if (! is_finite($lng) || ! is_finite($lat)) {
            return null;
        }
        if ($lng < -180 || $lng > 180 || $lat < -90 || $lat > 90 || ($lng === 0.0 && $lat === 0.0)) {
            return null;
        }

        return [$lng, $lat];
    }

    /**
     * Immediate publish (trusted bulk path), through the same writes as a
     * draft approval's new-route branch.
     */
    private function publishDirect(array $validated, array $geojson, ?string $notes)
    {
        try {
            $route = $this->imports->publishDirect($validated, $geojson, auth()->id());
        } catch (\Exception $e) {
            report($e);

            return response()->json(['message' => 'فشل نشر الخط'], 500);
        }

        $message = 'تم نشر الخط المستورد';

        return Envelope::make($route, 201, meta: ['message' => $message]);
    }
}
