//! Cache for the public /promises payload.
//!
//! The page ships every published promise, so an uncached render hydrates the
//! whole tracker and its relations on each visit. The payload only changes when
//! the tracker is edited or the Syrian calendar day rolls over (the countdowns
//! are whole days), so it is cached per day and dropped on any write.
//!
//! Invalidation is driven by model events on the promise tables (registered
//! in AppServiceProvider) and deferred to commit, because an edit writes the
//! promise first and its tags, governorates and sources afterwards in the same
//! transaction. The TTL is the backstop for the two things events cannot see:
//! rows written through the query builder, and speaker photos that come from
//! the candidates and official entities tables.
//!
//! PORT NOTE: the PHP class has no constructor and no state, so it is a module of free functions (DECISIONS.md,
//! Structure). The model events are `events.listen` closures in `app.rs` (services.md section 6). They already run
//! after the commit, so `db::after_commit` in `flush` then runs at once. The result is the same as in PHP.

use laravel::cache;
use laravel::db;
use laravel::prelude::*;
use laravel::time::ZonedDateTime;
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::support::php;

pub const TTL_SECONDS: i64 = 300;

const KEY: &str = "promises:index:v2:";

/// The current generation of the payload; every flush replaces it.
///
/// Forgetting the day's key is not enough on its own: a render that began
/// before an unpublish committed finishes after the flush and would store
/// its stale payload for a full TTL. Because the generation is part of the
/// key, that late write lands under a key nobody reads any more.
const GENERATION_KEY: &str = "promises:index:generation";

/// PORT NOTE: PHP `Closure(): array<string, mixed>`. The payload type is the caller's: it must read back from the
/// cache, so cache a `serde_json::Value` or a struct without `serialize_with` fields (foundation.md section 5).
pub async fn remember<T, F, Fut>(today: &ZonedDateTime, build: F) -> laravel::Result<T>
where
  T: Serialize + DeserializeOwned,
  F: FnOnce() -> Fut,
  Fut: Future<Output = laravel::Result<T>>,
{
  let generation = cache::get::<String>(GENERATION_KEY).await?.unwrap_or_default();

  cache::remember(&key(today, &generation), TTL_SECONDS.seconds(), build).await
}

pub async fn flush() -> laravel::Result<()> {
  db::after_commit(async move || {
    let stale = cache::get::<String>(GENERATION_KEY).await?.unwrap_or_default();
    // PORT NOTE: `Cache::forever` has no counterpart (verified.md 16). The generation key lives 365 days, and an
    // expired generation key only causes one rebuild (services.md 4.1).
    cache::put(GENERATION_KEY, laravel::str::random(12), 365.days()).await?;

    // The old generation's payloads would only expire; drop them now.
    // Either side of midnight in Syria: the key is dated in Syrian time.
    let today = laravel::now();
    for day in [today.minus(1.day()), today.clone(), today.plus(1.day())] {
      cache::forget(&key(&day, &stale)).await?;
    }

    Ok::<_, laravel::Error>(())
  })
  .await
}

fn key(day: &ZonedDateTime, generation: &str) -> String {
  let suffix = if generation.is_empty() {
    String::new()
  } else {
    format!(":{generation}")
  };

  format!("{KEY}{}{suffix}", php::date_format(day, "Y-m-d"))
}

// PORT STATUS
//   source:     app/Services/Promises/PromiseIndexCache.php (70 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free fns; remember<T, F, Fut>(&ZonedDateTime, F) -> laravel::Result<T> passes the build closure to cache::remember with the same FnOnce() -> Fut bound (cache.rs:508), so the caller passes Promise::today()? and an async closure; flush() -> laravel::Result<()> is what the app.rs events.listen closures and promise_sector_service call; Cache::forever is a 365-day put; key() formats the day in its own zone with php::date_format; not from verified.md: db::after_commit(async move || ..) (core db/callbacks.rs:417, Send + 'static closure; the framework's tests/database.rs:1882 and 1888 pass this exact form, and defer() at callbacks.rs:451 captures the caller's Context and runs the deferred callback inside it, so cache:: and laravel::now() work there), cache::put with an owned String and cache::forget (cache.rs:399, 481, as wildlife_data.rs), ZonedDateTime minus/plus/clone from the Dates trait (core time/dates.rs:204)
//   review:     0 fixed, 2 rejected
