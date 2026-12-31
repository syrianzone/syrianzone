<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppRules;
use App\Services\GovApps\GovAppService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * HTTP adapter for the government apps admin.
 *
 * Every write delegates to GovAppService, which is also what the agent MCP
 * tools call. Domain refusals (DirectoryActionException) are rendered into
 * standardized HTTP/JSON responses by bootstrap/app.php.
 */
class GovAppsAdminController extends Controller
{
    use AnswersAdminWrites;

    // Writes answer the presenter's shape, the one the agent tools return for
    // the same record, not the raw model.
    public function __construct(
        private readonly GovAppService $apps,
        private readonly GovAppPresenter $presenter,
    ) {}

    public function renderIndex(GovAppPresenter $presenter)
    {
        return inertia('Admin/GovApps/Index', [
            'apps' => $presenter->items($this->apps->apps()),
            'trashedApps' => $presenter->items($this->apps->trashedApps()),
            'officialEntities' => $this->apps->officialEntityOptions(),
            'pendingSuggestionsCount' => app(DirectorySuggestionService::class)->pendingCount('govapps'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(GovAppRules::store());

        $app = $this->apps->create(
            Actor::fromRequest($request),
            $validated,
            $validated['links'] ?? [],
            $request->file('icon_file'),
        );

        // fresh(): the row as stored, with the columns this request left to
        // their database defaults.
        return $this->done('تم إضافة التطبيق الحكومي بنجاح', $this->presenter->item($app->fresh() ?? $app), 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate(GovAppRules::update());

        $app = $this->apps->update(
            Actor::fromRequest($request),
            $id,
            $validated,
            // null means "leave the existing links alone". The dashboard
            // form always submits this field; a caller that omits links
            // entirely previously wiped the column.
            $validated['links'] ?? null,
            $request->file('icon_file'),
        );

        return $this->done('تم تحديث بيانات التطبيق بنجاح', $this->presenter->item($app->fresh() ?? $app));
    }

    public function toggle(Request $request, string $id): JsonResponse
    {
        $app = $this->apps->toggleActive(Actor::fromRequest($request), $id);

        return $this->done(
            $app->is_active ? 'تم تفعيل التطبيق بنجاح' : 'تم إخفاء التطبيق بنجاح',
            $this->presenter->item($app),
        );
    }

    public function restore(Request $request, string $id): JsonResponse
    {
        $app = $this->apps->restore(Actor::fromRequest($request), $id);

        return $this->done('تمت استعادة التطبيق بنجاح', $this->presenter->item($app));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $this->apps->delete(Actor::fromRequest($request), $id);

        return $this->done('تم حذف التطبيق بنجاح');
    }

    public function reorder(Request $request): JsonResponse
    {
        $validated = $request->validate(GovAppRules::reorder());

        $this->apps->reorder(Actor::fromRequest($request), $validated['orders']);

        return $this->done('تم إعادة الترتيب بنجاح');
    }
}
