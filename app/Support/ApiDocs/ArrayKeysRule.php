<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Contracts\AllRulesSchemasTransformer;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\RuleTransforming\NormalizedRule;
use Dedoc\Scramble\Support\RuleTransforming\RuleTransformerContext;
use Dedoc\Scramble\Support\RuleTransforming\SchemaBag;

/**
 * Documents Laravel's `array:a,b,c` as an object with those keys.
 *
 * The rule limits an array to the listed keys, so the value is a map, not a
 * list. Scramble drops the key list and nests `field.*` rules as list items,
 * which documented the tier-list ballot (`tiers: array:S,A,B,C,D,F` with
 * `tiers.*` ranked lists) as a list of lists: a client generated from the spec
 * sent a ballot the server scores as empty.
 *
 * The fix happens before Scramble nests the flat rule paths: `field` becomes
 * an object and every `field.*…` rule is copied under each listed key
 * (`field.S…`, `field.A…`), which the nesting then turns into properties.
 * No key is marked required; the rule does not require any of them.
 *
 * Only loaded through ApiDocumentationServiceProvider, which does nothing
 * when Scramble (a dev dependency) is absent.
 */
final class ArrayKeysRule implements AllRulesSchemasTransformer
{
    public function shouldHandle(NormalizedRule $rule): bool
    {
        return $rule->is('array') && self::keys($rule) !== [];
    }

    public function transformAll(SchemaBag $schemaBag, NormalizedRule $rule, RuleTransformerContext $context): void
    {
        $field = $context->field;
        $previous = $schemaBag->get($field);
        if ($previous === null) {
            return;
        }

        $object = new ObjectType;
        $object->nullable($previous->nullable);
        $object->setDescription($previous->description);
        $schemaBag->set($field, $object);

        $wildcard = $field.'.*';
        foreach ($schemaBag->all() as $name => $schema) {
            if ($name !== $wildcard && ! str_starts_with($name, $wildcard.'.')) {
                continue;
            }
            $rest = substr($name, strlen($wildcard));
            foreach (self::keys($rule) as $key) {
                $schemaBag->set($field.'.'.$key.$rest, $schema->clone());
            }
            $schemaBag->remove($name);
        }
    }

    /** @return list<string> */
    private static function keys(NormalizedRule $rule): array
    {
        return array_values(array_filter($rule->getParameters(), fn ($key): bool => is_string($key) && $key !== ''));
    }
}
