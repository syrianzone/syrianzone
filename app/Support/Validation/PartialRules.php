<?php

namespace App\Support\Validation;

/**
 * The partial-update form of a full rule set: every top-level field becomes
 * optional (`sometimes`, no `required`), and each field that is sent still
 * passes the same rules, nested ones included. MCP update tools take only the fields an agent wants to change;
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
            // Only a top-level field becomes optional. A nested rule
            // (`faqs.*.a`) applies to whatever is sent, so a replacement list
            // still has to be complete.
            if (str_contains($field, '.')) {
                $partial[$field] = $rule;

                continue;
            }

            $list = is_string($rule) ? explode('|', $rule) : (is_array($rule) ? $rule : [$rule]);
            $list = array_values(array_filter($list, fn ($r) => $r !== 'required' && $r !== 'sometimes'));

            $partial[$field] = ['sometimes', ...$list];
        }

        return $partial;
    }
}
