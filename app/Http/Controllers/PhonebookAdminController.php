<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\Phonebook\PhonebookDirectoryService;
use App\Services\Phonebook\PhonebookPresenter;
use App\Services\Phonebook\PhonebookRules;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * HTTP adapter for the phonebook admin.
 *
 * Every write delegates to PhonebookDirectoryService, the third directory
 * service next to SyOfficial and Gov Apps: the rules (ids, per-category order,
 * cache flush, the reorder payload) are the module's, not this transport's.
 * Domain refusals (DirectoryActionException) are rendered into standardized
 * HTTP/JSON responses by bootstrap/app.php.
 */
class PhonebookAdminController extends Controller
{
    use AnswersAdminWrites;

    // Writes answer the presenter's shape, the one the agent tools return for
    // the same record, not the raw model.
    public function __construct(
        private readonly PhonebookDirectoryService $directory,
        private readonly PhonebookPresenter $presenter,
    ) {}

    public function renderIndex()
    {
        return inertia('Admin/Phonebook/Index', [
            'categories' => $this->directory->categories(),
            'entries' => $this->directory->entries(),
            'officialEntities' => SyOfficialDirectoryService::organizationOptions(),
            'pendingSuggestionsCount' => app(DirectorySuggestionService::class)->pendingCount('phonebook'),
        ]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::storeCategory());

        // fresh(): the row as stored, with the columns this request left to
        // their database defaults (icon).
        $category = $this->directory->createCategory(Actor::fromRequest($request), $validated);

        return $this->done('تم إضافة الفئة بنجاح', $this->presenter->category($category->fresh() ?? $category), 201);
    }

    public function updateCategory(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::updateCategory());

        $category = $this->directory->updateCategory(Actor::fromRequest($request), $id, $validated);

        return $this->done('تم تحديث الفئة بنجاح', $this->presenter->category($category));
    }

    public function toggleCategoryActive(Request $request, string $id): JsonResponse
    {
        $category = $this->directory->toggleCategoryActive(Actor::fromRequest($request), $id);

        return $this->done(
            $category->is_active ? 'تم تفعيل الفئة بنجاح' : 'تم إخفاء الفئة بنجاح',
            $this->presenter->category($category),
        );
    }

    public function destroyCategory(Request $request, string $id): JsonResponse
    {
        $this->directory->deleteCategory(Actor::fromRequest($request), $id);

        return $this->done('تم حذف الفئة بنجاح');
    }

    public function storeEntry(Request $request): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::storeEntry());

        // fresh(): the row as stored, defaults included.
        $entry = $this->directory->createEntry(Actor::fromRequest($request), $validated);

        return $this->done('تم إضافة الرقم بنجاح', $this->presenter->entry($entry->fresh() ?? $entry), 201);
    }

    /**
     * Registered for both POST and PUT, matching the other two directories.
     */
    public function updateEntry(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::updateEntry());

        $entry = $this->directory->updateEntry(Actor::fromRequest($request), $id, $validated);

        return $this->done('تم تحديث البيانات بنجاح', $this->presenter->entry($entry));
    }

    public function toggleEntryActive(Request $request, string $id): JsonResponse
    {
        $entry = $this->directory->toggleEntryActive(Actor::fromRequest($request), $id);

        return $this->done($entry->is_active ? 'تم إظهار الرقم بنجاح' : 'تم إخفاء الرقم بنجاح', $this->presenter->entry($entry));
    }

    public function destroyEntry(Request $request, string $id): JsonResponse
    {
        $this->directory->deleteEntry(Actor::fromRequest($request), $id);

        return $this->done('تم حذف الرقم بنجاح');
    }

    public function reorderCategories(Request $request): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::reorderCategories());

        $this->directory->reorderCategories(Actor::fromRequest($request), $validated['orders']);

        return $this->done('تم إعادة الترتيب بنجاح');
    }

    public function reorderEntries(Request $request): JsonResponse
    {
        $validated = $request->validate(PhonebookRules::reorderEntries());

        $this->directory->reorderEntries(Actor::fromRequest($request), $validated['orders']);

        return $this->done('تم إعادة الترتيب بنجاح');
    }
}
