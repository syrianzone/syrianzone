<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Contracts\RuleTransformer;
use Dedoc\Scramble\Support\Generator\Types\Type;
use Dedoc\Scramble\Support\RuleTransforming\NormalizedRule;
use Dedoc\Scramble\Support\RuleTransforming\RuleTransformerContext;

/**
 * Documents a `regex:` rule as a pattern a JSON Schema reader can use.
 *
 * Scramble strips the `/…/` delimiters of a PHP pattern but no others, so a
 * rule written `#^(https?://|/storage/)#i` reached the spec with its `#`s and
 * its flag, which no client can match against. This strips any delimiter and
 * the flags after it. A JSON Schema pattern has no flags: when the rule was
 * case-insensitive the description says so, since the pattern alone would be
 * stricter than the API.
 *
 * Runs after Scramble's own `regex` transformer. Only loaded through
 * ApiDocumentationServiceProvider.
 */
final class RegexPatternRule implements RuleTransformer
{
    public function shouldHandle(NormalizedRule $rule): bool
    {
        return $rule->is('regex');
    }

    public function toSchema(Type $previous, NormalizedRule $rule, RuleTransformerContext $context): Type
    {
        $pattern = $previous->pattern;

        if (! is_string($pattern) || preg_match('/^([#~!@%|])(.*)\1([a-zA-Z]*)$/s', $pattern, $m) !== 1) {
            return $previous;
        }

        $previous->pattern($m[2]);

        if (str_contains($m[3], 'i')) {
            $previous->setDescription(trim($previous->description.' Matched without regard to letter case.'));
        }

        return $previous;
    }
}
