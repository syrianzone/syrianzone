<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Services\Alerts\EmergencyAlertDirectory;
use App\Services\Alerts\EmergencyAlertRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public, read-only JSON API for Syria's National Early Warning & Emergency Alerts. */
class EmergencyAlertsApiController extends Controller
{
    /**
     * List official CAP 1.2 emergency alerts (active, upcoming, and archived)
     * synced from Syria's Ministry of Emergency and Disaster Management (ClimWeb).
     */
    public function index(Request $request, EmergencyAlertDirectory $directory): JsonResponse
    {
        EmergencyAlertRules::normalizeIndexQuery($request);
        $filters = $request->validate(EmergencyAlertRules::publicIndex());
        $payload = $directory->list($filters);

        $response = Envelope::make($payload['alerts'], meta: [
            'total' => $payload['total'],
            'page' => $payload['page'],
            'per_page' => $payload['per_page'],
            'counts' => $payload['counts'],
            'sync' => $payload['sync'],
        ]);
        CachedJson::revalidate($request, $response);

        return $response;
    }

    /**
     * Compact active & upcoming alerts feed for homepage banners and live widgets.
     * Returns an empty list when no alerts are currently active or upcoming, along
     * with honest upstream sync health metadata.
     */
    public function active(Request $request, EmergencyAlertDirectory $directory): JsonResponse
    {
        $payload = $directory->activeBannerPayload();

        $response = Envelope::make($payload);
        CachedJson::share($request, $response, maxAge: 60);

        return $response;
    }

    /**
     * Retrieve one official emergency alert by its slug, including GeoJSON hazard
     * polygons, safety instructions, and the full chronological update/cancel timeline.
     */
    public function show(string $slug, Request $request, EmergencyAlertDirectory $directory): JsonResponse
    {
        $alert = $directory->find($slug);
        if ($alert === null) {
            return response()->json(['message' => 'Alert not found.'], 404);
        }

        $payload = $directory->detail($alert);
        $response = Envelope::make($payload['alert'], included: [
            'timeline' => $payload['timeline'],
        ], meta: [
            'sync' => $payload['sync'],
        ]);
        CachedJson::revalidate($request, $response);

        return $response;
    }
}
