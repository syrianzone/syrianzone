<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\GovWeb\GovWebPresenter;
use App\Services\GovWeb\GovWebRules;
use App\Services\GovWeb\GovWebService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class GovWebAdminController extends Controller
{
    public function __construct(
        private readonly GovWebService $service,
        private readonly GovWebPresenter $presenter,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/GovWeb/Index', [
            'sites' => $this->presenter->sites($this->service->listSites()),
            'rulesCatalog' => $this->service->rulesPayload(),
            'categories' => GovWebRules::CATEGORIES,
            'healthStatuses' => GovWebRules::HEALTH_STATUSES,
        ]);
    }

    /**
     * List tracked government websites with optional category, health, visibility, and search filters.
     */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(GovWebRules::adminFilters());

        $sites = $this->service->listSites(
            category: ($data['category'] ?? null) ?: null,
            healthStatus: ($data['health_status'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $data) && $data['is_active'] !== null
                ? (bool) $data['is_active']
                : null,
            q: ($data['q'] ?? null) ?: null,
        );

        return Envelope::make($this->presenter->sites($sites));
    }

    /**
     * Fetch full observatory details for one tracked website, including manual checks and audit history.
     */
    public function show(string $slug): JsonResponse
    {
        $detail = $this->service->adminSiteDetail($slug);
        if ($detail === null) {
            abort(404, "No GovWebSite exists with identifier \"{$slug}\".");
        }

        return Envelope::make($detail);
    }

    /**
     * Create a new tracked government website or update an existing one matched by slug.
     */
    public function upsert(Request $request): JsonResponse
    {
        $data = $request->validate(GovWebRules::upsertSite(isExisting: true));

        $existed = isset($data['slug']) && $this->service->findBySlugOrId((string) $data['slug']) !== null;
        $site = $this->service->upsertSite(Actor::fromRequest($request), null, $data);

        if ($existed) {
            return Envelope::make($this->presenter->site($site), 200);
        }

        return Envelope::make($this->presenter->site($site), 201);
    }

    /**
     * Record a scan audit snapshot for a tracked government website.
     */
    public function recordAudit(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate(GovWebRules::recordAuditBody());
        $site = $this->service->findBySlugOrId($slug);

        if ($site === null) {
            abort(404, "No GovWebSite exists with slug \"{$slug}\".");
        }

        $actor = Actor::fromRequest($request);
        $targetUrl = isset($data['target_url']) && trim((string) $data['target_url']) !== ''
            ? trim((string) $data['target_url'])
            : null;

        if ($targetUrl !== null) {
            $audit = $this->service->recordAuditIfUrlMatches($actor, $site, $data, $targetUrl);
            if ($audit === null) {
                return response()->json([
                    'message' => 'تغيّر رابط الموقع قبل حفظ الفحص. أعد تحميل بيانات الموقع ثم حاول مجدداً.',
                ], 409);
            }
        } else {
            $audit = $this->service->recordAudit($actor, $site, $data);
        }

        return Envelope::make([
            'audit' => $this->presenter->audit($audit),
            'site' => $this->presenter->site($site->fresh(['latestAudit']) ?? $site),
        ]);
    }

    /**
     * Save human-verified NANS manual compliance checks and recompute site scores.
     */
    public function updateManualChecks(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate(GovWebRules::updateManualChecksBody());
        $site = $this->service->findBySlugOrId($slug);

        if ($site === null) {
            abort(404, "No GovWebSite exists with slug \"{$slug}\".");
        }

        $expectedUrl = isset($data['expected_url']) && trim((string) $data['expected_url']) !== ''
            ? trim((string) $data['expected_url'])
            : null;

        $updated = $this->service->updateManualChecks(
            Actor::fromRequest($request),
            $site,
            $data['checks'],
            $expectedUrl,
        );

        return Envelope::make($this->service->adminSiteDetail($updated->slug));
    }

    /**
     * Sync tracked government websites from upstream directories (SyOfficial, GovApps, Syrian Sites).
     */
    public function sync(Request $request): JsonResponse
    {
        return Envelope::make($this->service->syncFromDirectories(Actor::fromRequest($request)));
    }
}
