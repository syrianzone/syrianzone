//! The authenticated agent for the current MCP request.
//!
//! Tools type-hint this and never touch the token or the user directly, so there
//! is exactly one place where "may this agent do X" is answered. Every method
//! delegates to AgentAuthorizer's ceiling rule.
//!
//! PORT NOTE: a per-request value in the request extensions, not a container entry (DECISIONS, Structure and names).
//! The authorizer is a module of free functions, so the struct has no third field (mcp.md section 8).

// TODO(port): calls crate::mcp::tool::AuthorizationException, not ported yet (mcp.md Appendix A.1: a tuple struct of one
// String that derives Status with 403). It waits on the MCP core spec unit (src/mcp/tool.rs), which is not in the pilot set.
use crate::mcp::tool::AuthorizationException;
use crate::models::personal_access_token::PersonalAccessToken;
use crate::models::user::User;
use crate::support::agents::agent_authorizer;
use crate::support::permissions::permission_catalogue;

#[derive(Clone)]
pub struct AgentContext {
  pub user: Option<User>,
  pub token: Option<PersonalAccessToken>,
}

impl AgentContext {
  pub fn r#for(user: User, token: PersonalAccessToken) -> Self {
    Self {
      user: Some(user),
      token: Some(token),
    }
  }

  /// A context with no identity, for local/stdio servers and tests. Every
  /// permission check denies, so a tool that forgets to guard itself still
  /// fails closed rather than acting as a god.
  pub fn anonymous() -> Self {
    Self { user: None, token: None }
  }

  pub fn id(&self) -> Option<i64> {
    self.user.as_ref().map(|user| user.id)
  }

  pub fn token_id(&self) -> Option<i64> {
    self.token.as_ref().map(|token| token.id)
  }

  pub fn token_name(&self) -> Option<&str> {
    self.token.as_ref().map(|token| token.name.as_str())
  }

  pub fn can(&self, permission: &str) -> bool {
    agent_authorizer::can(self.user.as_ref(), permission, self.token.as_ref())
  }

  pub fn can_any(&self, permissions: &[&str]) -> bool {
    for permission in permissions {
      if self.can(permission) {
        return true;
      }
    }

    false
  }

  pub fn can_all(&self, permissions: &[&str]) -> bool {
    if permissions.is_empty() {
      return true;
    }

    for permission in permissions {
      if !self.can(permission) {
        return false;
      }
    }

    true
  }

  pub fn can_in_city(&self, permission: &str, city_id: Option<&str>) -> bool {
    agent_authorizer::allows_in_city(self.user.as_ref(), Some(permission), city_id, self.token.as_ref())
  }

  /// Governorates this agent's user may act on, or null when unrestricted.
  ///
  /// A thin delegation on purpose: the scope lives on the user row, and the
  /// token ceiling has already been applied by the permission check that got a
  /// tool this far. Tools use this to *narrow* a listing, never to widen it,
  /// pass the result straight to a whereIn, and treat null as "no restriction"
  /// rather than "no cities".
  ///
  /// With no authenticated user this returns [] rather than null, so an
  /// anonymous context sees no governorates instead of all of them.
  pub fn allowed_transit_cities(&self) -> Option<Vec<String>> {
    let Some(user) = &self.user else {
      return Some(Vec::new());
    };

    user.allowed_transit_cities()
  }

  pub fn abilities(&self) -> Vec<String> {
    agent_authorizer::effective_abilities(self.user.as_ref(), self.token.as_ref())
  }

  /// Guard for a write tool. Throws with an actionable message naming the
  /// capabilities involved, so the agent can tell the operator exactly what to
  /// ask for rather than retrying blind.
  ///
  /// PORT NOTE: PHP took variadic strings. A caller passes a slice.
  pub fn authorize(&self, permissions: &[&str]) -> laravel::Result<()> {
    let missing: Vec<&str> = permissions.iter().copied().filter(|permission| !self.can(permission)).collect();

    if !missing.is_empty() {
      return Err(AuthorizationException(self.describe_denial(&missing)).into());
    }

    Ok(())
  }

  /// Guard for a tool satisfied by any one of several capabilities, e.g. a
  /// read-only listing in a module whose catalogue has no read entry.
  ///
  /// The denial names every capability that would have worked, so the agent
  /// can tell its operator exactly what to grant.
  pub fn authorize_any(&self, permissions: &[&str]) -> laravel::Result<()> {
    if self.can_any(permissions) {
      return Ok(());
    }

    Err(
      AuthorizationException(format!(
        "Permission denied: this agent needs at least one of the {} capabilities to use this tool.{}",
        permissions
          .iter()
          .map(|permission| permission_catalogue::label(permission))
          .collect::<Vec<String>>()
          .join(", "),
        match self.token_name() {
          Some(name) => format!(" Token \"{name}\" also needs this grant."),
          None => String::new(),
        }
      ))
      .into(),
    )
  }

  fn describe_denial(&self, missing: &[&str]) -> String {
    let labels: Vec<String> = missing.iter().map(|permission| permission_catalogue::label(permission)).collect();

    let capability = if labels.len() == 1 { "capability" } else { "capabilities" };

    let token_note = match self.token_name() {
      Some(name) => format!(" Token \"{name}\" also needs this grant."),
      None => String::new(),
    };

    format!(
      "Permission denied: this agent lacks the {} {}.{}",
      capability,
      labels.join(", "),
      token_note
    )
  }
}

// PORT STATUS
//   source:     app/Support/Agents/AgentContext.php (201 lines)
//   confidence: medium
//   todos:      1
//   notes:      does not compile until the coordinator adds the MCP core spec unit to the pilot: src/mcp/tool.rs (or at least its AuthorizationException, mcp.md Appendix A.1) with src/mcp/json_schema.rs that it imports; support/auth/actor.rs depends on this file; struct of mcp.md section 8, all methods sync, lists are &[&str]; token_name() gives Option<&str>; Clone relies on #[model] deriving Clone for User and PersonalAccessToken
//   review:     2 fixed, 0 rejected
