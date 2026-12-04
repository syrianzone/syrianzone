//! Merges an approved duplicate Mishwar place (`source`) into another approved
//! place (`target`), transport-free so both the MCP surface and a future admin
//! dashboard action can share one implementation.
//!
//! What a merge does:
//!  - Appends the source's photos to the target in `sort` order up to
//!    PlaceModerationService::MAX_PHOTOS_PER_PLACE; photos past the cap stay on
//!    the source and are listed in the result.
//!  - Moves `place_saves` without duplicating a user's save, then recomputes
//!    `saves_count` on both places from the table.
//!  - Moves open `place_reports` from the source to the target when the reporter
//!    has not already reported the target; conflicting open reports on the source
//!    are marked `resolved` (avoiding the unique(place_id, user_id) constraint
//!    and keeping open reports off the retired duplicate).
//!  - Optionally copies the source's description (`keep_description`:
//!    "target" | "source" | "longer").
//!  - Marks the source `status = 'rejected'` with `merged_into_id = target.id`
//!    so it disappears from the map, lists, hubs and sitemaps while 301ing all
//!    old URLs (`/mishwar/{id}-*`, `/mishwar/{id}`, `/mishwar?place={id}`) to
//!    the canonical target, including chains (A -> B -> C).
//!  - Busts the map / governorate caches and queues IndexNow for the source path,
//!    the target path, `/mishwar`, and every affected governorate/category hub.
//!
//! PORT NOTE: a `#[singleton]` struct because the PHP class has constructor parameters (DECISIONS.md, Structure).
//! `PlaceGovernorates` is a struct, so it is an `#[inject]` field (core.md section 10). `IndexNow` and `PlacePolicy`
//! are modules of free functions here, so they are no fields. The constants are associated constants, as
//! place_rules.rs reads `PlaceMergeService::KEEP_DESCRIPTION_OPTIONS`.

use std::collections::HashSet;
use std::sync::Arc;

use laravel::container::singleton;
use laravel::db;
use laravel::model::update;
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::exceptions::places::place_action_exception;
use crate::models::place::Place;
use crate::models::place_photo::PlacePhoto;
use crate::models::place_report::PlaceReport;
use crate::models::place_save::PlaceSave;
use crate::services::index_now::index_now;
use crate::services::places::place_governorates::PlaceGovernorates;
use crate::services::places::place_moderation_service::PlaceModerationService;
use crate::services::places::place_policy;
use crate::support::auth::actor::Actor;
use crate::support::php;

// TODO(port): a `#[singleton]` struct with an `#[inject]` field of `Arc<T>` is core.md section 10 and the form of
// services/transit/transit_cities.rs and place_audit_service.rs, not verified.md. If CI rejects the field, drop it and
// take the service with `laravel::resolve::<PlaceGovernorates>().await?` in `index_now_paths`.
#[singleton]
pub struct PlaceMergeService {
  #[inject]
  governorates: Arc<PlaceGovernorates>,
}

/// The exact mutations a merge will perform.
///
/// PORT NOTE: PHP returns an `array<string, mixed>` that only `merge` and `format_result` read. It is a struct here,
/// with the PHP keys as fields in the PHP order.
#[derive(Debug)]
struct Plan {
  photo_limit: i64,
  target_photos_before: i64,
  // PHP builds this key and nothing reads it; kept so the plan has every key of the source.
  #[allow(dead_code)]
  source_photos_before: i64,
  photos_to_move: Vec<i64>,
  photos_left_on_source: Vec<i64>,
  target_photos_after: i64,
  next_sort: i64,
  save_user_ids_to_move: Vec<i64>,
  save_user_ids_duplicate: Vec<i64>,
  target_saves_before: i64,
  target_saves_after: i64,
  report_ids_to_move: Vec<i64>,
  report_ids_to_resolve: Vec<i64>,
  keep_description: String,
  description_changed: bool,
  description_source_kept: &'static str,
  resulting_description: String,
}

