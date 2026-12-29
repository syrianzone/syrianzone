<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Contracts\AllRulesSchemasTransformer;
use Dedoc\Scramble\Support\RuleTransforming\NormalizedRule;
use Dedoc\Scramble\Support\RuleTransforming\RuleTransformerContext;
use Dedoc\Scramble\Support\RuleTransforming\SchemaBag;

/**
 * Documents Laravel's `required_if:field,value` on the field it guards.
 *
 * Scramble drops the rule, so a field that is mandatory for one status reads
 * as optional. OpenAPI cannot express the condition on a single property, so
 * the field's description says it instead. Validation is unchanged.
 *
 * Only loaded through ApiDocumentationServiceProvider.
 */
final class RequiredIfRule implements AllRulesSchemasTransformer
{
    public function shouldHandle(NormalizedRule $rule): bool
    {
        return $rule->is('required_if');
    }

    public function transformAll(SchemaBag $schemaBag, NormalizedRule $rule, RuleTransformerContext $context): void
    {
        $schema = $schemaBag->get($context->field);
        $parameters = array_values(array_filter($rule->parameters, 'is_string'));

        if ($schema === null || count($parameters) < 2) {
            return;
        }

        $other = array_shift($parameters);
        $values = implode(' or ', array_map(fn (string $v): string => "`{$v}`", $parameters));
        $sentence = "Required (and not null) when `{$other}` is {$values}.";

        $schema->setDescription(trim($schema->description.' '.$sentence));
    }
}
