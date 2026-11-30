<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Services\GuessWho\GuessWhoCharacterPresenter;
use App\Services\GuessWho\GuessWhoEditor;
use App\Services\GuessWho\GuessWhoRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GuessWhoAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly GuessWhoCharacterPresenter $characters,
        private readonly GuessWhoEditor $editor,
    ) {}

    public function renderIndex()
    {
        return inertia('Admin/GuessWho/Index', [
            'categories' => $this->editor->categories(),
            'characters' => $this->editor->characters(),
        ]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $validated = $request->validate(GuessWhoRules::category());

        return $this->done('تم إضافة الفئة بنجاح', $this->editor->createCategory(Actor::fromRequest($request), $validated), 201);
    }

    public function updateCategory(Request $request, int $id): JsonResponse
    {
        $category = $this->editor->findCategoryOrFail($id);

        $validated = $request->validate(GuessWhoRules::category($id));

        return $this->done('تم تحديث الفئة بنجاح', $this->editor->updateCategory(Actor::fromRequest($request), $category, $validated));
    }

    public function destroyCategory(Request $request, int $id): JsonResponse
    {
        $this->editor->deleteCategory(Actor::fromRequest($request), $this->editor->findCategoryOrFail($id));

        return $this->done('تم حذف الفئة وشخصياتها بنجاح');
    }

    public function storeCharacter(Request $request): JsonResponse
    {
        $validated = $request->validate(GuessWhoRules::character(imageRequired: true));

        $character = $this->editor->createCharacter(Actor::fromRequest($request), $validated, $request->file('image_file'));

        return $this->done('تم إضافة الشخصية بنجاح', $this->characters->present($character), 201);
    }

    public function updateCharacter(Request $request, int $id): JsonResponse
    {
        $character = $this->editor->findCharacterOrFail($id);

        $validated = $request->validate(GuessWhoRules::character(imageRequired: false));

        $character = $this->editor->updateCharacter(
            Actor::fromRequest($request),
            $character,
            $validated,
            $request->hasFile('image_file') ? $request->file('image_file') : null,
        );

        return $this->done('تم تحديث الشخصية بنجاح', $this->characters->present($character));
    }

    public function destroyCharacter(Request $request, int $id): JsonResponse
    {
        $this->editor->deleteCharacter(Actor::fromRequest($request), $this->editor->findCharacterOrFail($id));

        return $this->done('تم حذف الشخصية بنجاح');
    }
}
