//! What differs between SQLite, which the Pest suite ran on, and MySQL 8.4, which production runs. CI runs every
//! test on both, and `app::testing::on_mysql()` says which. `porting/verified.md` section 19 has the results.

use std::io::Write;

use app::probe::measures::{Kind, Measure};
use laravel::db::{self, values};
use laravel::model::create;
use laravel::numeric::Decimal;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};

fn observe(key: &str, value: impl std::fmt::Debug) {
  let database = if app::testing::on_mysql() { "mysql" } else { "sqlite" };
  let _ = writeln!(std::io::stderr(), "OBSERVE[{database}] {key}: {value:?}");
}

async fn measure(code: &str, name: &str, votes: i32) -> laravel::Result<Measure> {
  create!(Measure { code, name, votes }).await
}

#[laravel::test]
async fn sums_and_averages(_app: Application) -> laravel::Result<()> {
  for (code, votes, price, score) in [("a", 2, "12.50", 1.5), ("b", 3, "25.00", 2.0)] {
    create!(Measure {
      code,
      name: code,
      votes,
      price: price.parse::<Decimal>()?,
      score,
    })
    .await?;
  }

  observe("model sum(i32) as i64", Measure::query().sum::<i64>(Measure::votes).await);
  observe(
    "model sum(i32) as Decimal",
    Measure::query()
      .sum::<Decimal>(Measure::votes)
      .await
      .map(|sum| sum.map(|sum| sum.to_string())),
  );
  observe("model sum(Decimal) as f64", Measure::query().sum::<f64>(Measure::price).await);
  observe("model avg(i32)", Measure::query().avg(Measure::votes).await);
  observe("model max(i32)", Measure::query().max::<i32>(Measure::votes).await);
  observe(
    "model sum(Decimal)",
    Measure::query()
      .sum::<Decimal>(Measure::price)
      .await
      .map(|sum| sum.map(|sum| sum.to_string())),
  );
  observe("model avg(Decimal)", Measure::query().avg(Measure::price).await);
  observe("model sum(f64)", Measure::query().sum::<f64>(Measure::score).await);
  observe("model avg(f64)", Measure::query().avg(Measure::score).await);
  observe(
    "model sum of no rows",
    Measure::query().filter(Measure::votes.gt(100)).sum::<i64>(Measure::votes).await,
  );

  observe(
    "raw SUM(int) as i64",
    db::query!("SELECT SUM(votes) FROM probe_measures").scalar::<i64>().await,
  );
  observe(
    "raw SUM(int) as Decimal",
    db::query!("SELECT SUM(votes) FROM probe_measures")
      .scalar::<Decimal>()
      .await
      .map(|sum| sum.map(|sum| sum.to_string())),
  );
  observe(
    "raw SUM(int) as f64",
    db::query!("SELECT SUM(votes) FROM probe_measures").scalar::<f64>().await,
  );
  observe(
    "raw AVG(int) as f64",
    db::query!("SELECT AVG(votes) FROM probe_measures").scalar::<f64>().await,
  );
  observe(
    "raw AVG(int) as Decimal",
    db::query!("SELECT AVG(votes) FROM probe_measures")
      .scalar::<Decimal>()
      .await
      .map(|avg| avg.map(|avg| avg.to_string())),
  );
  observe(
    "raw SUM(decimal) as Decimal",
    db::query!("SELECT SUM(price) FROM probe_measures")
      .scalar::<Decimal>()
      .await
      .map(|sum| sum.map(|sum| sum.to_string())),
  );
  observe(
    "raw SUM(decimal) as f64",
    db::query!("SELECT SUM(price) FROM probe_measures").scalar::<f64>().await,
  );
  observe(
    "raw SUM(double) as f64",
    db::query!("SELECT SUM(score) FROM probe_measures").scalar::<f64>().await,
  );
  observe(
    "raw COUNT(*) as i64",
    db::query!("SELECT COUNT(*) FROM probe_measures").scalar::<i64>().await,
  );
  observe(
    "raw SUM(votes > 2) as i64",
    db::query!("SELECT SUM(votes > 2) FROM probe_measures").scalar::<i64>().await,
  );
  observe(
    "raw ROUND(AVG(votes), 1) as f64",
    db::query!("SELECT ROUND(AVG(votes), 1) FROM probe_measures").scalar::<f64>().await,
  );
  observe("table sum as i64", db::table("probe_measures").sum::<i64>("votes").await);
  observe("table avg", db::table("probe_measures").avg("votes").await);

  Ok(())
}

