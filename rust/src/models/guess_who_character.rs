use laravel::config::filesystems::DiskConfig;
use laravel::model::{BelongsTo, model};
use laravel::storage;
use laravel::time::Timestamp;
use serde::Serialize;
use serde_json::Value;

use crate::config::filesystems::Media;
use crate::models::guess_who_category::GuessWhoCategory;
use crate::support::{eloquent, php};

// PORT NOTE: the model's own JSON prints `attributes` through `eloquent::array`, which only fixes whole floats. A stored
// empty JSON object prints as `{}`, and a stored object with the keys 0 to n-1 in order prints as an object. The
// `array` cast (`json_decode(.., true)`) made both PHP arrays, which PHP printed as lists (`[]`, `["a"]`). A
// writer stores a list, as PHP `json_encode` did for an empty or sequential array.
#[model(table = "guess_who_characters")]
pub struct GuessWhoCharacter {
  pub id: i64,
  pub category_id: i64,
  pub name_ar: String,
  pub name_en: String,
  pub image_path: String,
  #[serde(serialize_with = "eloquent::array")]
  pub attributes: Option<Value>,
  #[default]
  pub is_active: bool,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  #[belongs_to(foreign_key = "category_id")]
  pub category: BelongsTo<GuessWhoCategory>,
}

// PORT NOTE: `$appends = ['image_url']`. A model has no computed key (models.md section 4), so a caller that PHP let
// serialize the model returns this wrapper. PHP has two: GuessWhoAdminController::renderIndex (through
// GuessWhoEditor::characters, which loads `category:id,name_ar`) and GuessWhoController::showRoom (through
// GuessWhoRooms::boardOf, no relation loaded). The key `image_url` prints after a loaded `category`, where PHP
// printed it before. The wrapper prints a loaded `category` as the whole row, so a caller that loaded it shapes it
// as `{id, name_ar}`. A character that prints as the loaded relation of another model has no `image_url`.
#[derive(Clone, Debug, Serialize)]
pub struct GuessWhoCharacterResource {
  #[serde(flatten)]
  pub character: GuessWhoCharacter,
  pub image_url: String,
}

impl GuessWhoCharacterResource {
  pub async fn from_model(character: GuessWhoCharacter) -> laravel::Result<Self> {
    Ok(Self {
      image_url: character.image_url().await?,
      character,
    })
  }
}

impl GuessWhoCharacter {
  // PORT NOTE: the accessor `getImageUrlAttribute` is the method `image_url()`. It is async and fallible, because
  // `disk.url` is.
  pub async fn image_url(&self) -> laravel::Result<String> {
    Self::resolve_image_url(Some(&self.image_path)).await
  }

  /// Resolve the configured media disk, falling back to `public` when `r2` is
  /// selected without a bucket or when the configured disk does not exist.
  pub fn media_disk() -> String {
    let config = laravel::config();
    let disk = config.section::<Media>().disk.clone();

    // TODO(port): `config('filesystems.disks.r2.bucket')` is read from the typed disk. The field path
    // `config.filesystems.disks` and the `DiskConfig::S3` variant are from the framework source (core
    // config/filesystems.rs:46, 102, 212), the form of services/sy_official/sy_official_presenter.rs, not from
    // verified.md. A test that set `config(['filesystems.disks.r2.bucket' => ..])` sets R2_BUCKET here.
    let r2_bucket = match config.filesystems.disks.get("r2") {
      Some(DiskConfig::S3(r2)) => r2.bucket.as_str(),
      _ => "",
    };
    if disk == "r2" && !php::truthy_str(r2_bucket) {
      return "public".to_owned();
    }

    if config.filesystems.disks.contains_key(&disk) {
      disk
    } else {
      "public".to_owned()
    }
  }

  /// Resolve a stored character image path to a browser-usable URL.
  /// Preserves full URLs and leading-slash paths (`/storage/...`, `/images/...`),
  /// and maps relative keys onto R2 or `/storage/...` based on `media_disk`.
  pub async fn resolve_image_url(path: Option<&str>) -> laravel::Result<String> {
    let Some(path) = path.filter(|path| php::truthy_str(path)) else {
      return Ok(String::new());
    };

    if path.starts_with("http://") || path.starts_with("https://") || path.starts_with('/') {
      return Ok(path.to_owned());
    }

    let relative = path.trim_start_matches('/');

    if Self::media_disk() == "r2" {
      let r2_url = r2_url();

      if !r2_url.is_empty() {
        return Ok(format!("{r2_url}/{relative}"));
      }

      // TODO(port): the r2 disk needs the `s3` feature of laravel-rust (DECISIONS.md, Services), which Cargo.toml
      // does not enable: until it does, `storage::disk("r2")` is an Err (http storage.rs:161). With the feature on,
      // `disk.url` (UNVERIFIED, verified.md 18) builds `{R2_ENDPOINT}/{bucket}/{key}` for this path-style disk
      // (http storage/s3.rs:29), the form of PHP `getObjectUrl`. This branch runs only when R2_URL is empty.
      return storage::disk("r2")?.url(relative).await;
    }

    Ok(format!("/storage/{relative}"))
  }

