use laravel::db::AnyTransaction;

/// Phase B: stop granting access by role.
///
/// The `users.role` column has defaulted to 'admin' since it was introduced, and that default is why an omitted role
/// silently produced an all-powerful account: User::is_admin() short-circuits every permission check, so
/// `role = 'admin'` means "every capability" regardless of the permissions array.
///
/// Nothing in the current code relies on the default. All three account-creation paths set `role` explicitly, so
/// flipping it to 'user' changes no existing account. It just makes the next omission fail closed.
///
/// Stated as a column definition rather than a driver-specific ALTER, so it behaves identically on MySQL and on the
/// SQLite database the tests run against. SQLite cannot alter a column default in place; the schema builder rebuilds
/// the table, which is why a raw `UPDATE sqlite_master` is not an option here.
///
/// This restates the column, so it carries the current definition verbatim: a non-nullable string, with no attributes
/// beyond the default.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .alter("users", |table| {
      // TODO(port): unverified, change() on an existing column.
      table.string("role").default("user").change();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_09_26_233000_default_user_role_to_user.php (42 lines)
//   confidence: medium
//   todos:      1
//   notes:      down() dropped. change() is not in verified.md (blueprint.rs:1029, compile.rs:166-179, 335-346, docs/schema.md#changing-columns): it replaces the whole column with `modify` on MySQL, and SQLite rebuilds users, to which other tables hold foreign keys. Neither path has run. tests/probe/database.rs:474 reads the default 'user' from a factory user, and users.role exists from 2025_12_18_161111, so this file sets that default.
//   review:     1 fixed, 0 rejected
