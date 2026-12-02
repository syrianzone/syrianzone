use laravel::db::AnyTransaction;

/// Append-only trail of every successful write to the admin JSON API.
///
/// The agent trail (mcp_tool_calls) already answers "who changed this, and with what credential" for MCP; this answers
/// it for the browser admin pages and first-party Bearer clients. Like that table, user_id and token_id are nullable
/// and unconstrained so a row outlives the user or token it names.
///
/// Additive only, so the previous release keeps running during a blue/green switch (ADR-0003).
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("admin_audit_events", |table| {
      table.id();

      table.foreign_id("user_id").nullable().index();
      table.string("channel").length(16);
      table.foreign_id("token_id").nullable().index();

      table.string("action").index();
      table.string("method").length(8);
      table.string("path");
      table.json("route_parameters").nullable();
      table.json("input").nullable();
      table.small_integer("status").unsigned();

      table.string("ip").length(45).nullable();
      table.string("user_agent").nullable();

      table.timestamp("created_at").nullable().index();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_29_000000_create_admin_audit_events_table.php (48 lines)
//   confidence: high
//   todos:      0
//   notes:      pure schema; down() dropped.
//   review:     0 fixed, 0 rejected
