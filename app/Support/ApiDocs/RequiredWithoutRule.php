<?php

namespace App\Support\ApiDocs;

use Dedoc\Scramble\Contracts\AllRulesSchemasTransformer;
use Dedoc\Scramble\Support\RuleTransforming\NormalizedRule;
use Dedoc\Scramble\Support\RuleTransforming\RuleTransformerContext;
use Dedoc\Scramble\Support\RuleTransforming\SchemaBag;

/**
 * Documents Laravel's `required_without:a,b` on the field it guards.
 *
 * Scramble drops the rule, so a pair like `id_token` / `access_token` (send
 * one of the two) reads as two optional fields. OpenAPI cannot express the
 * rule on a single property, so the field's description says it instead.
 *
 * Only loaded through ApiDocumentationServiceProvider, which does nothing
 * when Scramble (a dev dependency) is absent.
 */
final class RequiredWithoutRule implements AllRulesSchemasTransformer
{
    public function shouldHandle(NormalizedRule $rule): bool
    {
        return $rule->is('required_without');
    }

    public function transformAll(SchemaBag $schemaBag, NormalizedRule $rule, RuleTransformerContext $context): void
    {
        $schema = $schemaBag->get($context->field);
        $others = array_values(array_filter($rule->parameters, 'is_string'));

        if ($schema === null || $others === []) {
            return;
        }

        $names = implode(' or ', array_map(fn (string $f): string => "`{$f}`", $others));
        $sentence = "Required when {$names} is not sent.";

        $schema->setDescription(trim($schema->description.' '.$sentence));
    }
}
