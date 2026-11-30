<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Contracts\RuleTransformer;
use Dedoc\Scramble\Support\Generator\Types\IntegerType;
use Dedoc\Scramble\Support\Generator\Types\Type;
use Dedoc\Scramble\Support\RuleTransforming\NormalizedRule;
use Dedoc\Scramble\Support\RuleTransforming\RuleTransformerContext;
use Illuminate\Validation\Rules\In;

/**
 * Documents `in:` values on an integer field as numbers.
 *
 * Scramble writes every `in:` value as a string, so `integer|in:1,2` became
 * `{type: integer, enum: ["1", "2"]}`: a schema no value satisfies, and a
 * generated client type that takes strings. Runs after Scramble's own `in`
 * transformer and only touches an integer schema whose values are all whole
 * numbers.
 *
 * Only loaded through ApiDocumentationServiceProvider, which does nothing
 * when Scramble (a dev dependency) is absent.
 */
final class IntegerEnumRule implements RuleTransformer
{
    public function shouldHandle(NormalizedRule $rule): bool
    {
        return $rule->is('in') || $rule->instanceOf(In::class);
    }

    public function toSchema(Type $previous, NormalizedRule $rule, RuleTransformerContext $context): Type
    {
        if (! $previous instanceof IntegerType || $previous->enum === []) {
            return $previous;
        }

        $values = [];
        foreach ($previous->enum as $value) {
            if (! is_string($value) && ! is_int($value)) {
                return $previous;
            }
            if (is_string($value) && preg_match('/^-?\d+$/', $value) !== 1) {
                return $previous;
            }
            $values[] = (int) $value;
        }

        return $previous->enum($values);
    }
}
