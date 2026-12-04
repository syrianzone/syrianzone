use laravel::prelude::*;

use crate::models::user::User;
use crate::support::agents::agent_context::AgentContext;
use crate::support::auth::sanctum;

/// Who is performing a write, and through which transport.
///
/// Services take an Actor and check capabilities on it themselves, so a new
/// caller (a route, an MCP tool, a job) cannot reach a write without the same
/// authorization the existing callers apply at their edge. The capability rule
/// is the edge's rule, not a new one:
///
///   - a browser session or a first-party (mobile) Bearer token acts with the
///     user's own capabilities, as ModuleCapabilityGuard checks them;
///   - an MCP agent acts with the token's abilities AND the owner's current
///     capabilities, as AgentContext::can() checks them.
#[derive(Clone)]
pub struct Actor {
  pub user: Option<User>,
  pub channel: &'static str,
  pub token_id: Option<i64>,
  agent: Option<AgentContext>,
}

impl Actor {
  pub const CHANNEL_SESSION: &'static str = "session";

  pub const CHANNEL_BEARER: &'static str = "bearer";

  pub const CHANNEL_AGENT: &'static str = "agent";

  pub const CHANNEL_SYSTEM: &'static str = "system";

  /// PORT NOTE: PHP defaults `$agent` to null. Rust has no default argument, so each caller passes `None`.
  fn new(user: Option<User>, channel: &'static str, token_id: Option<i64>, agent: Option<AgentContext>) -> Self {
    Self {
      user,
      channel,
      token_id,
      agent,
    }
  }

  /// PORT NOTE: async and fallible (DECISIONS.md, Auth). `$request->user()` is `sanctum::optional_user`, so a stateless
  /// guest on `/api` is `None` and not the 500 of `Auth<User>`. `currentAccessToken() instanceof PersonalAccessToken`
  /// is `sanctum::current_access_token()`, which is `None` for a session user and for `acting_as`.
  pub async fn from_request(request: &Request) -> laravel::Result<Self> {
    let user = sanctum::optional_user(request).await?;
    let token = if user.is_some() { sanctum::current_access_token().await? } else { None };

    Ok(match token {
      Some(token) => Self::new(user, Self::CHANNEL_BEARER, Some(token.id), None),
      None => Self::new(user, Self::CHANNEL_SESSION, None, None),
    })
  }

  pub fn from_agent(context: &AgentContext) -> Self {
    Self::new(context.user.clone(), Self::CHANNEL_AGENT, context.token_id(), Some(context.clone()))
  }

  /// A trusted internal caller that has already decided the write is allowed
  /// under its own rule: a console import, or a visitor flow such as a
  /// signed-in visitor's promise suggestion, which may create a pending
  /// record without any staff capability. Passes every capability check, so
  /// use it only where that rule is enforced, and name the user the write is
  /// made for (if any) so authorship is still recorded.
  ///
  /// PORT NOTE: PHP defaults `$onBehalfOf` to null. A caller without a user passes `None`.
  pub fn system(on_behalf_of: Option<User>) -> Self {
    Self::new(on_behalf_of, Self::CHANNEL_SYSTEM, None, None)
  }

  pub fn id(&self) -> Option<i64> {
    self.user.as_ref().map(|user| user.id)
  }

  pub fn can(&self, capability: &str) -> bool {
    // A trusted internal caller decided under its own rule (see system()).
    if self.channel == Self::CHANNEL_SYSTEM {
      return true;
    }

    // A banned or missing user can do nothing, whichever transport they
    // came in on: an agent token's abilities never outrank its owner's ban.
    let Some(user) = self.user.as_ref().filter(|user| !user.is_banned) else {
      return false;
    };

    if let Some(agent) = &self.agent {
      return agent.can(capability);
    }

    user.has_permission(capability)
  }

  /// Whether the actor may perform a superadmin-only write, under the rule
  /// the edges apply: the `superadmin` route middleware for a session or a
  /// Bearer token. An agent needs more than a superadmin owner: its token is
  /// a ceiling, so it must also carry agent_capability, the ability naming
  /// what is being written. A banned superadmin can do nothing.
  pub fn is_super_admin(&self, agent_capability: &str) -> bool {
    if self.channel == Self::CHANNEL_SYSTEM {
      return true;
    }

    if self.user.as_ref().is_none_or(|user| user.is_banned || !user.is_super_admin()) {
      return false;
    }

    if self.channel != Self::CHANNEL_AGENT {
      return true;
    }

    self.agent.as_ref().is_some_and(|agent| agent.can(agent_capability))
  }

  /// The same rule, for a capability limited by governorate (transit): the
  /// capability must hold in that governorate, under the user's (and for an
  /// agent, the token's) transit scope.
  pub fn can_in_city(&self, capability: &str, city_id: Option<&str>) -> bool {
    if self.channel == Self::CHANNEL_SYSTEM {
      return true;
    }

    let Some(user) = self.user.as_ref().filter(|user| !user.is_banned) else {
      return false;
    };

    if let Some(agent) = &self.agent {
      return agent.can_in_city(capability, city_id);
    }

    user.has_permission_in_city(capability, city_id)
  }
}

// PORT STATUS
//   source:     app/Support/Auth/Actor.php (138 lines)
//   confidence: high
//   todos:      0
//   notes:      names of auth.md section 3 and mcp.md section 8: three pub fields, a private agent: Option<AgentContext>, channel constants as associated &'static str; from_request is async over sanctum::optional_user and sanctum::current_access_token (asked only when a user exists, as PHP ?->), the same pair that the handler `optional` of tests/foundation/auth.rs calls and asserts for a guest, a bearer token and acting_as (green in CI on SQLite and MySQL); from_agent clones the user and the context; derives Clone (User and AgentContext are Clone); compiles once support/agents/agent_context.rs does, which waits on src/mcp/tool.rs AuthorizationException (the TODO(port) of that file, and a needs entry of this unit)
//   review:     1 fixed, 2 rejected
