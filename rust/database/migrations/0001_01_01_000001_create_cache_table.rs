// PORT NOTE: the framework's own cache tables, because its database cache store reads them (DECISIONS.md, Database).
// One difference from the PHP tables: expiration is a timestamp with an index, PHP has an integer without an index.
laravel::cache::tables!();

// PORT STATUS
//   source:     database/migrations/0001_01_01_000001_create_cache_table.php (29 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. The macro defines migrate and creates cache and cache_locks in the framework's shape (PORT NOTE), not the PHP columns.
//   review:     0 fixed, 0 rejected
