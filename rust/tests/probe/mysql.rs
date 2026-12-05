//! What differs between SQLite, which the Pest suite ran on, and MySQL 8.4, which production runs. CI runs every
//! test on both, and `app::testing::on_mysql()` says which. Every value here was printed by CI first.
//! `porting/verified.md` section 19 has the list.

use app::probe::measures::{Kind, Measure};
use app::testing::on_mysql;
use laravel::db::{self, values};
use laravel::model::create;
use laravel::numeric::Decimal;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil::{Date, DateTime};

async fn measure(code: &str, name: &str, votes: i32) -> laravel::Result<Measure> {
  create!(Measure { code, name, votes }).await
}

fn text(decimal: Option<Decimal>) -> Option<String> {
  decimal.map(|decimal| decimal.to_string())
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

  // The builder: `sum` names its type, `avg` is an `f64`. These are the same on both databases.
  assert_eq!(Measure::query().sum::<i64>(Measure::votes).await?, Some(5));
  assert_eq!(text(Measure::query().sum::<Decimal>(Measure::votes).await?), Some("5".to_owned()));
  assert_eq!(Measure::query().max::<i32>(Measure::votes).await?, Some(3));
  assert_eq!(Measure::query().avg(Measure::votes).await?, Some(2.5));
  assert_eq!(Measure::query().avg(Measure::price).await?, Some(18.75));
  assert_eq!(Measure::query().sum::<f64>(Measure::score).await?, Some(3.5));
  assert_eq!(Measure::query().avg(Measure::score).await?, Some(1.75));
  assert_eq!(Measure::query().filter(Measure::votes.gt(100)).sum::<i64>(Measure::votes).await?, None);
  assert_eq!(db::table("probe_measures").sum::<i64>("votes").await?, Some(5));
  assert_eq!(db::table("probe_measures").avg("votes").await?, Some(2.5));

  // The sum of a DECIMAL column is a `Decimal`. MySQL keeps the scale of the column, and refuses an `f64`.
  let sum = Measure::query().sum::<Decimal>(Measure::price).await?;
  assert_eq!(text(sum), Some(if on_mysql() { "37.50" } else { "37.5" }.to_owned()));
  assert_eq!(
    Measure::query().sum::<f64>(Measure::price).await.ok(),
    if on_mysql() { None } else { Some(Some(37.5)) }
  );

  // Raw SQL. `SUM` of integers and `COUNT` decode into `i64` on both. `SUM` of integers never decodes into `f64`.
  assert_eq!(db::query!("SELECT SUM(votes) FROM probe_measures").scalar::<i64>().await?, Some(5));
  assert_eq!(db::query!("SELECT COUNT(*) FROM probe_measures").scalar::<i64>().await?, Some(2));
  assert_eq!(db::query!("SELECT SUM(votes > 2) FROM probe_measures").scalar::<i64>().await?, Some(1));
  assert!(db::query!("SELECT SUM(votes) FROM probe_measures").scalar::<f64>().await.is_err());
  assert_eq!(db::query!("SELECT SUM(score) FROM probe_measures").scalar::<f64>().await?, Some(3.5));

  // `AVG` and `ROUND(AVG(..))` in raw SQL are DECIMAL on MySQL: an `f64` fails there, a `Decimal` reads on both.
  let average = db::query!("SELECT AVG(votes) FROM probe_measures").scalar::<Decimal>().await?;
  assert_eq!(text(average), Some(if on_mysql() { "2.5000" } else { "2.5" }.to_owned()));
  assert_eq!(
    db::query!("SELECT AVG(votes) FROM probe_measures").scalar::<f64>().await.is_err(),
    on_mysql()
  );
  assert_eq!(
    db::query!("SELECT ROUND(AVG(votes), 1) FROM probe_measures")
      .scalar::<f64>()
      .await
      .is_err(),
    on_mysql()
  );
  assert_eq!(
    db::query!("SELECT SUM(price) FROM probe_measures").scalar::<f64>().await.is_err(),
    on_mysql()
  );

  Ok(())
}

