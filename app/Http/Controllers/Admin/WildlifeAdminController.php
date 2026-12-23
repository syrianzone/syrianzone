<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Wildlife\WildlifeDirectory;
use App\Services\Wildlife\WildlifeEditor;
use App\Services\Wildlife\WildlifePresenter;
use App\Services\Wildlife\WildlifeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class WildlifeAdminController extends Controller
{
    public function __construct(
        private readonly WildlifeDirectory $directory,
        private readonly WildlifeEditor $editor,
        private readonly WildlifePresenter $presenter,
        private readonly WildlifeRules $rules,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/Wildlife/Index', [
            'species' => $this->presenter->summaries($this->directory->search()),
            'options' => $this->directory->options(),
        ]);
    }

    /**
     * List all wildlife species (including drafts and hidden records) in display order.
     */
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules->adminFilters());

        $species = $this->directory->search(
            state: isset($data['state']) ? (string) $data['state'] : null,
            hasDraft: array_key_exists('has_draft', $data) ? (bool) $data['has_draft'] : null,
            group: isset($data['group']) ? (string) $data['group'] : null,
            query: (string) ($data['query'] ?? ''),
        );

        return Envelope::make($this->presenter->summaries($species));
    }

    /**
     * Fetch one wildlife species record, including published record and pending draft.
     */
    public function show(string $slug): JsonResponse
    {
        return Envelope::make($this->presenter->detail($this->directory->speciesOrFail($slug)));
    }

    /**
     * Controlled vocabularies and starter template for wildlife species authoring.
     */
    public function options(): JsonResponse
    {
        return Envelope::make($this->directory->options());
    }

    /**
     * Create a new wildlife species as an unpublished draft.
     */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules->newSpecies());

        $species = $this->editor->create(
            Actor::fromRequest($request),
            $data['record'],
            isset($data['after_slug']) && $data['after_slug'] !== '' ? (string) $data['after_slug'] : null,
        );

        return Envelope::make($this->presenter->detail($species), 201);
    }

    /**
     * Replace a wildlife species' pending draft without changing its published record.
     */
    public function updateDraft(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->draftBody());

        $species = $this->editor->saveDraft(
            Actor::fromRequest($request),
            $slug,
            $data['record'],
            (int) $data['expected_version'],
        );

        return Envelope::make($this->presenter->detail($species));
    }

    /**
     * Discard a wildlife species' pending draft while leaving any published record intact.
     */
    public function discardDraft(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->versionedBody());

        $species = $this->editor->discardDraft(
            Actor::fromRequest($request),
            $slug,
            (int) $data['expected_version'],
        );

        return Envelope::make($this->presenter->detail($species));
    }

    /**
     * Publish a wildlife species draft or re-show a hidden species.
     */
    public function publish(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->versionedBody());

        $species = $this->editor->publish(
            Actor::fromRequest($request),
            $slug,
            (int) $data['expected_version'],
        );

        return Envelope::make($this->presenter->detail($species));
    }

    /**
     * Hide a published wildlife species from the public guide.
     */
    public function unpublish(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->versionedBody());

        $species = $this->editor->unpublish(
            Actor::fromRequest($request),
            $slug,
            (int) $data['expected_version'],
        );

        return Envelope::make($this->presenter->detail($species));
    }

    /**
     * Reorder a wildlife species right after another species (or first when after_slug is null).
     */
    public function move(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->moveBody());

        $species = $this->editor->move(
            Actor::fromRequest($request),
            $slug,
            isset($data['after_slug']) && $data['after_slug'] !== '' ? (string) $data['after_slug'] : null,
            (int) $data['expected_version'],
        );

        return Envelope::make($this->presenter->summary($species));
    }

    /**
     * Permanently delete a wildlife species (published record and draft).
     */
    public function destroy(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate($this->rules->versionedBody());

        $this->editor->delete(
            Actor::fromRequest($request),
            $slug,
            (int) $data['expected_version'],
        );

        return Envelope::make(null);
    }
}
