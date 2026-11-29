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

    public function id(): ?int
    {
        return $this->user?->id;
    }

    public function can(string $capability): bool
    {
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
}