#[laravel::test]
async fn json_columns(_app: Application) -> laravel::Result<()> {
  let made = create!(Measure {
    code: "a",
    name: "a",
    meta: json!({ "zeta": 1, "b": [1.0, 2.5], "alpha": { "y": true, "x": null }, "name": "دمشق" }),
    tags: db::Json(vec!["north".to_owned(), "حلب".to_owned()]),
  })
  .await?;
  let found = Measure::find_or_fail(made.id.as_str()).await?;

  // MySQL sorts the keys of a JSON column, at every depth: shorter keys first, then by bytes. SQLite keeps the text.
  let keys: Vec<&String> = found.meta.as_ref().and_then(|meta| meta.as_object()).expect("an object").keys().collect();
  assert_eq!(
    keys,
    if on_mysql() {
      ["b", "name", "zeta", "alpha"]
    } else {
      ["zeta", "b", "alpha", "name"]
    }
  );
  assert_eq!(found.meta, made.meta);
  let stored = db::query!("SELECT CAST(meta AS CHAR) FROM probe_measures").scalar::<String>().await?;
  assert_eq!(
    stored.as_deref(),
    Some(if on_mysql() {
      r#"{"b": [1.0, 2.5], "name": "دمشق", "zeta": 1, "alpha": {"x": null, "y": true}}"#
    } else {
      r#"{"zeta":1,"b":[1.0,2.5],"alpha":{"y":true,"x":null},"name":"دمشق"}"#
    })
  );

  // A JSON list in a TEXT column reads and filters the same on both.
  assert_eq!(found.tags.map(|tags| tags.0), Some(vec!["north".to_owned(), "حلب".to_owned()]));
  let stored = db::query!("SELECT tags FROM probe_measures").scalar::<String>().await?;
  assert_eq!(stored.as_deref(), Some(r#"["north","حلب"]"#));
  assert_eq!(Measure::query().filter(Measure::tags.json_contains("north")).count().await?, 1);
  assert_eq!(Measure::query().filter(Measure::tags.json_contains("حلب")).count().await?, 1);
  assert_eq!(Measure::query().filter(Measure::tags.json_contains("south")).count().await?, 0);
  assert_eq!(Measure::query().filter(db::col("tags").contains("north")).count().await?, 1);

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

  // LIKE ignores the case of ASCII letters on both, and the framework escapes `%` and `_` in the text.
  assert_eq!(count(Measure::name.contains("damascus")).await?, 2);
  assert_eq!(count(Measure::name.contains("DAMASCUS")).await?, 2);
  assert_eq!(count(Measure::name.starts_with("damas")).await?, 1);
  assert_eq!(count(Measure::name.like("%damascus%")).await?, 2);
  assert_eq!(count(Measure::name.contains("%")).await?, 1);
  assert_eq!(count(Measure::name.contains("_")).await?, 1);
  // LIKE does not skip Arabic diacritics and does not fold the hamza, on both.
  assert_eq!(count(Measure::name.contains("دمشق")).await?, 1);
  assert_eq!(count(Measure::name.contains("احمد")).await?, 0);
  assert_eq!(count(Measure::name.eq("احمد")).await?, 0);

  // utf8mb4_unicode_ci: `=` ignores case, diacritics, accents and trailing spaces, and LIKE ignores accents.
  let mysql = u64::from(on_mysql());
  assert_eq!(count(Measure::name.eq("damascus")).await?, mysql);
  assert_eq!(count(Measure::name.eq("دمشق")).await?, mysql);
  assert_eq!(count(Measure::name.eq("DAMASCUS ")).await?, mysql);
  assert_eq!(count(Measure::name.contains("homs e")).await?, mysql);

  // ORDER BY: SQLite sorts by bytes, MySQL by the collation, which skips the diacritics.
  let ordered = Measure::query().order_by(Measure::name).pluck(Measure::code).await?;
  assert_eq!(
    ordered,
    if on_mysql() {
      ["6", "2", "5", "4", "3", "1"]
    } else {
      ["6", "2", "5", "4", "1", "3"]
    }
  );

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
  let found = Measure::find_or_fail(made.id.as_str()).await?;

  // A DECIMAL on MySQL has the scale of its column, and MySQL rounds to it. SQLite keeps what it got. The model
  // that `create!` returns already holds the stored value.
  let (lat, price) = if on_mysql() { ("36.2000000", "12.56") } else { ("36.2", "12.555") };
  assert_eq!((text(made.lat), text(made.price)), (Some(lat.to_owned()), Some(price.to_owned())));
  assert_eq!((text(found.lat), text(found.price)), (Some(lat.to_owned()), Some(price.to_owned())));
  assert_eq!(db::query!("SELECT lat FROM probe_measures").scalar::<f64>().await.is_err(), on_mysql());

  // Every timestamp field is cut to whole seconds before the write, not only `created_at`.
  let now: Timestamp = "2026-12-01T10:20:30Z".parse()?;
  assert_eq!((made.checked_at, found.checked_at, found.created_at), (Some(now), Some(now), Some(now)));

  // The stored text. `timestamp(..)` and `timestamps()` are DATETIME columns on MySQL.
  let stored = (
    db::query!("SELECT CAST(seen_on AS CHAR) FROM probe_measures").scalar::<String>().await?,
    db::query!("SELECT CAST(starts_at AS CHAR) FROM probe_measures")
      .scalar::<String>()
      .await?,
    db::query!("SELECT CAST(checked_at AS CHAR) FROM probe_measures")
      .scalar::<String>()
      .await?,
    db::query!("SELECT CAST(created_at AS CHAR) FROM probe_measures")
      .scalar::<String>()
      .await?,
  );
  let timestamp = if on_mysql() {
    "2026-12-01 10:20:30"
  } else {
    "2026-12-01T10:20:30+00:00"
  };
  assert_eq!(
    stored,
    (
      Some("2026-01-31".to_owned()),
      Some("2026-02-01 09:30:00".to_owned()),
      Some(timestamp.to_owned()),
      Some(timestamp.to_owned())
    )
  );

  // Raw SQL reads a date column into its own type on both. Into a `String` it reads on SQLite only.
  assert_eq!(
    db::query!("SELECT created_at FROM probe_measures").scalar::<Timestamp>().await?,
    Some(now)
  );
  assert_eq!(
    db::query!("SELECT starts_at FROM probe_measures").scalar::<DateTime>().await?,
    found.starts_at
  );
  assert_eq!(db::query!("SELECT seen_on FROM probe_measures").scalar::<Date>().await?, found.seen_on);
  assert_eq!(
    db::query!("SELECT seen_on FROM probe_measures").scalar::<String>().await.is_err(),
    on_mysql()
  );
  assert_eq!(
    db::query!("SELECT created_at FROM probe_measures").scalar::<String>().await.is_err(),
    on_mysql()
  );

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
  assert_eq!(Measure::find_or_fail(made.id.as_str()).await?.kind, Kind::Micro);

  // Both refuse a value outside the list: SQLite with a CHECK constraint, MySQL with "Data truncated".
  let refused = db::query!("UPDATE probe_measures SET kind = 'tram'").update().await.unwrap_err();
  let reason = if on_mysql() {
    "Data truncated for column 'kind'"
  } else {
    "CHECK constraint failed: kind"
  };
  assert!(format!("{refused:?}").contains(reason), "{refused:?}");
  assert_eq!(
    db::query!("SELECT kind FROM probe_measures").scalar::<String>().await?.as_deref(),
    Some("micro")
  );

  // The largest `i64` reads into an `i64` field of an unsigned column on both.
  db::query!("UPDATE probe_measures SET big = 9223372036854775807").update().await?;
  assert_eq!(Measure::find_or_fail(made.id.as_str()).await?.big, i64::MAX);

  // Above it: MySQL holds the number, an `i64` field fails to decode, and a `u64` reads it. SQLite turns the number
  // into a REAL, which no integer type reads.
  db::query!("UPDATE probe_measures SET big = 18446744073709551615").update().await?;
  assert!(Measure::find_or_fail(made.id.as_str()).await.is_err());
  assert!(db::query!("SELECT big FROM probe_measures").scalar::<i64>().await.is_err());
  let unsigned = db::query!("SELECT big FROM probe_measures").scalar::<u64>().await;
  assert_eq!(unsigned.ok(), if on_mysql() { Some(Some(u64::MAX)) } else { None });
  // Only MySQL refuses a negative number.
  assert_eq!(db::query!("UPDATE probe_measures SET big = -1").update().await.is_err(), on_mysql());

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
    .await?;
  // MySQL counts an updated row twice.
  assert_eq!(affected, if on_mysql() { 3 } else { 2 });

  let rows: Vec<(String, String, i32)> = db::table("probe_measures")
    .select(["code", "name", "votes"])
    .order_by("code")
    .get()
    .await?;
  assert_eq!(rows, [("a".to_owned(), "new".to_owned(), 5), ("b".to_owned(), "made".to_owned(), 7)]);
  // The row that was there keeps its key.
  assert_eq!(Measure::find_or_fail(first.id.as_str()).await?.name, "new");
  // The table builder writes no timestamps: the new row has none.
  let bare = db::query!("SELECT COUNT(*) FROM probe_measures WHERE created_at IS NULL")
    .scalar::<i64>()
    .await?;
  assert_eq!(bare, Some(1));

  Ok(())
}

#[laravel::test]
async fn the_mysql_branch_of_a_migration_ran(_app: Application) -> laravel::Result<()> {
  if !on_mysql() {
    return Ok(());
  }

  // `tx.query("ALTER TABLE .. ADD FULLTEXT ..").statement()` in the MySQL branch of the probe_posts migration.
  let index = db::query!(
    "SELECT INDEX_TYPE FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = 'probe_posts' AND index_name = 'probe_posts_title_fulltext'"
  )
  .scalar::<String>()
  .await?;
  assert_eq!(index.as_deref(), Some("FULLTEXT"));

  // The MySQL type of each schema builder column.
  let columns = db::query!(
    "SELECT GROUP_CONCAT(CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE) ORDER BY ORDINAL_POSITION SEPARATOR ', ')
     FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'probe_measures'"
  )
  .scalar::<String>()
  .await?;
  assert_eq!(
    columns.as_deref(),
    Some(concat!(
      "id char(36), code varchar(40), name varchar(255), votes int, lat decimal(10,7), price decimal(12,2), ",
      "score double, big bigint unsigned, meta json, tags text, kind enum('bus','micro'), seen_on date, ",
      "starts_at datetime, checked_at datetime, created_at datetime, updated_at datetime"
    ))
  );
  let columns = db::query!(
    "SELECT GROUP_CONCAT(CONCAT(COLUMN_NAME, ' ', COLUMN_TYPE) ORDER BY ORDINAL_POSITION SEPARATOR ', ')
     FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'probe_posts'
     AND column_name IN ('id', 'author_id', 'rating', 'is_featured', 'deleted_at')"
  )
  .scalar::<String>()
  .await?;
  assert_eq!(
    columns.as_deref(),
    Some("id bigint unsigned, author_id bigint unsigned, rating smallint, is_featured tinyint(1), deleted_at datetime")
  );

  // The session that the framework opens: UTC, strict, and `||` joins text (PIPES_AS_CONCAT).
  let session = db::query!("SELECT CONCAT_WS(' | ', @@sql_mode, @@time_zone, @@collation_connection, @@collation_database)")
    .scalar::<String>()
    .await?;
  assert_eq!(
    session.as_deref(),
    Some(concat!(
      "PIPES_AS_CONCAT,IGNORE_SPACE,ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,",
      "ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION | +00:00 | utf8mb4_0900_ai_ci | utf8mb4_unicode_ci"
    ))
  );

  Ok(())
}
