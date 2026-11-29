<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\GovtOfficeSlot;
use App\Models\GovtOfficial;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtCvRules;
use App\Services\GovtCvs\GovtOfficialDirectory;
use App\Services\GovtCvs\GovtOfficialEditor;
use App\Services\GovtCvs\GovtTenureTracker;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Response;

/**
 * Admin controller for Government CVs & Tenure Tracker (`السير الذاتية للمسؤولين`).
 *
 * A thin transport adapter over `App\Services\GovtCvs\*` for both Inertia admin
 * pages and admin JSON endpoints.
 */
class GovtCvAdminController extends Controller
{
    public function __construct(
        private readonly GovtOfficialDirectory $directory,
        private readonly GovtOfficialEditor $editor,
        private readonly GovtTenureTracker $tracker,
        private readonly GovtCvPresenter $presenter,
        private readonly GovtCvRules $rules,
    ) {}

    // ── Inertia Pages ──────────────────────────────────────────────────

    public function renderIndex(Request $request): Response
    {
        return inertia('Admin/GovtCvs/Index', [
            'officials' => $this->directory->adminList($request->only([
                'q', 'status', 'tier', 'institution_id', 'phase', 'cv_completeness', 'publish_status',
            ])),
            'stats' => $this->directory->stats(),
            'options' => $this->directory->options(forAdmin: true),
            'pendingSuggestionsCount' => app(DirectorySuggestionService::class)->pendingCount('govtcvs'),
        ]);
    }

    public function renderEditor(?string $id = null): Response
    {
        $official = $id ? $this->editor->findOfficial($id) : null;
        $options = $this->directory->options(forAdmin: true);

        return inertia('Admin/GovtCvs/Edit', [
            'official' => $official ? $this->presenter->adminDetail($official) : null,
            'institutions' => $options['institutions'],
            'slots' => $options['office_slots'],
            'options' => $options + ['slots' => $options['office_slots']],
        ]);
    }

    public function renderSlots(): Response
    {
        $slots = GovtOfficeSlot::query()
            ->with(['institution', 'replacedBy', 'tenures.official'])
            ->withCount('tenures')
            ->orderBy('title_ar')
            ->get();
        $options = $this->directory->options(forAdmin: true);

        return inertia('Admin/GovtCvs/Slots', [
            'slots' => $slots->map(fn (GovtOfficeSlot $s) => $this->presenter->slotItem($s))->values()->all(),
            'institutions' => $options['institutions'],
            'options' => $options,
        ]);
    }

    // ── Admin JSON API: Officials ──────────────────────────────────────

    public function listOfficials(Request $request): JsonResponse
    {
        $officials = $this->directory->adminList($request->only([
            'q', 'status', 'tier', 'institution_id', 'phase', 'cv_completeness', 'publish_status',
        ]));
        $stats = $this->directory->stats();

        return Envelope::make($officials, meta: ['stats' => $stats], legacy: [
            'officials' => $officials,
            'stats' => $stats,
        ]);
    }

    public function getOfficial(string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);

