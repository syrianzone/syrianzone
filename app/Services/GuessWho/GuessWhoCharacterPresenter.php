<?php

namespace App\Services\GuessWho;

use App\Models\GuessWhoCharacter;
use App\Support\JsonMap;

/**
 * A Guess Who character as the admin API returns it.
 *
 * Written out rather than serialising the model: the `attributes` column
 * shares its name with Eloquent's own `$attributes` property, so the contract
 * generator cannot read its type from the model. These are the model's own
 * keys, `image_url` included.
 */
final class GuessWhoCharacterPresenter
{
    /**
     * @return array{id: int, category_id: int, name_ar: string, name_en: string, image_path: string, image_url: string, attributes: array<string, string|null>|null, is_active: bool, created_at: string|null, updated_at: string|null}
     */
    public function present(GuessWhoCharacter $character): array
    {
        return [
            'id' => (int) $character->id,
            'category_id' => (int) $character->category_id,
            'name_ar' => (string) $character->name_ar,
            'name_en' => (string) $character->name_en,
            'image_path' => (string) $character->image_path,
            'image_url' => (string) $character->image_url,
            // A keyed map: always a JSON object, `{}` when every attribute was cleared.
            'attributes' => $this->attributes($character->getAttribute('attributes')),
            'is_active' => (bool) $character->is_active,
            'created_at' => $character->created_at?->toJSON(),
            'updated_at' => $character->updated_at?->toJSON(),
        ];
    }

    /**
     * The traits as stored, with every value a string or null: writes are
     * validated that way, and this keeps a hand-edited row to the contract.
     *
     * @return array<string, string|null>|null
     */
    private function attributes(mixed $stored): array|\stdClass|null
    {
        if (! is_array($stored)) {
            return null;
        }

        $traits = [];
        foreach ($stored as $name => $value) {
            $traits[(string) $name] = is_scalar($value) ? (string) $value : null;
        }

        return JsonMap::of($traits);
    }
}
