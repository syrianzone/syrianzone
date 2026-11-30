<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SyrianSiteAdminController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $sites = $this->civic->searchSites(
            category: $request->filled('category') ? (string) $request->query('category') : null,
            isActive: $request->has('is_active') && $request->query('is_active') !== ''
                ? filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN)
                : null,
            q: $request->filled('q') ? trim((string) $request->query('q')) : null,
        );

        return Envelope::make($sites->values());
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate(CivicRules::site());

        $site = $editor->createSite(Actor::fromRequest($request), $data);

        return Envelope::make($site, 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $site = $this->civic->siteOrFail($id);
        $data = $request->validate(CivicRules::site($id, isUpdate: true));

        return Envelope::make($editor->updateSite(Actor::fromRequest($request), $site, $data));
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteSite(Actor::fromRequest($request), $this->civic->siteOrFail($id));

        return Envelope::make(null);
    }
}
