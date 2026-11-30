<?php

namespace App\Mcp\Tools\Concerns;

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
     * The input, validated against inputRules().
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    final protected function validated(Request $request): array
    {
        return $request->validate($this->inputRules($request), $this->messages());
    }

    /**
     * inputRules() for the contract check, read without running the tool.
     *
     * @return array<string, mixed>
     */
    final public function rulesFor(Request $request): array
    {
        return $this->inputRules($request);
    }
}
