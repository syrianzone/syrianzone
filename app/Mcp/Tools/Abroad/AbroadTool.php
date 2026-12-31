<?php

namespace App\Mcp\Tools\Abroad;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Abroad\AbroadRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;

/**
 * Shared helpers and schemas for Syrians-abroad admin MCP tools.
 */
abstract class AbroadTool extends AuditedTool
{
    /**
     * Shared JSON Schema properties for a resource in output schemas.
     *
     * @return array<string, mixed>
     */
    protected function resourceOutputProperties(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string(),
            'country' => $schema->string()->nullable(),
            'country_name_ar' => $schema->string()->nullable(),
            'official_entity_id' => $schema->string()->nullable(),
            'kind' => $schema->string(),
            'name_ar' => $schema->string(),
            'name_original' => $schema->string()->nullable(),
            'publisher' => $schema->string()->nullable(),
            'url' => $schema->string(),
            'verified_at' => $schema->string()->nullable(),
            'link_status' => $schema->string()->nullable(),
            'is_active' => $schema->boolean(),
        ];
    }

    /**
     * Shared editable fields for create/update tools.
     *
     * @return array<string, mixed>
     */
    protected function resourceEditableProperties(JsonSchema $schema, bool $creating): array
    {
        $kind = $schema->string()
            ->enum(AbroadRules::kinds())
            ->description('Resource kind from abroad-vocabulary.json (mission, syrian_gov, host_gov, international, ngo, media, data).');

        $nameAr = $schema->string()
            ->description('Arabic resource name.');

        $url = $schema->string()
            ->description('Official resource URL (http or https).');

        $languages = $schema->array()
            ->items($schema->string()->enum(AbroadRules::languages()))
            ->description('Languages the resource is available in (e.g. ["ar", "tr"]).');

        $topics = $schema->array()
            ->items($schema->string()->enum(AbroadRules::topics()))
            ->description('Topics covered (e.g. ["residency", "legal_aid"]).');

        $descriptionAr = $schema->string()
            ->description('Short Arabic description stating what the resource provides without volatile numbers, fees, or deadlines.');

        if ($creating) {
            $kind->required();
            $nameAr->required();
            $url->required();
            $languages->required();
            $topics->required();
            $descriptionAr->required();
        }

        return [
            'country' => $schema->string()
                ->description('Host country slug (e.g. "turkey", "germany") or "global" / null for resources serving Syrians everywhere.')
                ->nullable(),
            'official_entity_id' => $schema->string()
                ->description('Optional SyOfficial official_entities.id to inherit official social channels live.')
                ->nullable(),
            'kind' => $kind,
            'name_ar' => $nameAr,
            'name_original' => $schema->string()
                ->description('Optional name in the host country language.')
                ->nullable(),
            'name_original_lang' => $schema->string()
                ->description('Optional BCP 47 language code for name_original (e.g. "tr", "de", "en").')
                ->nullable(),
            'publisher' => $schema->string()
                ->description('Optional publishing institution name in Arabic.')
                ->nullable(),
            'url' => $url,
            'languages' => $languages,
            'topics' => $topics,
            'description_ar' => $descriptionAr,
            'channels' => $schema->array()
                ->items($schema->object([
                    'platform' => $schema->string()->enum(AbroadRules::channels())->required(),
                    'url' => $schema->string()->required(),
                ]))
                ->description('Optional official social/contact channels for this resource.'),
            'internal_path' => $schema->string()
                ->description('Optional internal Syrian Zone guide path starting with "/" (e.g. "/govapps/mofaex").')
                ->nullable(),
            'sensitive' => $schema->boolean()
                ->description('True for voluntary-return or protection-sensitive programs that require a caution notice.'),
            'source_url' => $schema->string()
                ->description('Verification source URL (defaults to url if omitted).')
                ->nullable(),
            'verified_at' => $schema->string()
                ->description('Date the resource was last verified (YYYY-MM-DD).')
                ->nullable(),
            'verified_via' => $schema->string()
                ->enum(AbroadRules::verifiedVia())
                ->description('How the resource was verified ("browser" or "http").')
                ->nullable(),
            'sort_order' => $schema->integer()
                ->min(0)
                ->description('Display sort order.'),
            'is_active' => $schema->boolean()
                ->description('Whether visible on the public site.'),
        ];
    }

    /**
     * @param  callable(): (Response|ResponseFactory)  $callback
     */
    protected function attempt(callable $callback): Response|ResponseFactory
    {
        try {
            return $callback();
        } catch (DirectoryActionException $e) {
            return Response::error(match ($e->kind) {
                DirectoryActionException::NOT_FOUND => sprintf(
                    '%s Call list-abroad-resources-admin to see valid slugs and countries.',
                    $e->getMessage()
                ),
                DirectoryActionException::ID_TAKEN => sprintf(
                    '%s Pick a different slug or update the existing resource.',
                    $e->getMessage()
                ),
                DirectoryActionException::ID_REQUIRED => sprintf(
                    '%s Slugs use lowercase ASCII letters, digits, and dashes only.',
                    $e->getMessage()
                ),
                default => $e->getMessage(),
            });
        }
    }
}
