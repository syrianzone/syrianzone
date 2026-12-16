use laravel::db::AnyTransaction;

/// Government CVs & Tenure Tracker (السير الذاتية للمسؤولين).
pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
  tx.schema()
    .create("govt_office_slots", |table| {
      table.uuid("id").primary();
      table.string("slug").length(160).unique();
      table.string("title_ar").length(255);
      table.string("title_ar_fold").length(255).nullable().index();
      table.string("institution_id").length(255).nullable().index();
      table.string("institution_name_ar").length(255).nullable();
      table.string("tier").length(32).index();
      table.boolean("is_single_seat").default(true);
      table.string("status").length(24).default("active").index();
      table.date("active_from").nullable();
      table.date("ended_at").nullable();
      table.text("lineage_note_ar").nullable();
      table.uuid("replaced_by_slot_id").nullable();
      table.timestamps();

      // TODO(port): unverified, foreign(column).references(table, [columns]). This file has 8 of them.
      table.foreign("institution_id").references("official_entities", ["id"]).null_on_delete();
    })
    .await?;

  tx.schema()
    .create("govt_officials", |table| {
      table.uuid("id").primary();
      table.string("slug").length(160).unique();
      table.string("full_name_ar").length(255);
      table.string("display_name_ar").length(255);
      table.string("full_name_en").length(255).nullable();
      table.string("honorific_ar").length(100).nullable();
      table.string("full_name_ar_fold").length(255).nullable().index();
      table.string("display_name_ar_fold").length(255).nullable().index();
      table.text("bio_summary_ar").nullable();
      table.text("bio_summary_ar_fold").nullable();
      table.string("office_status").length(32).default("in_office").index();
      table.string("highest_tier").length(32).default("minister").index();
      table.small_integer("birth_year").nullable();
      table.string("birth_place_ar").length(255).nullable();
      table.string("gender").length(16).nullable();
      table.json("languages").nullable();
      table.string("portrait_url").length(500).nullable();
      table.string("cv_completeness").length(24).default("positions_only").index();
      table.date("first_seen_in_office_at").nullable();
      table.date("last_seen_in_office_at").nullable();
      table.uuid("candidate_id").nullable().unique();
      table.uuid("promise_speaker_id").nullable().unique();
      table.string("official_entity_id").length(255).nullable().unique();
      table.big_integer("house_member_id").unsigned().nullable().unique();
      table.string("publish_status").length(24).default("draft").index();
      table.string("verification_level").length(24).default("editorial");
      table.integer("version").unsigned().default(1);
      table.timestamp("published_at").nullable();
      table.timestamps();

      table.foreign("candidate_id").references("candidates", ["id"]).null_on_delete();
      table
        .foreign("promise_speaker_id")
        .references("promise_speakers", ["id"])
        .null_on_delete();
      table
        .foreign("official_entity_id")
        .references("official_entities", ["id"])
        .null_on_delete();
      table.foreign("house_member_id").references("house_members_2026", ["id"]).null_on_delete();
      // TODO(port): unverified, .name(..) on an index definition (blueprint.rs:1231).
      table
        .index(["publish_status", "office_status", "highest_tier"])
        .name("govt_officials_pub_status_tier_idx");
    })
    .await?;

  tx.schema()
    .create("govt_official_aliases", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("official_id").references("govt_officials").cascade_on_delete();
      table.string("alias_ar").length(255);
      table.string("alias_ar_fold").length(255).nullable().index();
      table.string("alias_type").length(32).default("patronymic_short");
      table.string("source_note").length(255).nullable();
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("govt_tenures", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("official_id").references("govt_officials").cascade_on_delete();
      table.uuid("office_slot_id").nullable().index();
      table.string("institution_id").length(255).nullable().index();
      table.string("institution_name_ar").length(255).nullable();
      table.string("role_title_ar").length(255);
      table.string("role_title_ar_fold").length(255).nullable().index();
      table.string("tier").length(32).index();
      table.string("government_phase").length(32).default("transitional_2025").index();
      table.string("status").length(24).default("current").index();
      table.date("started_at").nullable().index();
      table.string("start_date_precision").length(32).default("exact");
      table.string("start_decree_ref").length(160).nullable();
      table.date("ended_at").nullable().index();
      table.string("end_date_precision").length(32).nullable();
      table.string("end_reason").length(32).nullable();
      table.string("end_decree_ref").length(160).nullable();
      table.date("first_operational_seen_at").nullable();
      table.date("last_operational_seen_at").nullable();
      table.integer("operational_mentions_count").unsigned().default(0);
      table.boolean("is_acting").default(false);
      table.text("notes_ar").nullable();
      table.timestamps();

      table.foreign("office_slot_id").references("govt_office_slots", ["id"]).null_on_delete();
      table.foreign("institution_id").references("official_entities", ["id"]).null_on_delete();
    })
    .await?;

  tx.schema()
    .create("govt_cv_entries", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("official_id").references("govt_officials").cascade_on_delete();
      table.string("section").length(32).index();
      table.string("title_ar").length(255);
      table.string("organization_ar").length(255).nullable();
      table.string("location_ar").length(255).nullable();
      table.small_integer("start_year").nullable();
      table.small_integer("end_year").nullable();
      table.boolean("is_ongoing").default(false);
      table.text("details_ar").nullable();
      table.integer("sort_order").default(0);
      table.timestamps();
    })
    .await?;

  tx.schema()
    .create("govt_evidence_links", |table| {
      table.uuid("id").primary();
      table.foreign_uuid("official_id").references("govt_officials").cascade_on_delete();
      table.uuid("tenure_id").nullable().index();
      table.string("evidence_type").length(32).index();
      table.big_integer("paperless_record_id").unsigned().nullable().index();
      table.string("paperless_channel_id").length(100).nullable();
      table.big_integer("paperless_message_id").unsigned().nullable();
      table.string("chunk_type").length(24).nullable();
      table.string("source_title_ar").length(255);
      table.string("source_channel_ar").length(255).nullable();
      table.string("source_url").length(500).nullable();
      table.date("published_date").nullable();
      table.text("excerpt_ar").nullable();
      table.timestamps();

      table.foreign("tenure_id").references("govt_tenures", ["id"]).null_on_delete();
    })
    .await
}

// PORT STATUS
//   source:     database/migrations/2026_11_19_100000_create_govt_cvs_tables.php (154 lines)
//   confidence: high
//   todos:      2
//   notes:      pure schema; down() dropped. foreign()->references('id')->on(t) is foreign(c).references(t, ["id"]) (blueprint.rs:512, 1309); foreign_uuid is blueprint.rs:376. Each key column has the type of the id it references, as in PHP: string(255) to official_entities.id string, uuid to the uuid ids of candidates, promise_speakers, govt_office_slots and govt_tenures, big_integer().unsigned() to house_members_2026 id() (both bigint unsigned on MySQL, verified.md 19.1). Those tables come from earlier stamps. The MySQL job of CI is the check.
//   review:     3 fixed, 0 rejected
