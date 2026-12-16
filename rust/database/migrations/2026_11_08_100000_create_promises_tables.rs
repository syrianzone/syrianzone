use laravel::db::{self, AnyTransaction};

/// Promises tracker (عداد الوعود). See docs/specs/promises.md.
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("promise_sectors", |table| {
      table.string("id").length(32).primary();
      table.string("label");
      table.string("icon").length(64).nullable();
      table.integer("order_column").default(0);
      table.boolean("is_active").default(true);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("promise_speakers", |table| {
      table.uuid("id").primary();
      table.string("name");
      table.string("title").nullable();
      table.string("institution_id").nullable();
      table.string("image_url").length(2048).nullable();
      table.string("x_handle").length(64).nullable();
      // Links to people already in the system. Unique so the same tier-list or House record can never become two
      // speakers.
      table.uuid("candidate_id").nullable().unique();
      table.string("official_entity_id").nullable().unique();
      table.big_integer("house_member_id").unsigned().nullable().unique();
      table.string("status").length(16).default("approved").index();
      table.foreign_id("submitted_by").nullable().references("users").null_on_delete();
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      table.timestamp("reviewed_at").nullable();
      table.text("rejection_reason").nullable();
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]). This file has 7 of them.
      table.foreign("institution_id").references("official_entities", ["id"]).null_on_delete();
      table.foreign("candidate_id").references("candidates", ["id"]).null_on_delete();
      table
        .foreign("official_entity_id")
        .references("official_entities", ["id"])
        .null_on_delete();
      table.foreign("house_member_id").references("house_members_2026", ["id"]).null_on_delete();
    })
    .await?;

  tx.schema()
    .create("promises", |table| {
      table.uuid("id").primary();
      // Public id (/promises/42). Assigned on publish so rejected suggestions never leave gaps in the public
      // numbering.
      table.integer("number").unsigned().nullable().unique();
      table.string("title").length(200);
      table.text("summary").nullable();
      table.text("quote");
      table.boolean("quote_is_verbatim").default(true);
      // TODO(port): unverified, foreign_uuid(c).references(table) (9 in this file) and restrict_on_delete().
      table.foreign_uuid("speaker_id").references("promise_speakers").restrict_on_delete();
      table.string("speaker_title").nullable();
      table.string("institution_id").nullable();
      table.string("sector_id").length(32).nullable();
      table.boolean("is_national").default(true);
      table.date("statement_date");
      table.string("statement_venue").length(32);
      table.string("deadline_wording").nullable();
      table.date("deadline_date").nullable().index();
      table.text("deadline_reasoning").nullable();
      table.decimal("target_value", 18, 2).nullable();
      table.string("target_unit").length(64).nullable();
      table.decimal("baseline_value", 18, 2).nullable();
      table.string("baseline_note").nullable();
      table.string("status").length(24).default("pending").index();
      table.date("resolved_at").nullable();
      table.uuid("restates_promise_id").nullable();
      table.string("review_status").length(16).default("pending").index();
      table.string("origin").length(16).default("editor");
      table.text("submitter_note").nullable();
      table.foreign_id("submitted_by").nullable().references("users").null_on_delete();
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      table.timestamp("reviewed_at").nullable();
      table.text("rejection_reason").nullable();
      table.timestamp("published_at").nullable();
      table.timestamps();
      table.soft_deletes();

      table.foreign("institution_id").references("official_entities", ["id"]).null_on_delete();
      table.foreign("sector_id").references("promise_sectors", ["id"]).null_on_delete();
      table.foreign("restates_promise_id").references("promises", ["id"]).null_on_delete();
      table.index(["review_status", "status"]);
    })
    .await?;

  tx.schema()
    .create("promise_governorate", |table| {
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.string("governorate").length(32).index();
      table.primary(["promise_id", "governorate"]);
    })
    .await?;

  tx.schema()
    .create("promise_tags", |table| {
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.string("tag").length(64).index();
      table.primary(["promise_id", "tag"]);
    })
    .await?;

  tx.schema()
    .create("promise_sources", |table| {
      table.id();
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.string("url").length(2048);
      table.string("outlet").nullable();
      table.string("type").length(32);
      table.date("published_date").nullable();
      table.string("language").length(8).nullable();
      table.string("archive_url").length(2048).nullable();
      table.string("screenshot_url").length(2048).nullable();
      table.string("video_timestamp").length(16).nullable();
      table.boolean("is_primary").default(false);
      table.integer("sort").default(0);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("promise_updates", |table| {
      table.id();
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.string("type").length(24);
      table.date("happened_on");
      table.text("body").nullable();
      table.string("status_from").length(24).nullable();
      table.string("status_to").length(24).nullable();
      table.decimal("value", 18, 2).nullable();
      table.string("source_url").length(2048).nullable();
      table.string("archive_url").length(2048).nullable();
      table.foreign_id("created_by").nullable().references("users").null_on_delete();
      table.timestamps();
      table.index(["promise_id", "happened_on"]);
    })
    .await?;

  tx.schema()
    .create("promise_reports", |table| {
      table.id();
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.foreign_id("user_id").nullable().references("users").null_on_delete();
      table.string("kind").length(16);
      table.text("body");
      table.string("source_url").length(2048).nullable();
      table.string("status").length(16).default("pending").index();
      table.foreign_id("reviewed_by").nullable().references("users").null_on_delete();
      table.timestamp("reviewed_at").nullable();
      table.text("resolution_note").nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("promise_votes", |table| {
      table.id();
      table.foreign_uuid("promise_id").references("promises").cascade_on_delete();
      table.string("voter_key").length(64);
      table.string("ip_hash").length(64).nullable();
      table.boolean("believes");
      table.timestamps();
      table.unique(["promise_id", "voter_key"]);
    })
    .await?;

  // TODO(port): unverified, a Timestamp bound in db::query!.
  let now = laravel::now().timestamp();
  let sectors = [
    ("electricity", "الكهرباء والطاقة", "zap"),
    ("salaries", "الرواتب والأجور", "wallet"),
    ("prices", "الأسعار والمعيشة", "shopping-cart"),
    ("housing", "السكن وإعادة الإعمار", "house"),
    ("services", "الخدمات والمياه", "droplets"),
    ("transport", "النقل والطرق", "bus"),
    ("economy", "الاقتصاد والمصارف", "landmark"),
    ("telecom", "الاتصالات والإنترنت", "wifi"),
    ("health", "الصحة", "heart-pulse"),
    ("education", "التعليم", "graduation-cap"),
    ("governance", "الحوكمة والانتخابات", "scale"),
    ("returns", "عودة اللاجئين والنازحين", "users"),
    ("other", "أخرى", "circle-ellipsis"),
  ];
  // PERF(port): DB::table()->insert(array_map(..)) was one statement for all rows.
  // TODO(port): unverified, insert() on db::query!(tx, ..), and a usize binding (query.rs:328, value.rs:263).
  for (i, (id, label, icon)) in sectors.into_iter().enumerate() {
    let is_active = true;
    db::query!(
      tx,
      "INSERT INTO promise_sectors (id, label, icon, order_column, is_active, created_at, updated_at)
       VALUES ({id}, {label}, {icon}, {i}, {is_active}, {now}, {now})"
    )
    .insert()
    .await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     database/migrations/2026_11_08_100000_create_promises_tables.php (199 lines)
//   confidence: medium
//   todos:      4
//   notes:      class A seed (13 promise_sectors rows, tests read them). down() dropped. No proof in verified.md, each with a TODO: foreign(c).references(table, [cols]), foreign_uuid, restrict_on_delete (blueprint.rs:512, 1309, 376, 1495), insert() on a raw query, a Timestamp binding. The referenced tables official_entities, candidates and house_members_2026 exist before this file.
//   review:     1 fixed, 0 rejected
