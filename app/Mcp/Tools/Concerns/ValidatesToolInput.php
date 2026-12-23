<?php

namespace App\Mcp\Tools\Concerns;

use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Arr;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;

/**
 * How every MCP tool takes its input: rules from the module's Rules class (the
 * same source the HTTP endpoints validate against), checked in one place.
 * McpToolContractTest holds each tool's schema() to exactly these fields and
 * required fields, so the schema an agent sees and the rules it is held to
 * cannot drift apart.
 */
trait ValidatesToolInput
{
    /**
     * When non-null, this tool accepts optional `limit` (1..$maxLimit,
     * defaulting to $defaultLimit) and `offset` (>= 0, defaulting to 0)
     * arguments via sharedRules(), so list tools stay bounded while allowing
     * agents to page past the first batch without duplicating rules across
     * module Rules classes.
     */
    protected ?int $defaultLimit = null;

    protected int $maxLimit = 200;

    /**
     * The tool's input rules: one call on the module's Rules class, or [] for
     * a tool that takes no input.
     *
     * @return array<string, mixed>
     */
    protected function inputRules(Request $request): array
    {
        return [];
    }

    /**
     * Custom messages for inputRules(), usually the module's Rules messages.
     *
     * @return array<string, string>
     */
    protected function messages(): array
    {
        return [];
    }

    /**
     * Rules a whole kind of tool adds to its module's, whatever the module
     * (AuditedTool: `confirm` on a permanent delete). A rule the module
     * already declares wins.
     *
     * @return array<string, mixed>
     */
    protected function sharedRules(): array
    {
        return $this->limitRules();
    }

    /**
     * @return array<string, mixed>
     */
    protected function limitRules(): array
    {
        return $this->defaultLimit !== null
            ? [
                'limit' => ['sometimes', 'integer', 'min:1', 'max:'.$this->maxLimit],
                'offset' => ['sometimes', 'integer', 'min:0'],
            ]
            : [];
    }

    protected function limitField(JsonSchema $schema, string $itemLabel = 'items'): Type
    {
        $default = $this->defaultLimit ?? 100;

        return $schema->integer()
            ->description("Maximum {$itemLabel} to return (1-{$this->maxLimit}, default {$default}).")
            ->min(1)
            ->max($this->maxLimit)
            ->default($default);
    }

    protected function offsetField(JsonSchema $schema, string $itemLabel = 'items'): Type
    {
        return $schema->integer()
            ->description("Number of {$itemLabel} to skip before returning a batch (0-based, default 0). Pass offset + count when truncated is true to fetch the next batch.")
            ->min(0)
            ->default(0);
    }

    protected function resolvedLimit(Request $request): int
    {
        $default = $this->defaultLimit ?? 100;
        $raw = $request->get('limit');

        if ($raw === null || $raw === '') {
            return $default;
        }

        return max(1, min($this->maxLimit, (int) $raw));
    }

    protected function resolvedOffset(Request $request): int
    {
        $raw = $request->get('offset');

        if ($raw === null || $raw === '') {
            return 0;
        }

        return max(0, (int) $raw);
    }

    /**
     * Slice a list to the resolved [offset, limit) window, returning [sliced, total, truncated].
     * `truncated` is true when more matching items remain after this batch.
     *
     * @template T
     *
     * @param  list<T>  $items
     * @return array{0: list<T>, 1: int, 2: bool}
     */
    protected function sliceBounded(array $items, Request $request): array
    {
        $limit = $this->resolvedLimit($request);
        $offset = $this->resolvedOffset($request);
        $total = count($items);
        $sliced = array_slice($items, $offset, $limit);

        return [$sliced, $total, ($offset + count($sliced)) < $total];
    }

    /**
     * The input, validated against inputRules(). A field only sharedRules()
     * asks for is checked and left out: it is the base class's, not the
     * tool's.
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    final protected function validated(Request $request): array
    {
        $own = $this->inputRules($request);

        return Arr::except(
            $request->validate([...$this->sharedRules(), ...$own], $this->messages()),
            array_keys(array_diff_key($this->sharedRules(), $own)),
        );
    }

    /**
     * The input validated without some fields, for an answer that has to be
     * given before those fields are valid.
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    final protected function validatedWithout(Request $request, string ...$fields): array
    {
        return $request->validate(Arr::except($this->rulesFor($request), $fields), $this->messages());
    }

    /**
     * The rules the tool is held to, for the contract check, read without
     * running the tool.
     *
     * @return array<string, mixed>
     */
    final public function rulesFor(Request $request): array
    {
        return [...$this->sharedRules(), ...$this->inputRules($request)];
    }
}
