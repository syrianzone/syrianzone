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
        $filters = $request->validate(EmergencyAlertRules::publicIndex());
        $payload = $directory->list([
            'include_superseded' => ($filters['status'] ?? null) === 'superseded',
        ]);

        $governorates = array_values(array_map(
            static fn (array $gov): array => [
                'id' => (string) $gov['id'],
                'name_ar' => (string) $gov['name_ar'],
            ],
            Facts::governorates(),
        ));

        return Inertia::render('Alerts/Index', [
            'alerts' => $payload['alerts'],
            'counts' => $payload['counts'],
            'sync' => $payload['sync'],
            'governorates' => $governorates,
            'initialFilters' => [
                'scope' => $filters['scope'] ?? null,
                'severity' => $filters['severity'] ?? null,
                'category' => $filters['category'] ?? null,
                'governorate' => $filters['governorate'] ?? null,
                'status' => $filters['status'] ?? null,
                'from' => $filters['from'] ?? null,
                'to' => $filters['to'] ?? null,
                'q' => $filters['q'] ?? null,
            ],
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
