<?php

namespace App\Services\GuessWho;

use App\Support\Validation\PartialRules;

/**
 * Validation rules for Guess Who: the game endpoints here, the editor's below.
 */
final class GuessWhoRules
{
    /**
     * Opening a room: a numeric category id or `random`, and the creator's session.
     *
     * @return array<string, mixed>
     */
    public static function newRoom(): array
    {
        return [
            // A numeric category id, or `random` for a mixed game.
            'category_id' => 'nullable|string',
            'player_session' => 'required|string',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function join(): array
    {
        return ['player_session' => 'required|string'];
    }

    /**
     * A move: tiny by design (a character id, a count, a flag).
     *
     * @return array<string, string>
     */
    public static function move(): array
    {
        return [
            'sender_session' => 'required|string',
            'action' => 'required|string|max:40',
            'payload' => 'nullable|array',
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function state(): array
    {
        return ['sender_session' => 'required|string'];
    }

    /**
     * A category, new or edited; its slug stays unique among the others.
     *
     * @return array<string, string>
     */
    public static function category(?int $id = null): array
    {
        return [
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'slug' => $id === null
                ? 'required|string|max:255|unique:guess_who_categories,slug|alpha_dash'
                : 'required|string|max:255|alpha_dash|unique:guess_who_categories,slug,'.$id,
            'is_active' => 'boolean',
        ];
    }

    /**
     * A character, new (an image is required) or edited (an image is optional).
     *
     * @return array<string, mixed>
     */
    public static function character(bool $imageRequired): array
    {
        return [
            'category_id' => 'required|exists:guess_who_categories,id',
            'name_ar' => 'required|string|max:255',
            'name_en' => 'required|string|max:255',
            'image_file' => ($imageRequired ? 'required' : 'nullable').'|image|max:5120|dimensions:max_width=4800,max_height=4800',
            'attributes' => ['nullable', 'array', self::keyedMap(...)],
            'attributes.*' => 'nullable|string|max:255',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Traits are a keyed map (`{"نظارة": "نعم"}`), never a plain list.
     */
    public static function keyedMap(string $attribute, mixed $value, \Closure $fail): void
    {
        if (is_array($value) && $value !== [] && array_is_list($value)) {
            $fail('يجب أن تكون الصفات على شكل اسم وقيمة.');
        }
    }

    /**
     * An agent's new character: the editor's fields, with a stored
     * `image_path` in place of an upload.
     *
     * @return array<string, mixed>
     */
    public static function agentCharacter(): array
    {
        $rules = self::character(imageRequired: false);
        unset($rules['image_file']);

        return [
            ...$rules,
            'image_path' => ['sometimes', 'nullable', 'string', 'max:1024', 'regex:'.GuessWhoEditor::IMAGE_PATH_PATTERN],
        ];
    }

    /**
     * An agent's edit of a character: its id, and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public static function agentCharacterChanges(): array
    {
        return [...self::characterRef(), ...PartialRules::of(self::agentCharacter())];
    }

    /**
     * Naming one character.
     *
     * @return array<string, string>
     */
    public static function characterRef(): array
    {
        return ['id' => 'required|integer|min:1'];
    }

    /**
     * Filtering the category list.
     *
     * @return array<string, string>
     */
    public static function categoryFilters(): array
    {
        return ['only_active' => 'sometimes|boolean'];
    }

    /**
     * Filtering the character list.
     *
     * @return array<string, string>
     */
    public static function characterFilters(): array
    {
        return [
            'category_id' => 'sometimes|integer|min:1',
            'only_active' => 'sometimes|boolean',
        ];
    }
}
