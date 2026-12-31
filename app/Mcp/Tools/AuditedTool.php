<?php

namespace App\Mcp\Tools;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\DomainActionException;
use App\Mcp\Tools\Concerns\ValidatesToolInput;
use App\Support\Agents\AgentAudit;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request as HttpRequest;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Tool;
use Throwable;

/**
 * Base class for every agent tool.
 *
 * It centralises the three things each tool would otherwise repeat and get
 * subtly wrong:
 *
 *  1. Audit. Each call lands in mcp_tool_calls with its outcome, arguments
 *     (redacted) and duration. See AgentAudit.
 *  2. Error translation. An authorization failure becomes a plain denial the
 *     agent can act on, not a stack trace. Validation failures keep Laravel's
 *     messages, which the MCP docs are explicit about: the agent acts on the
 *     message, so it has to name the fix.
 *  3. The permission declaration. Subclasses list the capabilities they need in
 *     $permissions, which drives shouldRegister() so an unprivileged token is
 *     never offered the tool at all, and guards the call as a second line of
 *     defence if the listing is ever bypassed.
 *
 * A call to a tool the token is not offered never reaches handle(): the server
 * refuses it first, and AdminServer records that refusal.
 */
abstract class AuditedTool extends Tool
{
    use ValidatesToolInput;

    /**
     * Capability ids this tool requires. Empty means the tool is public-safe
     * and always registered.
     *
     * All of these are required. For a read tool that should be satisfied by
     * any one capability in its module, use $anyPermissions instead.
     *
     * @var array<int, string>
     */
    protected array $permissions = [];

    /**
     * Alternative to $permissions: the tool is registered and permitted when
     * the agent holds ANY ONE of these.
     *
     * This exists because neither SyOfficial nor Gov Apps has a read-only
     * capability — both catalogues are create/edit/toggle/delete/reorder. A
     * listing that demanded one of those write grants in order to be *read*
     * would be wrong, and inventing a sixth capability would silently change
     * what every existing role and token resolves to. Any-of is the honest
     * reading of the current catalogue: "you may work in this module, so you
     * may look at it".
     *
     * Ignored when $permissions is non-empty.
     *
     * @var array<int, string>
     */
    protected array $anyPermissions = [];

    /**
     * For data only a superadmin may touch (the civic datasets): on top of
     * the capabilities above, the token's owner must be a superadmin. The
     * capability keeps the token a ceiling, since a superadmin's token would
     * otherwise carry the role's whole reach whatever abilities it was minted
     * with; the role keeps a capability granted to anyone else worthless.
     */
    protected bool $superadminOnly = false;

    /**
     * Set on a tool that deletes for good. The one convention for those: the
     * input carries `confirm` (confirmField() in the schema), and anything
     * but confirm=true is answered with deletionWarning() and deletes nothing,
     * so one misread id is not enough to lose data.
     */
    protected bool $confirmsDeletion = false;

    /**
     * Optional secondary gate for governorate-scoped tools. Return the city id
     * the arguments resolve to, or null when the tool is not city-scoped.
     */
    protected function cityIdFor(Request $request): ?string
    {
        return null;
    }

    final public function handle(Request $request): Response|ResponseFactory
    {
        $context = app(AgentContext::class);
        $http = app(HttpRequest::class);
        $started = hrtime(true);

        try {
            $this->authorize($context, $request);

            $response = $this->unconfirmedDeletion($request) ?? $this->run($request, $context);

            // A tool that refuses in-domain (e.g. approving an already-approved
            // place) returns Response::error() rather than throwing, so the
            // audit row has to take the reason from the response. Without this
            // the trail records outcome=error with a null message: you learn
            // something failed but not what, which is the one case the log
            // exists for.
            [$outcome, $reason] = $this->classify($response);

            $this->audit($context, $http, $request, $started, $outcome, $reason);

            return $response;
        } catch (AuthorizationException $e) {
            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_DENIED, $e->getMessage());

            return Response::error($e->getMessage());
        } catch (ValidationException $e) {
            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_INVALID, $e->getMessage());

