<?php

namespace App\Http\Controllers;

use App\Services\Alerts\EmergencyAlertDirectory;
use App\Services\Alerts\EmergencyAlertRules;
use App\Support\Facts;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Public web pages for Syria's National Early Warning & Emergency Alerts Center
 * (`/alerts` and `/alerts/{slug}`).
 */
class EmergencyAlertController extends Controller
{
    public function index(Request $request, EmergencyAlertDirectory $directory): Response
    {
        EmergencyAlertRules::normalizeIndexQuery($request);
        $filters = $request->validate(EmergencyAlertRules::publicIndex());
        $initialFilters = array_intersect_key($filters, array_flip([
            'scope', 'severity', 'category', 'governorate', 'status', 'from', 'to', 'q',
            'severities', 'categories', 'governorates', 'statuses', 'include_superseded',
        ]));
        $payload = $directory->list($initialFilters, preferCurrent: ! array_filter($initialFilters));
        $initialFilters['scope'] = $payload['scope'];

        $governorates = array_values(array_map(
            static fn (array $gov): array => [
                'id' => (string) $gov['id'],
                'name_ar' => (string) $gov['name_ar'],
            ],
            Facts::governorates(),
        ));

        return Inertia::render('Alerts/Index', [
            'alerts' => $payload['alerts'],
            'total' => $payload['total'],
            'perPage' => $payload['per_page'],
            'counts' => $payload['counts'],
            'sync' => $payload['sync'],
            'governorates' => $governorates,
            'initialFilters' => (object) $initialFilters,
        ]);
    }

    public function show(string $slug, EmergencyAlertDirectory $directory): Response
    {
        $payload = $directory->show($slug);
        if ($payload === null) {
            abort(404);
        }

        $governorates = array_values(array_map(
            static fn (array $gov): array => [
                'id' => (string) $gov['id'],
                'name_ar' => (string) $gov['name_ar'],
            ],
            Facts::governorates(),
        ));

        return Inertia::render('Alerts/Show', [
            'alert' => $payload['alert'],
            'timeline' => $payload['timeline'],
            'sync' => $payload['sync'],
            'governorates' => $governorates,
        ]);
    }
}
