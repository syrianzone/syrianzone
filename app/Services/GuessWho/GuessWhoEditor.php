<?php

namespace App\Services\GuessWho;

use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The Guess Who editor's writes: categories and characters, their images on
 * the media disk, and detaching them from games before they go.
 */
class GuessWhoEditor
{
    /**
     * @return Collection<int, GuessWhoCategory>
     */
    public function categories(): Collection
    {
        return GuessWhoCategory::withCount('characters')->orderBy('id')->get();
    }

    /**
     * @return Collection<int, GuessWhoCharacter>
     */
    public function characters(): Collection
    {
        return GuessWhoCharacter::with('category:id,name_ar')->orderBy('id')->get();
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findCategoryOrFail(int $id): GuessWhoCategory
    {
        return GuessWhoCategory::findOrFail($id);
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findCharacterOrFail(int $id): GuessWhoCharacter
    {
        return GuessWhoCharacter::findOrFail($id);
    }

    /**
     * @param  array{name_ar: string, name_en: string, slug: string, is_active?: bool}  $attributes
     */
    public function createCategory(array $attributes): GuessWhoCategory
    {
        $category = GuessWhoCategory::create([
            'name_ar' => $attributes['name_ar'],
            'name_en' => $attributes['name_en'],
            'slug' => $attributes['slug'],
            'is_active' => $attributes['is_active'] ?? true,
        ]);

        return $category->fresh();
    }

    /**
     * @param  array{name_ar: string, name_en: string, slug: string, is_active?: bool}  $attributes
     */
    public function updateCategory(GuessWhoCategory $category, array $attributes): GuessWhoCategory
    {
        $category->update([
            'name_ar' => $attributes['name_ar'],
            'name_en' => $attributes['name_en'],
            'slug' => $attributes['slug'],
            'is_active' => $attributes['is_active'] ?? $category->is_active,
        ]);

        return $category->fresh();
    }

    /**
     * Deletes a category, its characters and its games, and detaches the
     * characters from games in other categories; then drops the images no
     * other character uses.
     */
    public function deleteCategory(GuessWhoCategory $category): void
    {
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
    }

    /**
     * @param  array{category_id: int|string, name_ar: string, name_en: string, attributes?: array<string, string|null>|null, is_active?: bool}  $attributes
     */
    public function createCharacter(array $attributes, UploadedFile $image): GuessWhoCharacter
    {
        $character = GuessWhoCharacter::create([
            'category_id' => $attributes['category_id'],
            'name_ar' => $attributes['name_ar'],
            'name_en' => $attributes['name_en'],
            'image_path' => $this->storeImage($image),
            'attributes' => $attributes['attributes'] ?? null,
            'is_active' => $attributes['is_active'] ?? true,
        ]);

        return $character->fresh();
    }

    /**
     * Updates a character, replacing its image when a new one is given (the
     * old file goes once no other character uses it).
     *
     * @param  array{category_id: int|string, name_ar: string, name_en: string, attributes?: array<string, string|null>|null, is_active?: bool}  $attributes
     */
    public function updateCharacter(GuessWhoCharacter $character, array $attributes, ?UploadedFile $image): GuessWhoCharacter
    {
        $oldImagePath = $character->image_path;
        $imagePath = $image !== null ? $this->storeImage($image) : $oldImagePath;

        $character->update([
            'category_id' => $attributes['category_id'],
            'name_ar' => $attributes['name_ar'],
            'name_en' => $attributes['name_en'],
            'image_path' => $imagePath,
            'attributes' => $attributes['attributes'] ?? $character->attributes,
            'is_active' => $attributes['is_active'] ?? $character->is_active,
        ]);

        if ($oldImagePath && $oldImagePath !== $imagePath) {
            $this->deleteImageIfUnused($oldImagePath);
        }

        return $character->fresh();
    }

    /** Deletes a character after detaching it from games, then its unused image. */
    public function deleteCharacter(GuessWhoCharacter $character): void
    {
        $imagePath = $character->image_path;

        DB::transaction(function () use ($character) {
            GuessWhoGame::where('player_1_character_id', $character->id)
                ->update(['player_1_character_id' => null]);
            GuessWhoGame::where('player_2_character_id', $character->id)
                ->update(['player_2_character_id' => null]);
            $character->delete();
        });

        $this->deleteImageIfUnused($imagePath);
    }

    /**
     * Stores an uploaded image on the media disk under `guesswho/characters`
     * and returns the relative key (`image_url` resolves it to R2 or
     * `/storage/...`).
     */
    private function storeImage(UploadedFile $file): string
    {
        $diskName = GuessWhoCharacter::mediaDisk();
        $name = Str::random(16).'_'.time().'.'.$file->getClientOriginalExtension();

        if ($diskName === 'r2') {
            return Storage::disk('r2')->putFileAs('guesswho/characters', $file, $name, 'public');
        }

        return $file->storeAs('guesswho/characters', $name, $diskName);
    }

    private function deleteImageIfUnused(?string $path): void
    {
        if (! $path) {
            return;
        }

        if (GuessWhoCharacter::where('image_path', $path)->exists()) {
            return;
        }

        GuessWhoCharacter::deleteStoredImage($path);
    }
}
