<?php

namespace App\Support\Validation;

/**
 * The partial-update form of a full rule set: every field becomes optional
 * (`sometimes`, no `required`), and each field that is sent still passes the
 * same rules. MCP update tools take only the fields an agent wants to change;
 * the web form sends them all. Both validate against the one Rules class.
 */
final class PartialRules
{
    /**
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    public static function of(array $rules): array
    {
        $partial = [];

        foreach ($rules as $field => $rule) {
            $list = is_string($rule) ? explode('|', $rule) : (is_array($rule) ? $rule : [$rule]);
            $list = array_values(array_filter($list, fn ($r) => $r !== 'required' && $r !== 'sometimes'));

            $partial[$field] = ['sometimes', ...$list];
        }

        return $partial;
    }
}
