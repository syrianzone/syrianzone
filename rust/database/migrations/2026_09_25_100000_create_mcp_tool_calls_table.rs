use laravel::db::AnyTransaction;

/// Append-only trail of every agent tool call.
///
/// An agent acts with a credential a human cannot see the internals of, so "who changed this place, and with what
/// authority" has to be answerable after the fact. user_id and token_id are nullable and unconstrained on purpose: the
/// row must survive the user or the token being deleted, which is exactly when someone reaches for the audit log.
/// token_name is denormalised for the same reason.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("mcp_tool_calls", |table| {
      table.id();

      table.foreign_id("user_id").nullable().index();
      table.foreign_id("token_id").nullable().index();
      table.string("token_name").nullable();

      table.string("tool").index();
      table.json("arguments").nullable();

      table.string("outcome").index();
      table.text("error").nullable();
      table.integer("duration_ms").unsigned().nullable();

      table.string("ip").length(45).nullable();
      table.string("user_agent").nullable();

      table.timestamp("created_at").nullable().index();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_25_100000_create_mcp_tool_calls_table.php (46 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. foreignId without constrained() stays a plain unsigned big integer with an index. unsignedInteger is integer().unsigned().
//   review:     0 fixed, 0 rejected
