<?php

namespace App\Mcp\Tools\Concerns;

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
        return [];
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