impl PlaceMergeService {
  pub const KEEP_TARGET: &'static str = "target";

  pub const KEEP_SOURCE: &'static str = "source";

  pub const KEEP_LONGER: &'static str = "longer";

  pub const KEEP_DESCRIPTION_OPTIONS: &'static [&'static str] = &[Self::KEEP_TARGET, Self::KEEP_SOURCE, Self::KEEP_LONGER];

  /// PORT NOTE: PHP defaults `keep_description` to `KEEP_TARGET` and `dry_run` to true. A caller that leaves them out
  /// passes `Self::KEEP_TARGET` and `true`. The result is the PHP array as a `serde_json::Value`, keys in the PHP order.
  ///
  /// Errors: `ActionNotAllowed` 403 `missing`, `PlaceActionException` 404 `not_found`, 409 `already_merged`, 422
  /// `merge_same_place`, `invalid_merge_option`, `merge_requires_approved`.
  pub async fn merge(&self, actor: &Actor, source_id: i64, target_id: i64, keep_description: &str, dry_run: bool) -> laravel::Result<Value> {
    // A merge edits the target and deletes the source, so it needs both,
    // even as a dry run: the preview shows exactly what would be written.
    place_policy::authorize(actor, place_policy::EDIT)?;
    place_policy::authorize(actor, place_policy::DELETE)?;

    if source_id == target_id {
      return Err(place_action_exception::cannot_merge_same_place(source_id).into());
    }

    if !Self::KEEP_DESCRIPTION_OPTIONS.contains(&keep_description) {
      return Err(place_action_exception::invalid_merge_option("keep_description", keep_description).into());
    }

    if dry_run {
      let source = self.find_or_fail(source_id).await?;
      let target = self.find_or_fail(target_id).await?;
      self.assert_mergeable(&source, &target)?;

      let plan = self.build_plan(&source, &target, keep_description).await?;

      let index_now_paths = self.index_now_paths(&source, &target).await?;

      return Ok(self.format_result(&source, &target, &plan, true, &index_now_paths));
    }

    let mut index_now_paths: Vec<String> = Vec::new();

    // TODO(port): unverified, `lock_for_update` (database db/builder.rs:620, left out on SQLite) is not in verified.md,
    // and this closure borrows `&mut index_now_paths`, `keep_description` and `self`, where the closures of
    // verified.md 11.8 capture nothing.
    let (source, target, plan) = db::transaction(async |_| {
      // Lock both rows in ascending id order so concurrent merges cannot deadlock.
      let first_id = source_id.min(target_id);
      let second_id = source_id.max(target_id);

      let first = Place::query().filter(Place::id.eq(first_id)).lock_for_update().first().await?;
      let second = Place::query().filter(Place::id.eq(second_id)).lock_for_update().first().await?;

      // PORT NOTE: PHP picks each side with a ternary over the same two rows. A Rust value moves once, so one match
      // hands both out; source and target differ, so one of them is `first`.
      let (source, target) = if source_id == first_id { (first, second) } else { (second, first) };

      let Some(mut source) = source else {
        return Err(place_action_exception::not_found(source_id).into());
      };
      let Some(mut target) = target else {
        return Err(place_action_exception::not_found(target_id).into());
      };

      self.assert_mergeable(&source, &target)?;

      index_now_paths = self.index_now_paths(&source, &target).await?;
      let mut plan = self.build_plan(&source, &target, keep_description).await?;

      // 1. Move photos up to the place photo cap, preserving source sort order.
      let mut next_sort = plan.next_sort;
      for photo_id in &plan.photos_to_move {
        update!(PlacePhoto::query().filter(PlacePhoto::id.eq(*photo_id)) {
          place_id: target.id,
          sort: next_sort,
        })
        .await?;
        next_sort += 1;
      }

      // 2. Move saves without duplicating (place_id, user_id) rows.
      if !plan.save_user_ids_to_move.is_empty() {
        update!(PlaceSave::query()
          .filter(PlaceSave::place_id.eq(source.id))
          .filter(PlaceSave::user_id.is_in(&plan.save_user_ids_to_move)) {
          place_id: target.id,
        })
        .await?;
      }
      if !plan.save_user_ids_duplicate.is_empty() {
        PlaceSave::query()
          .filter(PlaceSave::place_id.eq(source.id))
          .filter(PlaceSave::user_id.is_in(&plan.save_user_ids_duplicate))
          .delete()
          .await?;
      }

      let recomputed_target_saves = PlaceSave::query().filter(PlaceSave::place_id.eq(target.id)).count().await? as i64;
      plan.target_saves_after = recomputed_target_saves;

      // 3. Move open reports to the target (deduplicating per reporter);
      //    conflicting open reports on the source are marked resolved.
      if !plan.report_ids_to_move.is_empty() {
        update!(PlaceReport::query().filter(PlaceReport::id.is_in(&plan.report_ids_to_move)) {
          place_id: target.id,
        })
        .await?;
      }
      if !plan.report_ids_to_resolve.is_empty() {
        update!(PlaceReport::query().filter(PlaceReport::id.is_in(&plan.report_ids_to_resolve)) {
          status: "resolved",
        })
        .await?;
      }

      // 4. Update target (saves_count + optional description; the model's updating hook keeps description_fold in
      //    sync, as the Eloquent save did).
      // TODO(port): unverified, `model.update()` with column setters built in steps is from docs/models.md ("Building
      // an update in steps") and database model/update.rs:220, not verified.md. `update!` expands to these same setters
      // (model-macros write.rs:113-139), so a wrong one is a compile error, not a skipped write.
      let mut target_update = target.update().saves_count(recomputed_target_saves);
      if plan.description_changed {
        target_update = target_update.description(plan.resulting_description.clone());
      }
      target_update.await?;

      // 5. Mark source as merged (rejected + merged_into_id) so it leaves
      //    public lists/sitemaps while 301ing to the canonical target.
      let rejection_reason = format!("تم دمجه مع المكان #{} ({})", target.id, target.name);
      update!(source {
        status: "rejected",
        merged_into_id: target.id,
        approved_at: None::<Timestamp>,
        saves_count: 0_i64,
        rejection_reason,
      })
      .await?;

      Ok((source, target, plan))
    })
    .await?;

    // Outside the transaction: drop caches and queue IndexNow only after commit.
    PlaceModerationService::forget_map_cache().await?;
    index_now::queue(&index_now_paths).await?;

    Ok(self.format_result(&source, &target, &plan, false, &index_now_paths))
  }

  async fn find_or_fail(&self, id: i64) -> laravel::Result<Place> {
    let place = Place::find(id).await?;

    let Some(place) = place else {
      return Err(place_action_exception::not_found(id).into());
    };

    Ok(place)
  }

  fn assert_mergeable(&self, source: &Place, target: &Place) -> laravel::Result<()> {
    if let Some(merged_into_id) = source.merged_into_id {
      return Err(place_action_exception::already_merged(source.id, merged_into_id).into());
    }

    if source.status != "approved" {
      return Err(place_action_exception::merge_requires_approved("source", source.id, &source.status).into());
    }

    if let Some(merged_into_id) = target.merged_into_id {
      return Err(place_action_exception::already_merged(target.id, merged_into_id).into());
    }

    if target.status != "approved" {
      return Err(place_action_exception::merge_requires_approved("target", target.id, &target.status).into());
    }

    Ok(())
  }

  /// Compute the exact mutations a merge will perform without writing anything.
  async fn build_plan(&self, source: &Place, target: &Place, keep_description: &str) -> laravel::Result<Plan> {
    // PERF(port): `get(['id', 'sort'])`, column list dropped: a model query selects the whole row (queries.md).
    let target_photos = target
      .photos()
      .scope(Place::photos_order)
      .order_by(PlacePhoto::sort)
      .order_by(PlacePhoto::id)
      .get()
      .await?;
    let source_photos = source
      .photos()
      .scope(Place::photos_order)
      .order_by(PlacePhoto::sort)
      .order_by(PlacePhoto::id)
      .get()
      .await?;

    let available_slots = (PlaceModerationService::MAX_PHOTOS_PER_PLACE - target_photos.len() as i64).max(0) as usize;
    let photos_to_move: Vec<i64> = source_photos.iter().take(available_slots).map(|photo| photo.id).collect();
    let photos_left_behind: Vec<i64> = source_photos.iter().skip(available_slots).map(|photo| photo.id).collect();
    let next_sort = if target_photos.is_empty() {
      0
    } else {
      target_photos.iter().map(|photo| photo.sort).max().unwrap_or(0) + 1
    };

    let source_save_user_ids = PlaceSave::query()
      .filter(PlaceSave::place_id.eq(source.id))
      .pluck(PlaceSave::user_id)
      .await?;
    let target_save_user_ids = PlaceSave::query()
      .filter(PlaceSave::place_id.eq(target.id))
      .pluck(PlaceSave::user_id)
      .await?;

    let save_user_ids_to_move: Vec<i64> = source_save_user_ids
      .iter()
      .copied()
      .filter(|user_id| !target_save_user_ids.contains(user_id))
      .collect();
    let save_user_ids_duplicate: Vec<i64> = source_save_user_ids
      .iter()
      .copied()
      .filter(|user_id| target_save_user_ids.contains(user_id))
      .collect();

    // PERF(port): `get(['id', 'user_id'])`, column list dropped.
    let open_source_reports = PlaceReport::query()
      .filter(PlaceReport::place_id.eq(source.id))
      .filter(PlaceReport::status.eq("open"))
      .get()
      .await?;
    let target_reporter_ids = PlaceReport::query()
      .filter(PlaceReport::place_id.eq(target.id))
      .pluck(PlaceReport::user_id)
      .await?;
    let mut target_reporter_lookup: HashSet<i64> = target_reporter_ids.into_iter().collect();

    let mut report_ids_to_move = Vec::new();
    let mut report_ids_to_resolve = Vec::new();
    for report in &open_source_reports {
      if target_reporter_lookup.contains(&report.user_id) {
        report_ids_to_resolve.push(report.id);
      } else {
        report_ids_to_move.push(report.id);
        target_reporter_lookup.insert(report.user_id);
      }
    }

    let source_description = source.description.clone();
    let target_description = target.description.clone();
    let adopt_source_description = match keep_description {
      Self::KEEP_SOURCE => source_description != target_description,
      Self::KEEP_LONGER => php::trim(&source_description).chars().count() > php::trim(&target_description).chars().count(),
      _ => false,
    };

    let resulting_description = if adopt_source_description {
      source_description
    } else {
      target_description
    };

    // The two sums read lists that the literal below moves.
    let target_photos_after = (target_photos.len() + photos_to_move.len()) as i64;
    let target_saves_after = (target_save_user_ids.len() + save_user_ids_to_move.len()) as i64;

    Ok(Plan {
      photo_limit: PlaceModerationService::MAX_PHOTOS_PER_PLACE,
      target_photos_before: target_photos.len() as i64,
      source_photos_before: source_photos.len() as i64,
      photos_to_move,
      photos_left_on_source: photos_left_behind,
      target_photos_after,
      next_sort,
      save_user_ids_to_move,
      save_user_ids_duplicate,
      target_saves_before: target.saves_count,
      target_saves_after,
      report_ids_to_move,
      report_ids_to_resolve,
      keep_description: keep_description.to_owned(),
      description_changed: adopt_source_description,
      description_source_kept: if adopt_source_description { "source" } else { "target" },
      resulting_description,
    })
  }

  /// Source path, target path, `/mishwar`, and every governorate/category hub
  /// touched by either place.
  async fn index_now_paths(&self, source: &Place, target: &Place) -> laravel::Result<Vec<String>> {
    let mut paths = vec![source.public_path(), target.public_path(), "/mishwar".to_owned()];

    for place in [source, target] {
      let gov = self.governorates.for_place(place).await?;
      if let Some(gov) = gov {
        paths.push(format!("/mishwar/{gov}"));
        let category = place.category.as_str();
        if !category.is_empty() && category != "other" {
          paths.push(format!("/mishwar/{gov}/{category}"));
        }
      }
    }

    let mut seen = HashSet::new();
    paths.retain(|path| seen.insert(path.clone()));

    Ok(paths)
  }

  fn format_result(&self, source: &Place, target: &Place, plan: &Plan, dry_run: bool, index_now_paths: &[String]) -> Value {
    json!({
      "dry_run": dry_run,
      "applied": !dry_run,
      "source": {
        "id": source.id,
        "name": source.name,
        "url": source.public_path(),
        "status_after": "rejected",
        "merged_into_id": target.id,
      },
      "target": {
        "id": target.id,
        "name": target.name,
        "url": target.public_path(),
      },
      "redirect": {
        "from": source.public_path(),
        "to": target.public_path(),
        "status": 301,
      },
      "photos": {
        "limit": plan.photo_limit,
        "moved_count": plan.photos_to_move.len(),
        "moved_ids": plan.photos_to_move,
        "left_on_source_count": plan.photos_left_on_source.len(),
        "left_on_source_ids": plan.photos_left_on_source,
        "target_before": plan.target_photos_before,
        "target_after": plan.target_photos_after,
      },
      "saves": {
        "moved_count": plan.save_user_ids_to_move.len(),
        "deduplicated_count": plan.save_user_ids_duplicate.len(),
        "target_before": plan.target_saves_before,
        "target_after": plan.target_saves_after,
      },
      "reports": {
        "policy": "open_moved_to_target_conflicts_resolved",
        "moved_count": plan.report_ids_to_move.len(),
        "moved_ids": plan.report_ids_to_move,
        "resolved_conflicts_count": plan.report_ids_to_resolve.len(),
        "resolved_conflict_ids": plan.report_ids_to_resolve,
      },
      "description": {
        "mode": plan.keep_description,
        "changed": plan.description_changed,
        "kept": plan.description_source_kept,
      },
      "indexnow_paths": index_now_paths,
    })
  }
}

