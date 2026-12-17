<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Models\JobListing;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\Jobs\JobPresenter;
use App\Services\Jobs\JobRules;
use App\Services\Jobs\JobService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/jobs: job listings, the state of their sources, and visitor suggestions. */
class JobsAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly JobService $service,
        private readonly JobPresenter $presenter,
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(Request $request): Response
    {
        $linked = array_values(array_filter([$request->string('edit')->toString(), ...$this->suggestions->pendingTargets('jobs')]));

        return Inertia::render('Admin/Jobs/Index', [
            'jobs' => $this->service->list($linked)->map(fn (JobListing $job) => $this->presenter->job($job))->values()->all(),
            'sources' => $this->presenter->sources(),
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('jobs'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(JobRules::store());

        $job = $this->service->create(Actor::fromRequest($request), $validated);

        return $this->done('تمت إضافة الوظيفة بنجاح', $this->presenter->job($job), 201);
    }

    public function update(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate(JobRules::update());

        $job = $this->service->update(Actor::fromRequest($request), $slug, $validated);

        return $this->done('تم تحديث الوظيفة بنجاح', $this->presenter->job($job));
    }

    public function toggle(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate(JobRules::toggle());

        $isActive = array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null;
        $job = $this->service->setActive(Actor::fromRequest($request), $slug, $isActive);

        return $this->done($job->is_active ? 'تم إظهار الوظيفة بنجاح' : 'تم إخفاء الوظيفة بنجاح', $this->presenter->job($job));
    }
}