#[laravel::test]
async fn json_columns(_app: Application) -> laravel::Result<()> {
  let first = create!(Measure {
    code: "a",
    name: "a",
    meta: json!({ "zeta": 1, "b": [1.0, 2.5], "alpha": { "y": true, "x": null }, "name": "دمشق" }),
    tags: db::Json(vec!["north".to_owned(), "حلب".to_owned()]),
  })
  .await;
  observe("create with a JSON list in a TEXT column", first.as_ref().map(|measure| measure.id.len()));
  let Ok(first) = first else {
    return Ok(());
  };

  let found = Measure::find(first.id.as_str()).await;
  observe(
    "JSON column read back",
    found.as_ref().map(|found| found.as_ref().map(|found| found.meta.clone())),
  );
  observe(
    "TEXT column read back as a list",
    found.as_ref().map(|found| found.as_ref().map(|found| found.tags.clone())),
  );
  observe(
    "JSON column as stored text",
    db::query!("SELECT CAST(meta AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "TEXT column as stored text",
    db::query!("SELECT tags FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "json_contains on the TEXT column",
    Measure::query().filter(Measure::tags.json_contains("north")).count().await,
  );
  observe(
    "json_contains on the TEXT column, Arabic",
    Measure::query().filter(Measure::tags.json_contains("حلب")).count().await,
  );
  observe(
    "json_contains on the TEXT column, no match",
    Measure::query().filter(Measure::tags.json_contains("south")).count().await,
  );
  observe(
    "contains on the TEXT column",
    Measure::query().filter(db::col("tags").contains("north")).count().await,
  );

  Ok(())
}

#[laravel::test]
async fn like_and_equality_follow_the_collation(_app: Application) -> laravel::Result<()> {
  measure("1", "دمشق Damascus", 0).await?;
  measure("2", "DAMASCUS", 0).await?;
  measure("3", "دِمَشق", 0).await?;
  measure("4", "أحمد", 0).await?;
  measure("5", "Homs é", 0).await?;
  measure("6", "100% _x", 0).await?;

  let count = async |condition: db::Condition| Measure::query().filter(condition).count().await;
  observe("contains(damascus)", count(Measure::name.contains("damascus")).await);
  observe("contains(DAMASCUS)", count(Measure::name.contains("DAMASCUS")).await);
  observe("starts_with(damas)", count(Measure::name.starts_with("damas")).await);
  observe("eq(damascus)", count(Measure::name.eq("damascus")).await);
  observe("contains(دمشق)", count(Measure::name.contains("دمشق")).await);
  observe("eq(دمشق)", count(Measure::name.eq("دمشق")).await);
  observe("contains(احمد)", count(Measure::name.contains("احمد")).await);
  observe("eq(احمد)", count(Measure::name.eq("احمد")).await);
  observe("contains(e)", count(Measure::name.contains("homs e")).await);
  observe("contains(%)", count(Measure::name.contains("%")).await);
  observe("contains(_)", count(Measure::name.contains("_")).await);
  observe("like(%damascus%)", count(Measure::name.like("%damascus%")).await);
  observe("eq with a trailing space", count(Measure::name.eq("DAMASCUS ")).await);
  let ordered = Measure::query().order_by(Measure::name).pluck(Measure::code).await;
  observe("order by name", ordered);

  Ok(())
}

#[laravel::test]
async fn the_stored_form_of_dates_and_decimals(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30.987654Z".parse::<Timestamp>()?);
  let made = create!(Measure {
    code: "a",
    name: "a",
    lat: "36.2".parse::<Decimal>()?,
    price: "12.555".parse::<Decimal>()?,
    seen_on: "2026-01-31".parse::<Date>()?,
    starts_at: "2026-02-01T09:30:00".parse::<DateTime>()?,
    checked_at: laravel::now(),
  })
  .await?;
  observe(
    "the model in hand: lat, price, checked_at",
    (
      made.lat.map(|lat| lat.to_string()),
      made.price.map(|price| price.to_string()),
      made.checked_at,
    ),
  );
  let found = Measure::find_or_fail(made.id.as_str()).await?;
  observe(
    "read back: lat, price",
    (found.lat.map(|lat| lat.to_string()), found.price.map(|price| price.to_string())),
  );
  observe(
    "read back: seen_on, starts_at, checked_at, created_at",
    (found.seen_on, found.starts_at, found.checked_at, found.created_at),
  );

  observe(
    "stored lat",
    db::query!("SELECT CAST(lat AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored price",
    db::query!("SELECT CAST(price AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored seen_on",
    db::query!("SELECT CAST(seen_on AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored starts_at",
    db::query!("SELECT CAST(starts_at AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored checked_at",
    db::query!("SELECT CAST(checked_at AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored created_at",
    db::query!("SELECT CAST(created_at AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "stored id",
    db::query!("SELECT CAST(id AS CHAR) FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "seen_on as String",
    db::query!("SELECT seen_on FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "created_at as String",
    db::query!("SELECT created_at FROM probe_measures").scalar::<String>().await,
  );
  observe(
    "created_at as Timestamp",
    db::query!("SELECT created_at FROM probe_measures").scalar::<Timestamp>().await,
  );
  observe(
    "starts_at as DateTime",
    db::query!("SELECT starts_at FROM probe_measures").scalar::<DateTime>().await,
  );
  observe("seen_on as Date", db::query!("SELECT seen_on FROM probe_measures").scalar::<Date>().await);
  observe("lat as f64", db::query!("SELECT lat FROM probe_measures").scalar::<f64>().await);

  Ok(())
}

#[laravel::test]
async fn an_enum_column_and_a_big_unsigned_integer(_app: Application) -> laravel::Result<()> {
  let made = create!(Measure {
    code: "a",
    name: "a",
    kind: Kind::Micro
  })
  .await?;
  observe("enum read back", Measure::find_or_fail(made.id.as_str()).await.map(|found| found.kind));
  observe(
    "a value outside the enum",
    db::query!("UPDATE probe_measures SET kind = 'tram'").update().await,
  );
  observe(
    "the kind after that",
    db::query!("SELECT kind FROM probe_measures").scalar::<String>().await,
  );
  db::query!("UPDATE probe_measures SET kind = 'bus'").update().await?;

  observe(
    "big = 9223372036854775807",
    db::query!("UPDATE probe_measures SET big = 9223372036854775807").update().await,
  );
  observe("read as i64 field", Measure::find_or_fail(made.id.as_str()).await.map(|found| found.big));
  observe(
    "big = 18446744073709551615",
    db::query!("UPDATE probe_measures SET big = 18446744073709551615").update().await,
  );
  observe("read as i64 field", Measure::find_or_fail(made.id.as_str()).await.map(|found| found.big));
  observe("read as u64", db::query!("SELECT big FROM probe_measures").scalar::<u64>().await);
  observe("read as i64", db::query!("SELECT big FROM probe_measures").scalar::<i64>().await);
  observe("big = -1", db::query!("UPDATE probe_measures SET big = -1").update().await);

  Ok(())
}

#[laravel::test]
async fn an_upsert(app: Application) -> laravel::Result<()> {
  app.travel_to("2026-12-01T10:20:30Z".parse::<Timestamp>()?);
  let first = measure("a", "old", 1).await?;

  let affected = db::table("probe_measures")
    .upsert(
      [
        values! { id: "0196f5a0-0000-7000-8000-00000000000a", code: "a", name: "new", votes: 5 },
        values! { id: "0196f5a0-0000-7000-8000-00000000000b", code: "b", name: "made", votes: 7 },
      ],
      ["code"],
      ["name", "votes"],
    )
    .await;
  observe("upsert of one old and one new row", &affected);

  let rows: Vec<(String, String, i32)> = db::table("probe_measures")
    .select(["code", "name", "votes"])
    .order_by("code")
    .get()
    .await?;
  observe("rows after the upsert", &rows);
  observe(
    "the old row kept its key",
    Measure::find(first.id.as_str()).await.map(|found| found.map(|found| found.name)),
  );
  observe(
    "timestamps of the row that the table builder made",
    db::query!("SELECT COUNT(*) FROM probe_measures WHERE created_at IS NULL")
      .scalar::<i64>()
      .await,
  );

  Ok(())
}

#[laravel::test]
async fn the_mysql_branch_of_a_migration_ran(_app: Application) -> laravel::Result<()> {
  if !app::testing::on_mysql() {
    return Ok(());
  }

  observe(
    "the FULLTEXT index of the probe_posts migration",
    db::query!(
      "SELECT INDEX_TYPE FROM information_schema.statistics
       WHERE table_schema = DATABASE() AND table_name = 'probe_posts' AND index_name = 'probe_posts_title_fulltext'"
    )
    .scalar::<String>()
    .await,
  );
  observe(
    "the columns of probe_measures",
    db::query!(
      "SELECT GROUP_CONCAT(CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IFNULL(COLLATION_NAME, '-')) ORDER BY ORDINAL_POSITION SEPARATOR ' | ')
       FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'probe_measures'"
    )
    .scalar::<String>()
    .await,
  );
  observe(
    "columns of probe_posts",
    db::query!(
      "SELECT GROUP_CONCAT(CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE) ORDER BY ORDINAL_POSITION SEPARATOR ' | ')
       FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'probe_posts'
       AND column_name IN ('id', 'author_id', 'title', 'body', 'votes', 'rating', 'views', 'is_featured', 'labels', 'status', 'deleted_at')"
    )
    .scalar::<String>()
    .await,
  );
  observe(
    "the server",
    db::query!(
      "SELECT CONCAT_WS(' | ', @@version, @@sql_mode, @@time_zone, @@character_set_connection, @@collation_connection, @@collation_database)"
    )
    .scalar::<String>()
    .await,
  );

  Ok(())
}