// PORT STATUS
//   source:     app/Services/Places/PlaceMergeService.php (387 lines)
//   confidence: medium
//   todos:      3
//   notes:      #[singleton] struct with #[inject] governorates: Arc<PlaceGovernorates> (no Debug derive); KEEP_* and KEEP_DESCRIPTION_OPTIONS (&'static [&'static str]) are associated consts, as place_rules.rs reads them; merge(&self, &Actor, i64, i64, &str, bool) -> laravel::Result<serde_json::Value>, a json! in the PHP key order; the private Plan array is a struct (source_photos_before is never read, as in PHP: allow(dead_code)); source and target come out of db::transaction as a tuple and index_now_paths is a &mut capture; calls the real signatures of models place.rs, place_photo.rs, place_save.rs, place_report.rs, place_governorates.rs (for_place) and index_now.rs (queue); the three TODOs: the #[inject] Arc field, the transaction closure (lock_for_update, captured borrows), the update builder with setters built in steps (description takes an owned String); not from verified.md and not marked: update!(query) on two chained filters (verified 11.4 has one; the target is any Builder expression and a trailing comma parses, model-macros write.rs parse_fields), is_in(&Vec<i64>) (ComparableList for an IntoIterator of &i64, database model/column.rs:629, 677), .scope(Place::photos_order) on place.photos(), a Builder<PlacePhoto> (db/builder.rs:703, as models/place.rs names it), associated &str consts as match patterns (plain Rust), json! of Vec<i64> and usize counts; query .delete() is verified (11.5, 14.7)
//   review:     1 fixed, 1 rejected
