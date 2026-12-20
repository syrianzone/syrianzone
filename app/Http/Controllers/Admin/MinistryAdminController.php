<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\MinistrySubordinateBody;
use App\Services\Ministries\MinistryHierarchyRules;
use App\Services\Ministries\MinistryHierarchyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class MinistryAdminController extends Controller
{
    public function __construct(
        private readonly MinistryHierarchyService $hierarchy,
    ) {}

    public function renderIndex(Request $request): Response
    {
        $ministries = $this->hierarchy->ministryOptions();
        $requestedSlug = trim((string) $request->query('ministry', ''));
        $selectedSlug = $requestedSlug !== ''
            ? $requestedSlug
            : ($ministries[0]['slug'] ?? '');

        $initialHierarchy = $selectedSlug !== ''
            ? $this->hierarchy->adminHierarchy($selectedSlug, includeInactive: true)
            : null;

        return Inertia::render('Admin/Ministries/Index', [
            'ministries' => $ministries,
            'kinds' => MinistrySubordinateBody::KINDS,
            'initialMinistrySlug' => $initialHierarchy !== null ? $selectedSlug : ($ministries[0]['slug'] ?? ''),
            'initialHierarchy' => $initialHierarchy,
        ]);
    }

    /**
     * Fetch leadership tiers and subordinate bodies for one ministry or sovereign body.
     */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(MinistryHierarchyRules::listHierarchy());
        $slug = trim((string) $data['ministry_slug']);
        $includeInactive = array_key_exists('include_inactive', $data) && $data['include_inactive'] !== null
            ? (bool) $data['include_inactive']
            : true;

        $payload = $this->hierarchy->adminHierarchy($slug, $includeInactive);
        if ($payload === null) {
            abort(404, "Ministry \"{$slug}\" was not found.");
        }

        return Envelope::make($payload);
    }

    /**
     * Create or partially update a ministry subordinate body.
     */
    public function saveBody(Request $request): JsonResponse
    {
        $data = $request->validate(MinistryHierarchyRules::saveBody());
        $result = $this->hierarchy->saveBody($data);

        if ($result['is_update']) {
            return Envelope::make($this->hierarchy->serializeBody($result['body']), 200);
        }

        return Envelope::make($this->hierarchy->serializeBody($result['body']), 201);
    }

    /**
     * Permanently delete a ministry subordinate body.
     */
    public function destroyBody(string $bodyId): JsonResponse
    {
        return Envelope::make($this->hierarchy->deleteBody($bodyId));
    }
}
