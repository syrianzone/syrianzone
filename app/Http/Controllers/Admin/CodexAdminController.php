<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Codex\CodexData;
use App\Services\Codex\CodexEditor;
use App\Services\Codex\CodexPresenter;
use App\Services\Codex\CodexRules;
use App\Services\Directories\DirectorySuggestionService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/codex and /api/v1/admin/codex/*: editorial management for Codex projects and suggestions. */
class CodexAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly CodexData $data,
        private readonly CodexEditor $editor,
        private readonly CodexPresenter $presenter,
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/Codex/Index', [
            'projects' => $this->data->adminProjects(['include_hidden' => true]),
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('codex'),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate(CodexRules::adminProjectsIndex());

        return Envelope::make($this->data->adminProjects($filters));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(CodexRules::project());

        $project = $this->editor->create(Actor::fromRequest($request), $validated);

        return $this->done('تمت إضافة المشروع إلى دليل كوديكس بنجاح', $this->presenter->project($project), 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate(CodexRules::project($id, isUpdate: true));

        $project = $this->editor->update(Actor::fromRequest($request), $id, $validated);

        return $this->done('تم تحديث بيانات المشروع بنجاح', $this->presenter->project($project));
    }

    public function toggle(Request $request, int $id): JsonResponse
    {
        $project = $this->editor->toggleHidden(Actor::fromRequest($request), $id);

        return $this->done(
            $project->is_hidden ? 'تم إخفاء المشروع من الدليل العام' : 'تم إظهار المشروع في الدليل العام',
            $this->presenter->project($project),
        );
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->editor->delete(Actor::fromRequest($request), $id);

        return $this->done('تم حذف المشروع بنجاح');
    }
}