        return $this->officialResponse($official);
    }

    public function options(): JsonResponse
    {
        $options = $this->directory->options(forAdmin: true);

        return Envelope::make($options, legacy: $options);
    }

    public function storeOfficial(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules->official(), $this->rules->messages());
        $official = $this->editor->saveOfficial(Actor::fromRequest($request), null, $data);

        return $this->officialResponse($official, 201);
    }

    public function updateOfficial(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $data = $request->validate($this->rules->official($official, partial: true), $this->rules->messages());
        $official = $this->editor->saveOfficial(Actor::fromRequest($request), $official, $data);

        return $this->officialResponse($official);
    }

    public function destroyOfficial(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $this->editor->deleteOfficial(Actor::fromRequest($request), $official);

        return Envelope::make(null, legacy: ['success' => true]);
    }

    public function publishOfficial(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $requested = (string) $request->input('publish_status', 'published');

        $official = match ($requested) {
            'archived' => $this->editor->archive(Actor::fromRequest($request), $official),
            'draft' => $this->editor->unpublish(Actor::fromRequest($request), $official),
            default => $this->editor->publish(Actor::fromRequest($request), $official),
        };

        return $this->officialResponse($official);
    }

    public function archiveOfficial(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $official = $this->editor->archive(Actor::fromRequest($request), $official);

        return $this->officialResponse($official);
    }

    public function uploadPortrait(Request $request, ?string $id = null): JsonResponse
    {
        $request->validate($this->rules->portraitUpload(), $this->rules->messages());
        $officialId = $id ?: (string) $request->input('official_id', '');
        $official = $this->editor->findOfficial($officialId);

        $official = $this->editor->uploadPortrait(Actor::fromRequest($request), $official, $request->file('image'));

        $detail = $this->presenter->adminDetail($official);

        return Envelope::make($detail, legacy: [
            'success' => true,
            'url' => $official->portrait_url,
            'official' => $detail,
        ]);
    }

    // ── Admin JSON API: Tenures ────────────────────────────────────────

    public function storeTenure(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $data = $request->validate($this->rules->tenure(), $this->rules->messages());
        $tenure = $this->tracker->saveTenure(Actor::fromRequest($request), $official, null, $data);

        return $this->withOfficial($this->presenter->tenureItem($tenure), $official, 'tenure', 201);
    }

    public function updateTenure(Request $request, string $id, ?string $tenureId = null): JsonResponse
    {
        // Support both `/officials/{id}/tenures/{tenureId}` and `/tenures/{tenureId}` route bindings
        if ($tenureId === null) {
            $tenure = $this->tracker->findTenure($id);
            $official = $tenure->official;
        } else {
            $official = $this->editor->findOfficial($id);
            $tenure = $this->tracker->findTenure($tenureId, $official);
        }

        $data = $request->validate($this->rules->tenure(partial: true), $this->rules->messages());
        $tenure = $this->tracker->saveTenure(Actor::fromRequest($request), $official, $tenure, $data);

        return $this->withOfficial($this->presenter->tenureItem($tenure), $official, 'tenure');
    }

    public function destroyTenure(Request $request, string $id, ?string $tenureId = null): JsonResponse
    {
        if ($tenureId === null) {
            $tenure = $this->tracker->findTenure($id);
            $official = $tenure->official;
        } else {
            $official = $this->editor->findOfficial($id);
            $tenure = $this->tracker->findTenure($tenureId, $official);
        }

        $this->tracker->deleteTenure(Actor::fromRequest($request), $tenure);

        return $this->withOfficial(null, $official);
    }

    // ── Admin JSON API: CV Entries ─────────────────────────────────────

    public function storeCvEntry(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $data = $request->validate($this->rules->cvEntry(), $this->rules->messages());
        $entry = $this->editor->saveCvEntry(Actor::fromRequest($request), $official, null, $data);

        return $this->withOfficial($this->presenter->cvEntryItem($entry), $official, 'cv_entry', 201);
    }

    public function updateCvEntry(Request $request, string $id, ?string $entryId = null): JsonResponse
    {
        if ($entryId === null) {
            $entry = $this->editor->findCvEntry($id);
            $official = $entry->official;
        } else {
            $official = $this->editor->findOfficial($id);
            $entry = $this->editor->findCvEntry($entryId, $official);
        }

        $data = $request->validate($this->rules->cvEntry(partial: true), $this->rules->messages());
        $entry = $this->editor->saveCvEntry(Actor::fromRequest($request), $official, $entry, $data);

        return $this->withOfficial($this->presenter->cvEntryItem($entry), $official, 'cv_entry');
    }

    public function destroyCvEntry(Request $request, string $id, ?string $entryId = null): JsonResponse
    {
        if ($entryId === null) {
            $entry = $this->editor->findCvEntry($id);
            $official = $entry->official;
        } else {
            $official = $this->editor->findOfficial($id);
            $entry = $this->editor->findCvEntry($entryId, $official);
        }

        $this->editor->deleteCvEntry(Actor::fromRequest($request), $entry);

        return $this->withOfficial(null, $official);
    }

    public function reorderCvEntries(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $data = $request->validate($this->rules->cvEntryOrder(), $this->rules->messages());
        $this->editor->reorderCvEntries(Actor::fromRequest($request), $official, $data['ids']);

        return $this->officialResponse($official->fresh());
    }

    // ── Admin JSON API: Evidence Links ─────────────────────────────────

    public function storeEvidence(Request $request, string $id): JsonResponse
    {
        $official = $this->editor->findOfficial($id);
        $data = $request->validate($this->rules->evidenceLink(), $this->rules->messages());
        $evidence = $this->editor->saveEvidenceLink(Actor::fromRequest($request), $official, null, $data);

        return $this->withOfficial($this->presenter->evidenceItem($evidence), $official, 'evidence', 201);
    }

    public function destroyEvidence(Request $request, string $id, ?string $evidenceId = null): JsonResponse
    {
        if ($evidenceId === null) {
            $evidence = $this->editor->findEvidenceLink($id);
            $official = $evidence->official;
        } else {
            $official = $this->editor->findOfficial($id);
            $evidence = $this->editor->findEvidenceLink($evidenceId, $official);
        }

        $this->editor->deleteEvidenceLink(Actor::fromRequest($request), $evidence);

        return $this->withOfficial(null, $official);
    }

    // ── Admin JSON API: Office Slots ───────────────────────────────────

    public function listSlots(): JsonResponse
    {
        $slots = GovtOfficeSlot::query()
            ->with(['institution', 'replacedBy', 'tenures.official'])
            ->withCount('tenures')
            ->orderBy('title_ar')
            ->get();

        $items = $slots->map(fn (GovtOfficeSlot $s) => $this->presenter->slotItem($s))->values()->all();

        return Envelope::make($items, legacy: ['slots' => $items]);
    }

    public function storeSlot(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules->officeSlot(), $this->rules->messages());
        $slot = $this->tracker->saveSlot(Actor::fromRequest($request), null, $data);

        $item = $this->presenter->slotItem($slot);

        return Envelope::make($item, 201, legacy: ['success' => true, 'slot' => $item]);
    }

    public function updateSlot(Request $request, string $id): JsonResponse
    {
        $slot = $this->tracker->findSlot($id);
        $data = $request->validate($this->rules->officeSlot($slot, partial: true), $this->rules->messages());
        $slot = $this->tracker->saveSlot(Actor::fromRequest($request), $slot, $data);

        $item = $this->presenter->slotItem($slot);

        return Envelope::make($item, legacy: ['success' => true, 'slot' => $item]);
    }

    public function destroySlot(Request $request, string $id): JsonResponse
    {
        $slot = $this->tracker->findSlot($id);
        $this->tracker->deleteSlot(Actor::fromRequest($request), $slot);

        return Envelope::make(null, legacy: ['success' => true]);
    }

    private function officialResponse(GovtOfficial $official, int $status = 200): JsonResponse
    {
        $detail = $this->presenter->adminDetail($official);

        return Envelope::make($detail, $status, legacy: ['success' => true, 'official' => $detail]);
    }

    /**
     * A write to a record that belongs to an official (a tenure, CV entry or
     * source): the record is `data`, and the refreshed official the editor
     * redraws from is `included.official`.
     */
    private function withOfficial(mixed $item, ?GovtOfficial $official, ?string $legacyKey = null, int $status = 200): JsonResponse
    {
        $detail = $official ? $this->presenter->adminDetail($official->fresh()) : null;

        $legacy = ['success' => true];
        if ($legacyKey !== null) {
            $legacy[$legacyKey] = $item;
        }
        $legacy['official'] = $detail;

        return Envelope::make($item, $status, included: $detail === null ? [] : ['official' => $detail], legacy: $legacy);
    }
}
