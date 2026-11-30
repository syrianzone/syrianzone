<?php

namespace App\Support\Auth;

use App\Models\User;
use App\Support\Agents\AgentContext;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Who is performing a write, and through which transport.
 *
 * Services take an Actor and check capabilities on it themselves, so a new
 * caller (a route, an MCP tool, a job) cannot reach a write without the same
 * authorization the existing callers apply at their edge. The capability rule
 * is the edge's rule, not a new one:
 *
 *   - a browser session or a first-party (mobile) Bearer token acts with the
 *     user's own capabilities, as ModuleCapabilityGuard checks them;
 *   - an MCP agent acts with the token's abilities AND the owner's current
 *     capabilities, as AgentContext::can() checks them.
 */
final class Actor
{
    public const CHANNEL_SESSION = 'session';

    public const CHANNEL_BEARER = 'bearer';

    public const CHANNEL_AGENT = 'agent';

    public const CHANNEL_SYSTEM = 'system';

    private function __construct(
        public readonly ?User $user,
        public readonly string $channel,
        public readonly ?int $tokenId,
        private readonly ?AgentContext $agent = null,
    ) {}

    public static function fromRequest(Request $request): self
    {
        $user = $request->user();
        $token = $user?->currentAccessToken();

        return $token instanceof PersonalAccessToken
            ? new self($user, self::CHANNEL_BEARER, (int) $token->getKey())
            : new self($user, self::CHANNEL_SESSION, null);
    }

    public static function fromAgent(AgentContext $context): self
    {
        return new self($context->user, self::CHANNEL_AGENT, $context->tokenId(), $context);
    }

    /**
     * A trusted internal caller that has already decided the write is allowed
     * under its own rule: a console import, or a visitor flow such as a
     * signed-in visitor's promise suggestion, which may create a pending
     * record without any staff capability. Passes every capability check, so
     * use it only where that rule is enforced, and name the user the write is
     * made for (if any) so authorship is still recorded.
     */
    public static function system(?User $onBehalfOf = null): self
    {
        return new self($onBehalfOf, self::CHANNEL_SYSTEM, null);
    }

    public function id(): ?int
    {
        return $this->user?->id;
    }

    public function can(string $capability): bool
    {
        // A trusted internal caller decided under its own rule (see system()).
        if ($this->channel === self::CHANNEL_SYSTEM) {
            return true;
        }

        // A banned or missing user can do nothing, whichever transport they
        // came in on: an agent token's abilities never outrank its owner's ban.
        if ($this->user === null || $this->user->is_banned) {
            return false;
        }

        if ($this->agent !== null) {
            return $this->agent->can($capability);
        }

        return $this->user->hasPermission($capability);
    }

    /**
     * Whether the actor may perform a superadmin-only write, under the rule
     * the edges apply: the `superadmin` route middleware for a session or a
     * Bearer token. An agent needs more than a superadmin owner: its token is
     * a ceiling, so it must also carry $agentCapability, the ability naming
     * what is being written. A banned superadmin can do nothing.
     */
    public function isSuperAdmin(string $agentCapability): bool
    {
        if ($this->channel === self::CHANNEL_SYSTEM) {
            return true;
        }

        if ($this->user === null || $this->user->is_banned || ! $this->user->isSuperAdmin()) {
            return false;
        }

        if ($this->channel !== self::CHANNEL_AGENT) {
            return true;
        }

        return $this->agent !== null && $this->agent->can($agentCapability);
    }

    /**
     * The same rule, for a capability limited by governorate (transit): the
     * capability must hold in that governorate, under the user's (and for an
     * agent, the token's) transit scope.
     */
    public function canInCity(string $capability, ?string $cityId): bool
    {
        if ($this->channel === self::CHANNEL_SYSTEM) {
            return true;
        }

        if ($this->user === null || $this->user->is_banned) {
            return false;
        }

        if ($this->agent !== null) {
            return $this->agent->canInCity($capability, $cityId);
        }

        return $this->user->hasPermissionInCity($capability, $cityId);
    }
}
