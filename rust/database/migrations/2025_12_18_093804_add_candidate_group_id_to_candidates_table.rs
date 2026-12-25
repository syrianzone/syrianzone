use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("candidates", |table| {
      // TODO(port): unverified, an alter that adds a foreign key. SQLite rebuilds candidates for it (compile.rs:163).
      table
        .foreign_uuid("candidate_group_id")
        .nullable()
        .references("candidate_groups")
        .null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2025_12_18_093804_add_candidate_group_id_to_candidates_table.php (23 lines)
//   confidence: high
//   todos:      1
//   notes:      down() dropped. constrained() is references("candidate_groups"). foreign_uuid is not in verified.md (blueprint.rs:376). The alter with a foreign key is not in verified.md: by the source, SQLite rebuilds candidates and MySQL adds the constraint in place (TODO).
//   review:     1 fixed, 0 rejected