  /// Best-effort delete of a stored character image from its owning disk.
  /// Supports relative keys, `/storage/...` paths, and R2 URLs under `guesswho/`.
  pub async fn delete_stored_image(path: Option<&str>) {
    let Some(path) = path.filter(|path| php::truthy_str(path)) else {
      return;
    };

    let mut disk_name = Self::media_disk();
    let mut key = path;

    if path.starts_with("http://") || path.starts_with("https://") {
      let r2_url = r2_url();
      if r2_url.is_empty() || !path.starts_with(&format!("{r2_url}/")) {
        return;
      }
      disk_name = "r2".to_owned();
      key = &path[r2_url.len() + 1..];
    } else if let Some(rest) = path.strip_prefix("/storage/") {
      disk_name = "public".to_owned();
      key = rest;
    } else if path.starts_with('/') {
      return;
    }

    if !key.starts_with("guesswho/") {
      return;
    }

    // PORT NOTE: `catch (\Throwable $e)` is the Err of the disk calls. A panic is not caught. `laravel::report`
    // skips an expected outcome (a 4xx) and the error types of `dont_report` (core error.rs:918), where PHP `report`
    // skipped only `dontReport`.
    // PORT NOTE: the Err of `delete` is dropped. Every disk in config/filesystems.php has `throw` and `report` off, so
    // the PHP adapter swallowed `UnableToDeleteFile` and returned false (FilesystemAdapter.php:598, 1149). Only an
    // error of `Storage::disk` or `exists` reached the PHP catch. An error of `delete` that is not
    // `UnableToDeleteFile` reached it too in PHP: here it is dropped with the rest.
    // TODO(port): a key on the r2 disk is not deleted until Cargo.toml enables the `s3` feature: `storage::disk` is
    // an Err then, which is only reported. PHP deleted the object.
    let deleted = async {
      let disk = storage::disk(&disk_name)?;
      if disk.exists(key).await? {
        let _ = disk.delete(key).await;
      }

      Ok::<(), laravel::Error>(())
    }
    .await;
    if let Err(e) = deleted {
      laravel::report(e);
    }
  }
}

// PORT NOTE: `rtrim((string) config('filesystems.disks.r2.url', ''), '/')`, which PHP wrote in two methods.
// config/filesystems.rs sets `public_url` from R2_URL only when it is not empty.
fn r2_url() -> String {
  let config = laravel::config();
  let r2_url = match config.filesystems.disks.get("r2") {
    Some(DiskConfig::S3(r2)) => r2.public_url.clone().unwrap_or_default(),
    _ => String::new(),
  };

  r2_url.trim_end_matches('/').to_owned()
}

// PORT STATUS
//   source:     app/Models/GuessWhoCharacter.php (125 lines)
//   confidence: medium
//   todos:      3
//   notes:      same cycle as guess_who_category.rs and guess_who_game.rs; image_url() and resolve_image_url(Option<&str>) are async and laravel::Result<String> because disk.url is, so a caller that PHP wrote as a property read awaits; media_disk() is sync and returns a String; delete_stored_image(Option<&str>) is async, returns () and reports an Err of storage::disk or exists with laravel::report, and drops the Err of delete as the PHP disks did (throw and report off); the r2 bucket and url are read from the typed DiskConfig::S3 (framework source, the form of sy_official_presenter.rs, TODO), through the private helper r2_url(); disk.url is not in verified.md and the r2 disk needs the `s3` feature that Cargo.toml lacks, so the R2 URL without R2_URL and every r2 delete fail until it is on (2 TODOs); attributes prints through eloquent::array, so a stored empty object or one with the keys 0 to n-1 prints as an object where PHP printed a list (PORT NOTE); GuessWhoCharacterResource is the wrapper for $appends, built with from_model(character).await? by the ports of GuessWhoAdminController::renderIndex and GuessWhoController::showRoom; attributes is Option<serde_json::Value> and a legal field name (not in the GENERATED list of model-macros model.rs:78); the PHP model has HasFactory and no factory file, so no #[factory].
//   review:     7 fixed, 0 rejected
