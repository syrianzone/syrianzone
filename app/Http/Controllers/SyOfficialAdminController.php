<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Services\SyOfficial\SyOfficialRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin dashboard for the SyOfficial directory.
 *
 * This class is now only a transport adapter: validation, then a delegation to
 * SyOfficialDirectoryService. The same service backs the agent MCP tools, so a
 * rule enforced here is enforced there too. Domain refusals
 * (DirectoryActionException) are rendered into standardized HTTP/JSON responses
 * by bootstrap/app.php.
 */
class SyOfficialAdminController extends Controller
{
    use AnswersAdminWrites;

    // Writes answer the presenter's shape, the one the agent tools return for
    // the same record, not the raw model.
    public function __construct(
        private readonly SyOfficialDirectoryService $directory,
        private readonly SyOfficialPresenter $presenter,
    ) {}

    public function renderIndex()
    {
        return inertia('Admin/SyOfficial/Index', [
            'categories' => $this->directory->categories(),
            'entities' => $this->directory->entities(),
            'pendingSuggestionsCount' => app(DirectorySuggestionService::class)->pendingCount('syofficial'),
        ]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::storeCategory());

        // fresh(): the row as stored, with the columns this request left to
        // their database defaults (icon).
        $category = $this->directory->createCategory(Actor::fromRequest($request), $validated);

        return $this->done('تم إضافة الفئة بنجاح', $this->presenter->category($category->fresh() ?? $category), 201);
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::updateCategory());

        $category = $this->directory->updateCategory(Actor::fromRequest($request), $id, $validated);

        return $this->done('تم تحديث الفئة بنجاح', $this->presenter->category($category));
    }

    public function toggleCategory(Request $request, string $id): JsonResponse
    {
        $category = $this->directory->toggleCategoryActive(Actor::fromRequest($request), $id);

        return $this->done(
            $category->is_active ? 'تم تفعيل الفئة بنجاح' : 'تم تعطيل الفئة بنجاح',
            $this->presenter->category($category),
        );
    }

    public function destroyCategory(Request $request, string $id): JsonResponse
    {
        $this->directory->deleteCategory(Actor::fromRequest($request), $id);

        return $this->done('تم حذف الفئة بنجاح');
    }

    public function storeEntity(Request $request): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::storeEntity());

        $entity = $this->directory->createEntity(
            Actor::fromRequest($request),
            $validated,
            $validated['socials'] ?? [],
            $request->file('image_file'),
        );

        // fresh(): the row as stored, with the columns this request left to
        // their database defaults.
        return $this->done('تم إضافة الجهة الرسمية بنجاح', $this->presenter->entity($entity->fresh() ?? $entity), 201);
    }

    /**
     * Registered for both POST and PUT. The Inertia form posts, the agent-facing
     * convention uses PUT; same handler either way.
     */
    public function updateEntity(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::updateEntity());

        $entity = $this->directory->updateEntity(
            Actor::fromRequest($request),
            $id,
            $validated,
            // null means "leave the existing list alone". The dashboard form
            // always submits this field, so its behaviour is unchanged; the
            // difference only shows for a caller that omits socials entirely,
            // which previously wiped the column.
            $validated['socials'] ?? null,
            $request->file('image_file'),
        );

        return $this->done('تم تحديث البيانات بنجاح', $this->presenter->entity($entity->fresh() ?? $entity));
    }

    public function toggleEntity(Request $request, string $id): JsonResponse
    {
        $entity = $this->directory->toggleEntityActive(Actor::fromRequest($request), $id);

        return $this->done(
            $entity->is_active ? 'تم تفعيل الجهة الرسمية بنجاح' : 'تم تعطيل الجهة الرسمية بنجاح',
            $this->presenter->entity($entity),
        );
    }

    public function destroyEntity(Request $request, string $id): JsonResponse
    {
        $this->directory->deleteEntity(Actor::fromRequest($request), $id);

        return $this->done('تم حذف الجهة الرسمية بنجاح');
    }

    public function reorderCategories(Request $request): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::reorderCategories());

        $this->directory->reorderCategories(Actor::fromRequest($request), $validated['orders']);

        return $this->done('تم إعادة الترتيب بنجاح');
    }

    public function reorderEntities(Request $request): JsonResponse
    {
        $validated = $request->validate(SyOfficialRules::reorderEntities());

        $this->directory->reorderEntities(Actor::fromRequest($request), $validated['orders']);

        return $this->done('تم إعادة الترتيب بنجاح');
    }
}
