<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Services\GuessWho\GuessWhoCharacterPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\RedirectResponse;

class GuessWhoAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(private readonly GuessWhoCharacterPresenter $characters) {}

    public function renderIndex()
    {
        $categories = GuessWhoCategory::withCount('characters')->orderBy('id')->get();
        $characters = GuessWhoCharacter::with('category:id,name_ar')->orderBy('id')->get();

        return inertia('Admin/GuessWho/Index', [
            'categories' => $categories,
            'characters' => $characters,
        ]);
    }

    public function storeCategory(Request $request): JsonResponse|RedirectResponse
    {
        $validated = $request->validate([
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'slug' => 'required|string|max:255|unique:guess_who_categories,slug|alpha_dash',
            'is_active' => 'boolean',
        ]);

        $category = GuessWhoCategory::create([
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'],
            'slug' => $validated['slug'],
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return $this->done($request, 'تم إضافة الفئة بنجاح', $category->fresh(), 201);
    }

    public function updateCategory(Request $request, int $id): JsonResponse|RedirectResponse
    {
        $category = GuessWhoCategory::findOrFail($id);

        $validated = $request->validate([
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'slug' => 'required|string|max:255|alpha_dash|unique:guess_who_categories,slug,'.$category->id,
            'is_active' => 'boolean',
        ]);

        $category->update([
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'],
            'slug' => $validated['slug'],
            'is_active' => $validated['is_active'] ?? $category->is_active,
        ]);

        return $this->done($request, 'تم تحديث الفئة بنجاح', $category->fresh());
    }

    public function destroyCategory(Request $request, int $id): JsonResponse|RedirectResponse
    {
        $category = GuessWhoCategory::findOrFail($id);

        $characters = $category->characters()->get(['id', 'image_path']);
        $characterIds = $characters->pluck('id')->all();
        $imagePaths = $characters->pluck('image_path')->filter()->unique()->values()->all();

        DB::transaction(function () use ($category, $characterIds) {
            if (! empty($characterIds)) {
                GuessWhoGame::whereIn('player_1_character_id', $characterIds)
                    ->update(['player_1_character_id' => null]);
                GuessWhoGame::whereIn('player_2_character_id', $characterIds)
                    ->update(['player_2_character_id' => null]);
            }

            GuessWhoGame::where('category_id', $category->id)->delete();
            GuessWhoCharacter::where('category_id', $category->id)->delete();
            $category->delete();
        });

        foreach ($imagePaths as $imagePath) {
            $this->deleteImageIfUnused($imagePath);
        }

        return $this->done($request, 'تم حذف الفئة وشخصياتها بنجاح');
    }

    public function storeCharacter(Request $request): JsonResponse|RedirectResponse
    {
        $validated = $request->validate([
            'category_id' => 'required|exists:guess_who_categories,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'image_file' => 'required|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'attributes' => ['nullable', 'array', $this->keyedMap(...)],
            'attributes.*' => 'nullable|string|max:255',
            'is_active' => 'boolean',
        ]);

        $character = GuessWhoCharacter::create([
            'category_id' => $validated['category_id'],
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'],
            'image_path' => $this->storeImage($request->file('image_file')),
            'attributes' => $validated['attributes'] ?? null,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return $this->done($request, 'تم إضافة الشخصية بنجاح', $this->characters->present($character->fresh()), 201);
    }

    public function updateCharacter(Request $request, int $id): JsonResponse|RedirectResponse
    {
        $character = GuessWhoCharacter::findOrFail($id);

        $validated = $request->validate([
            'category_id' => 'required|exists:guess_who_categories,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'image_file' => 'nullable|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'attributes' => ['nullable', 'array', $this->keyedMap(...)],
            'attributes.*' => 'nullable|string|max:255',
            'is_active' => 'boolean',
        ]);

        $oldImagePath = $character->image_path;
        $imagePath = $oldImagePath;
        if ($request->hasFile('image_file')) {
            $imagePath = $this->storeImage($request->file('image_file'));
        }

        $character->update([
            'category_id' => $validated['category_id'],
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'],
            'image_path' => $imagePath,
            'attributes' => $validated['attributes'] ?? $character->attributes,
            'is_active' => $validated['is_active'] ?? $character->is_active,
        ]);

        if ($oldImagePath && $oldImagePath !== $imagePath) {
            $this->deleteImageIfUnused($oldImagePath);
        }

        return $this->done($request, 'تم تحديث الشخصية بنجاح', $this->characters->present($character->fresh()));
    }

    public function destroyCharacter(Request $request, int $id): JsonResponse|RedirectResponse
    {
        $character = GuessWhoCharacter::findOrFail($id);
        $imagePath = $character->image_path;

        DB::transaction(function () use ($character) {
            GuessWhoGame::where('player_1_character_id', $character->id)
                ->update(['player_1_character_id' => null]);
            GuessWhoGame::where('player_2_character_id', $character->id)
                ->update(['player_2_character_id' => null]);
            $character->delete();
        });

        $this->deleteImageIfUnused($imagePath);

        return $this->done($request, 'تم حذف الشخصية بنجاح');
    }

    /**
     * Store the uploaded image on the configured media disk under
     * `guesswho/characters` and return the relative key (`image_url` resolves
     * it to R2 or `/storage/...`).
     */
    private function storeImage($file): string
    {
        $diskName = GuessWhoCharacter::mediaDisk();
        $name = Str::random(16).'_'.time().'.'.$file->getClientOriginalExtension();

        if ($diskName === 'r2') {
            return Storage::disk('r2')->putFileAs('guesswho/characters', $file, $name, 'public');
        }

        return $file->storeAs('guesswho/characters', $name, $diskName);
    }

    private function deleteImage(?string $path): void
    {
        GuessWhoCharacter::deleteStoredImage($path);
    }

    private function deleteImageIfUnused(?string $path): void
    {
        if (! $path) {
            return;
        }

        if (GuessWhoCharacter::where('image_path', $path)->exists()) {
            return;
        }

        $this->deleteImage($path);
    }

    /**
     * Traits are a keyed map (`{"نظارة": "نعم"}`), never a plain list.
     */
    private function keyedMap(string $attribute, mixed $value, \Closure $fail): void
    {
        if (is_array($value) && $value !== [] && array_is_list($value)) {
            $fail('يجب أن تكون الصفات على شكل اسم وقيمة.');
        }
    }
}
