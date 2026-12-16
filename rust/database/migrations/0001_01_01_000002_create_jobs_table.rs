// PORT NOTE: the framework's own queue tables, because its database queue driver reads them (DECISIONS.md, Database).
// The differences from the PHP tables:
// - jobs: attempts is an integer with the default 0, and reserved_at, available_at and created_at are timestamps.
// - job_batches: id has 36 characters, name is nullable, failed_job_ids is gone, options is a long text that is not
//   nullable, and created_at, cancelled_at and finished_at are timestamps.
// - failed_jobs: uuid is job_id with 36 characters, connection and queue are strings, exception is error, failed_at
//   has no default, and there is an index on connection, queue and failed_at.
// - job_batch_jobs is a new table.
laravel::queue::tables!();

// PORT STATUS
//   source:     database/migrations/0001_01_01_000002_create_jobs_table.php (51 lines)
//   confidence: high
//   todos:      0
//   notes:      down() dropped. The macro defines migrate and creates jobs, failed_jobs, job_batches and job_batch_jobs in the framework's shape (PORT NOTE).
//   review:     0 fixed, 0 rejected
