<?php

namespace App\Services\GuessWho;

use App\Exceptions\ActionNotAllowed;
use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\GuessWhoGame;
use App\Support\Auth\Actor;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The Guess Who editor's writes: categories and characters, their images on
 * the media disk, and detaching them from games before they go. Whichever
 * caller makes a write (the dashboard over HTTP or an MCP tool), it checks the
 * actor's capability through GuessWhoPolicy first.
 */
class GuessWhoEditor
{
    /** A portrait path the app itself writes: under `guesswho/`, no `..`. */
    public const IMAGE_PATH_PATTERN = '/^guesswho\/(?!.*\.\.)[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/';

    public function __construct(private readonly GuessWhoPolicy $policy) {}

    /**
     * The categories with their `characters_count`, or only the active ones.
     *
     * @return Collection<int, GuessWhoCategory>
     */
    public function categories(bool $onlyActive = false): Collection
    {
        return GuessWhoCategory::withCount('characters')
            ->when($onlyActive, fn ($q) => $q->where('is_active', true))
            ->orderBy('id')
            ->get();
    }

    /**
     * The characters with their category, optionally of one category or only
     * the active ones.
     *
     * @return Collection<int, GuessWhoCharacter>
     */
    public function characters(?int $categoryId = null, bool $onlyActive = false): Collection
    {
        return GuessWhoCharacter::with('category:id,name_ar')
            ->when($categoryId !== null, fn ($q) => $q->where('category_id', $categoryId))
            ->when($onlyActive, fn ($q) => $q->where('is_active', true))
            ->orderBy('id')
            ->get();
    }

    /** A character by id, or null. */
    public function findCharacter(int $id): ?GuessWhoCharacter
    {
        return GuessWhoCharacter::find($id);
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
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createCategory(Actor $actor, array $attributes): GuessWhoCategory
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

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
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function updateCategory(Actor $actor, GuessWhoCategory $category, array $attributes): GuessWhoCategory
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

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
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCategory(Actor $actor, GuessWhoCategory $category): void
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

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
     * A character with its portrait: an uploaded image (the dashboard), or a
     * stored `image_path` (an agent; empty when none is given).
     *
     * @param  array{category_id: int|string, name_ar: string, name_en: string, image_path?: string|null, attributes?: array<string, string|null>|null, is_active?: bool}  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createCharacter(Actor $actor, array $attributes, ?UploadedFile $image): GuessWhoCharacter
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

        $character = GuessWhoCharacter::create([
            'category_id' => $attributes['category_id'],
            'name_ar' => $attributes['name_ar'],
            'name_en' => $attributes['name_en'],
            'image_path' => $image !== null ? $this->storeImage($image) : ($attributes['image_path'] ?? ''),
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
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function updateCharacter(Actor $actor, GuessWhoCharacter $character, array $attributes, ?UploadedFile $image): GuessWhoCharacter
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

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

    /**
     * Changes only the given fields of a character (an agent's partial edit).
     * A new `image_path` is stored as given; the old file is left in place.
     *
     * @param  array<string, mixed>  $changes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function changeCharacter(Actor $actor, GuessWhoCharacter $character, array $changes): GuessWhoCharacter
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

        $character->update($changes);

        return $character;
    }

    /**
     * Deletes a character after detaching it from games, then its unused image.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCharacter(Actor $actor, GuessWhoCharacter $character): void
    {
        $this->policy->authorize($actor, GuessWhoPolicy::MANAGE);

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
        // The extension comes from the content, never from the client's file name:
        // the media store sets the Content-Type from the key.
        $name = Str::random(16).'_'.time().'.'.$file->extension();

        if ($diskName === 'r2') {
            return Storage::disk('r2')->putFileAs('guesswho/characters', $file, $name, 'public');
        }

        return $file->storeAs('guesswho/characters', $name, $diskName);
    }

    private function deleteImageIfUnused(?string $path): void
    {
        $stored = GuessWhoCharacter::storedImage($path);
        if ($stored === null) {
            return;
        }

        // Another row can name the same file in another form (its key, or a URL
        // on any host of the media store), so each path is resolved before it is
        // compared. The roster is small enough to read every path.
        $inUse = GuessWhoCharacter::query()->distinct()->pluck('image_path')
            ->contains(fn (?string $other): bool => GuessWhoCharacter::storedImage($other) === $stored);
        if ($inUse) {
            return;
        }

        GuessWhoCharacter::deleteStoredImage($path);
    }
}