            return Response::error($this->describeValidation($e));
        } catch (ActionNotAllowed $e) {
            // A service refused the write for a missing capability: a denial,
            // not a failure, so the trail tells the two apart.
            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_DENIED, $e->getMessage());

            return Response::error($e->getMessage());
        } catch (DomainActionException $e) {
            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_ERROR, $e->getMessage());

            return Response::error($e->getMessage());
        } catch (ModelNotFoundException $e) {
            // A wrong id is the caller's mistake, not a fault: answer it as
            // one, and keep it out of the error tracker.
            $message = $this->describeMissing($e);

            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_ERROR, $message);

            return Response::error($message);
        } catch (Throwable $e) {
            report($e);

            $this->audit($context, $http, $request, $started, AgentAudit::OUTCOME_ERROR, $e->getMessage());

            return Response::error(
                'The action could not be completed due to an internal error.'
            );
        }
    }

    /**
     * The tool's actual work. Throwing is fine — the base class translates.
     */
    abstract protected function run(Request $request, AgentContext $context): Response|ResponseFactory;

    /**
     * Hide the tool from tools/list when this agent could not call it anyway.
     *
     * The MCP client caches discovery, so an unprivileged agent never learns
     * the tool exists; that saves context and stops it spending turns
     * discovering a 403. RequiresApiToken guarantees a real token, so a null
     * context here means local/stdio use, where nothing is filtered.
     *
     * Final, like authorize(): a tool states what it needs in $permissions,
     * $anyPermissions and $superadminOnly, so no subclass can swap the gate
     * for a weaker one of its own.
     */
    final public function shouldRegister(?AgentContext $context = null): bool
    {
        if ($this->permissions === [] && $this->anyPermissions === [] && ! $this->superadminOnly) {
            return true;
        }

        $context ??= $this->resolveContext();

        if ($context === null) {
            return true;
        }

        if ($this->superadminOnly && ! $this->ownerIsSuperAdmin($context)) {
            return false;
        }

        if ($this->permissions !== []) {
            return $context->canAll($this->permissions);
        }

        if ($this->anyPermissions !== []) {
            return $context->canAny($this->anyPermissions);
        }

        return true;
    }

    final protected function authorize(AgentContext $context, Request $request): void
    {
        if ($this->superadminOnly && ! $this->ownerIsSuperAdmin($context)) {
            throw new AuthorizationException(
                'Permission denied: this tool requires an authenticated superadmin API token.'
            );
        }

        if ($this->permissions !== []) {
            $context->authorize(...$this->permissions);
        } elseif ($this->anyPermissions !== []) {
            if (! $context->canAny($this->anyPermissions)) {
                $context->authorizeAny($this->anyPermissions);
            }
        }

        $cityId = $this->cityIdFor($request);

        if ($cityId !== null || $this->isCityScoped()) {
            $this->authorizeCity($context, $cityId);
        }
    }

    /**
     * The `confirm` field of a tool that sets $confirmsDeletion.
     */
    protected function confirmField(JsonSchema $schema): Type
    {
        return $schema->boolean()
            ->description('Must be true: this delete is permanent and cannot be undone. Any other value is answered with what would be deleted, and deletes nothing.')
            ->required();
    }

    /**
     * What an unconfirmed call is told. Override to say what else goes with
     * the record, such as how many children a category takes with it.
     *
     * @param  array<string, mixed>  $input  The validated input, without `confirm`.
     */
    protected function deletionWarning(array $input): string
    {
        return 'Refusing to delete: nothing was deleted. This delete is permanent and cannot be undone. '
            .'Verify the id with the matching list or get tool, then call again with confirm=true.';
    }

    protected function sharedRules(): array
    {
        return [
            ...$this->limitRules(),
            ...($this->confirmsDeletion ? ['confirm' => ['required', 'boolean']] : []),
        ];
    }

    private function unconfirmedDeletion(Request $request): ?Response
    {
        if (! $this->confirmsDeletion || in_array($request->get('confirm'), [true, 1, '1'], true)) {
            return null;
        }

        return Response::error($this->deletionWarning($this->validatedWithout($request, 'confirm')));
    }

    private function ownerIsSuperAdmin(AgentContext $context): bool
    {
        return $context->user !== null
            && $context->token !== null
            && $context->user->isSuperAdmin()
            && ! $context->user->is_banned;
    }

    private function resolveContext(): ?AgentContext
    {
        return app()->bound(AgentContext::class) ? app(AgentContext::class) : null;
    }

    /**
     * Whether this tool operates on governorate-scoped data. Overridden by
     * transit tools; false elsewhere so a null city id is not a false alarm.
     */
    protected function isCityScoped(): bool
    {
        return false;
    }

    protected function authorizeCity(AgentContext $context, ?string $cityId): void
    {
        // No-op by default: only transit.* carries governorate scoping today.
        // User::hasPermissionInCity() ignores the scope for other modules, so
        // there is nothing extra to assert.
    }

    /**
     * Classify a finished response for the audit row.
     *
     * Response::structured() hands back a factory rather than a Response, so
     * both shapes have to be inspected; a factory counts as an error if any of
     * the responses it wraps is one.
     *
     * @return array{0: string, 1: string|null} [outcome, reason]
     */
    protected function classify(Response|ResponseFactory $response): array
    {
        $responses = $response instanceof Response
            ? [$response]
            : $response->responses()->all();

        $errored = collect($responses)->contains(fn (Response $item) => $item->isError());

        if (! $errored) {
            return [AgentAudit::OUTCOME_OK, null];
        }

        $reason = collect($responses)
            ->filter(fn (Response $item) => $item->isError())
            ->map(fn (Response $item) => (string) $item->content())
            ->implode(' ');

        return [AgentAudit::OUTCOME_ERROR, $reason === '' ? null : $reason];
    }

    private function audit(
        AgentContext $context,
        HttpRequest $http,
        Request $request,
        int $started,
        string $outcome,
        ?string $error = null,
    ): void {
        app(AgentAudit::class)->record(
            context: $context,
            http: $http,
            tool: $this->name(),
            outcome: $outcome,
            error: $error,
            durationMs: (int) round((hrtime(true) - $started) / 1_000_000),
            arguments: $this->auditArguments($request),
        );
    }

    /**
     * Override to narrow what reaches the audit table. Defaults to the raw tool
     * arguments, which AgentAudit redacts by key.
     *
     * @return array<string, mixed>
     */
    protected function auditArguments(Request $request): array
    {
        return $request->all();
    }

    private function describeMissing(ModelNotFoundException $e): string
    {
        $model = $e->getModel();
        $ids = implode(', ', array_map(strval(...), $e->getIds()));

        return sprintf(
            'Not found: no %s exists with %s. Re-read the matching list tool for valid ids.',
            $model === null ? 'record' : Str::of(class_basename($model))->snake(' ')->toString(),
            $ids === '' ? 'that id' : 'id '.$ids,
        );
    }

    private function describeValidation(ValidationException $e): string
    {
        $messages = collect($e->errors())->flatten()->all();

        return $messages === []
            ? 'The arguments were rejected as invalid.'
            : 'The arguments were rejected as invalid: '.implode(' ', $messages);
    }
}
