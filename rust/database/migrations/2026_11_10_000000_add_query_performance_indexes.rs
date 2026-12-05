use laravel::db::{AnyTransaction, Driver};

/// Indexes for the read paths that were scanning or filesorting, each named after the query it serves. Measured
/// against MySQL 8.4; see the notes per index.
///
/// Deliberately absent: daily_scores (poll_id, day). It makes "today's scores" an index lookup, but the optimizer then
/// prefers it for the leaderboard's whole-poll reads as well, where it is slower than the primary key (about twice as
/// slow when measured), and it would be maintained on every vote.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  // The places list: approved, newest first, or most saved first. Only (status, category) existed, so both orderings
  // sorted every approved place to return twenty.
  tx.schema()
    .alter("places", |table| {
      // TODO(port): unverified, .name(..) on an index definition (blueprint.rs:1231). This file has 10 of them.
      table.index(["status", "created_at"]).name("places_status_created_index");
      table
        .index(["status", "saves_count", "created_at"])
        .name("places_status_saves_created_index");
    })
    .await?;

  // Cover photo of a place (lowest sort) and the ordered gallery.
  tx.schema()
    .alter("place_photos", |table| {
      table.index(["place_id", "sort"]).name("place_photos_place_sort_index");
    })
    .await?;

  // "My saved places", newest save first.
  tx.schema()
    .alter("place_saves", |table| {
      table.index(["user_id", "created_at"]).name("place_saves_user_created_index");
    })
    .await?;

  // The route history list (newest first) and one route's history. route_id has no foreign key, so it had no index at
  // all.
  tx.schema()
    .alter("transit_route_logs", |table| {
      table.index("created_at").name("transit_route_logs_created_index");
      table.index(["route_id", "created_at"]).name("transit_route_logs_route_created_index");
    })
    .await?;

  // The moderation queue (newest first) and a contributor's own drafts.
  tx.schema()
    .alter("route_drafts", |table| {
      table.index("created_at").name("route_drafts_created_index");
      table.index(["user_id", "created_at"]).name("route_drafts_user_created_index");
    })
    .await?;

  // The compass statistics count the anonymous, consented runs on every rebuild to check their running tally. This
  // answers it from the index alone instead of reading every anonymous row.
  tx.schema()
    .alter("compass_results", |table| {
      table.index(["user_id", "stats_consent"]).name("compass_results_user_consent_index");
    })
    .await?;

  // guesswho:prune deletes rooms by age every day.
  tx.schema()
    .alter("guess_who_games", |table| {
      table.index("updated_at").name("guess_who_games_updated_index");
    })
    .await?;

  give_stops_a_spatial_reference(tx).await
}

/// MySQL ignores a spatial index on a column that has no SRID attribute, so the index added in 2026_05_26 was never
/// used. Stops are always written with ST_GeomFromGeoJSON (SRID 4326); declaring that on the column is what lets
/// "stops near me" use the index.
///
/// MySQL only: MariaDB spells this differently and SQLite has no spatial types. Skipped, loudly, if any stored point
/// is not SRID 4326, because the ALTER would fail and take the deploy with it.
async fn give_stops_a_spatial_reference(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  if tx.driver() != Driver::MySql {
    return Ok(());
  }

  // TODO(port): unverified, select_one() on a raw query inside a migration.
  let off_srid = tx
    .query("SELECT 1 FROM stops WHERE ST_SRID(geometry) <> 4326 LIMIT 1")
    .select_one()
    .await?;
  if off_srid.is_some() {
    tracing::warn!("stops.geometry holds points that are not SRID 4326; spatial index left unusable.");

    return Ok(());
  }

  // TODO(port): unverified, has_index with an index name. 2026_05_26_000000 makes the index with the default name
  // stops_geometry_spatialindex, and a name matches ignoring ASCII case (inspect.rs:61-63). If this read false, the ADD
  // SPATIAL INDEX below would fail on a duplicate name. Only the MySQL job of CI runs this branch.
  let has_index = tx.schema().has_index("stops", "stops_geometry_spatialindex").await?;

  if has_index {
    tx.query("ALTER TABLE stops DROP INDEX stops_geometry_spatialindex").statement().await?;
  }
  tx.query("ALTER TABLE stops MODIFY geometry POINT NOT NULL SRID 4326").statement().await?;
  tx.query("ALTER TABLE stops ADD SPATIAL INDEX stops_geometry_spatialindex (geometry)")
    .statement()
    .await?;

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_10_000000_add_query_performance_indexes.php (139 lines)
//   confidence: high
//   todos:      3
//   notes:      down() dropped. getIndexes()->contains('name') is has_index; DB::table()->whereRaw()->exists() is tx.query(SELECT 1 .. LIMIT 1).select_one() (neutral/query.rs:256, Option<AnyRow>); logger()->warning is tracing::warn!. PHP 'mysql' only, so Driver::MySql only. statement() in a MySQL branch is verified.md 19.2. A single PHP column stays a &str in index(), as migrations.md section 5 says.
//   review:     4 fixed, 0 rejected
