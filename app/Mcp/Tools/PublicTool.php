<?php

namespace App\Mcp\Tools;

use App\Mcp\Tools\Concerns\ValidatesToolInput;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Tool;

/**
 * Base class for the anonymous, read-only tools on the public MCP server.
 *
 * Unlike AuditedTool there is no capability gate and no audit row: these
 * answer public data that the website serves to anyone, and logging every
 * anonymous read would only add a write per call. Rejected input comes back
 * as the plain validation messages.
 */
abstract class PublicTool extends Tool
{
    use ValidatesToolInput;

    final public function handle(Request $request): Response|ResponseFactory
    {
        try {
            return $this->run($request);
        } catch (ValidationException $e) {
            return Response::error(implode(' ', collect($e->errors())->flatten()->all()));
        }
    }

    abstract protected function run(Request $request): Response|ResponseFactory;
}
