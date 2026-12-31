<?php

namespace App\Services\Chess;

use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class ChessReactionRules
{
    public static function store(): array
    {
        return [
            'reaction' => ['bail', 'required', 'string', Rule::in(['good_luck', 'nice', 'wow', 'thinking', 'gg', 'thanks'])],
        ];
    }

    public static function rejectExtraFields(array $keys): void
    {
        if (array_diff($keys, ['reaction'])) {
            throw ValidationException::withMessages(['reaction' => 'اختر تفاعلاً واحداً فقط.']);
        }
    }

    public static function messages(): array
    {
        return [
            'reaction.required' => 'اختر تفاعلاً.',
            'reaction.string' => 'اختر تفاعلاً من القائمة.',
            'reaction.in' => 'اختر تفاعلاً من القائمة.',
        ];
    }
}
