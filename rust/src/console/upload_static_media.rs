//! Copies the static editorial media that lives under `public/` to the R2
//! media store, at `static/{module}/{path below the module's folder}`. Pages
//! can then load it from the media host, and the folders can leave Git (#170).
//!
//! An object under `static/` never changes: it is stored with an immutable
//! Cache-Control, so a key that exists is skipped and an edited file needs a
//! new name. The run then writes `static/manifest.json`, which maps every key
//! under `static/` to its size. The list comes from the bucket, not from this
//! checkout, so it stays correct after the folders leave Git. `media:pull`
//! downloads from that list and needs no R2 credentials.

use std::path::Path;
use std::sync::LazyLock;

use indexmap::IndexMap;
use laravel::cache;
use laravel::config::filesystems::{DiskConfig, LocalDisk};
use laravel::console::{Console, command};
use laravel::prelude::*;
use laravel::storage::{self, Disk};
use laravel::stream::TryStreamExt;
use regex::Regex;
use serde_json::{Map, Value};

use crate::support::php;

pub const MANIFEST: &str = "static/manifest.json";

/// Module => its folder under `public/`.
pub const MODULES: [(&str, &str); 8] = [
  ("syid", "syid-assets"),
  ("justice", "assets/justice"),
  ("ramadan", "images/ramadan"),
  ("compass", "images/compass"),
  ("currency", "images/currency"),
  ("govtcvs", "images/govtcvs"),
  ("shawarma", "assets/shawarma"),
  ("fakenews", "assets/fakenews"),
];

/// Code and data stay in Git: they change in place, and an R2 object must not.
const NOT_MEDIA: [&str; 2] = ["js", "json"];

/// Whether both commands accept a key: a file path below `static/`, with no
/// dot name, no control character and no `.php`. `media:pull` writes the key
/// as a path below `public/` on a developer machine, where `php artisan serve`
/// runs a `.php` file.
pub fn is_key(key: &str) -> bool {
  // PORT NOTE: the PHP pattern is `#^static(/(?!\.)[^/\\\x00-\x1f]+)+\z#`. `regex` has no lookahead, so the first
  // character of a segment is a class without the dot (foundation.md section 2 names this pattern). PHP matched
  // bytes (no `u` flag) and this matches characters. Both classes take every non-ASCII character, so the verdict
  // is the same.
  static KEY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^static(/[^/\\\x00-\x1f.][^/\\\x00-\x1f]*)+\z").expect("the key pattern compiles"));

  KEY.is_match(key) && !key.to_ascii_lowercase().contains(".php")
}

/// Upload the static media under public/ to R2 (static/...) and refresh its manifest
#[command("media:upload-static")]
pub async fn handle(
  /// Upload one module only, for example ramadan
  // PHP `{--module=}` is VALUE_OPTIONAL: a bare `--module` reads null and uploads every module.
  // TODO(port): UNVERIFIED: `Option<Option<String>>` is the clap derive form of an option with an optional value
  // (`num_args = 0..=1`). The macro passes the field to clap as it is (macros src/command.rs:196). Not in verified.md.
  #[arg(long)]
  module: Option<Option<String>>,
  /// Only list what would be uploaded
  #[arg(long)]
  dry_run: bool,
  console: &mut Console,
) -> laravel::Result<u8> {
  let mut modules: Vec<(&str, &str)> = MODULES.to_vec();
  let only = module.flatten();
  if let Some(only) = &only {
    let Some(found) = MODULES.iter().find(|(module, _)| module == only) else {
      console.error(format!(
        "Unknown module {only}. Known modules: {}.",
        MODULES.iter().map(|(module, _)| *module).collect::<Vec<_>>().join(", ")
      ));

      return Ok(1);
    };
    modules = vec![*found];
  }

  // .env.example names the bucket and leaves the key blank, so the bucket alone proves nothing.
  // TODO(port): `config('filesystems.disks.r2.bucket')` and `.key` are read from the typed disk of
  // config/filesystems.rs (`config.filesystems.disks`, `DiskConfig::S3`, from the framework source, as in
  // sy_official_presenter.rs). That file sets the credentials only when R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY
  // are both there, so a key without a secret counts as not configured here, where PHP went on.
  let configured = {
    let config = laravel::config();
    match config.filesystems.disks.get("r2") {
      Some(DiskConfig::S3(disk)) => {
        php::truthy_str(&disk.bucket)
          && disk
            .credentials
            .as_ref()
            .is_some_and(|credentials| php::truthy_str(&credentials.access_key))
      }
      _ => false,
    }
  };
  if !configured && !dry_run {
    console.error("R2 storage (R2_BUCKET and its credentials) is not configured in this environment.");

    return Ok(1);
  }
  // TODO(port): `storage::disk("r2")` is an Err until the `laravel-rust` line of rust/Cargo.toml has the `s3`
  // feature that DECISIONS.md names, so a real run and a dry run with a configured bucket both fail here.
  let disk = if configured { Some(storage::disk("r2")?) } else { None };
  if dry_run {
    return upload(&modules, disk.as_ref(), true, console).await;
  }

  // One real run at a time: two runs that both list the bucket before either
  // writes the manifest would each leave the uploads of the other out of it.
  // A run that dies keeps the lock until it expires.
  // TODO(port): `cache::lock(..)?.get(..)` is not in verified.md (cache lock.rs:139). The lock needs the shared
  // `database` cache store in production (services.md 4.2).
  let result = cache::lock("media:upload-static", 600.seconds())?
    .get(|| upload(&modules, disk.as_ref(), false, &mut *console))
    .await?;
  let Some(result) = result else {
    console.error("Another media:upload-static run is in progress. Run it again when that one ends.");

    return Ok(1);
  };

  Ok(result)
}

/// `modules`: module => its folder under `public/`.
async fn upload(modules: &[(&str, &str)], disk: Option<&Disk>, dry_run: bool, console: &mut Console) -> laravel::Result<u8> {
  let (mut sizes, hashes) = match disk {
    Some(disk) => remote_files(disk).await?,
    None => (IndexMap::new(), IndexMap::new()),
  };

  let mut uploaded = 0;
  let mut failed = 0;
  for (module, folder) in modules {
    let public_folder = laravel::config().app.public_path(folder);
    if !tokio::fs::metadata(&public_folder).await.is_ok_and(|metadata| metadata.is_dir()) {
      console.line(format!(" public/{folder} is not in this checkout; skipped."));

      continue;
    }

    // PORT NOTE: `File::allFiles` is a Symfony Finder: no dot files, no file below a dot folder, sorted by path.
    // The local disk resolves its root against the base path, so the root is `public/{folder}`. The framework's
    // listing skips a symlink, which the Finder followed. It also stops at a file name that is not UTF-8, and the
    // `?` below ends the run with that error. PHP listed such a file, and `isKey` (bytes, no `u` flag) took it.
    // TODO(port): `storage::build(LocalDisk::new(..))` and `all_files("")` with `try_collect` are from services.md
    // 11.2 and the framework source (http storage.rs:277, storage/disk.rs:704), not verified.md.
    let local = storage::build(LocalDisk::new(format!("public/{folder}")))?;
    let mut files: Vec<String> = local.all_files("").try_collect().await?;
    files.retain(|file| !file.split('/').any(|segment| segment.starts_with('.')));
    files.sort();

    for relative_pathname in files {
      let extension = Path::new(&relative_pathname)
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default();
      if NOT_MEDIA.contains(&extension.to_ascii_lowercase().as_str()) {
        continue;
      }
      let real_path = public_folder.join(&relative_pathname);
      let key = format!("static/{module}/{relative_pathname}");
      if !is_key(&key) {
        console.warn(format!(
          " public/{folder}/{relative_pathname} has a name that media:pull refuses; not uploaded."
        ));
        failed += 1;

        continue;
      }

      if let Some(size) = sizes.get(&key) {
        let same = match hashes.get(&key) {
          Some(hash) => tokio::fs::read(&real_path).await.ok().map(php::md5_hex).as_ref() == Some(hash),
          None => tokio::fs::metadata(&real_path).await.ok().map(|metadata| metadata.len()) == Some(*size),
        };
        if !same {
          console.warn(format!(
            " {key} differs from the copy on R2. R2 objects do not change: give the file a new name."
          ));
          failed += 1;
        }

        continue;
      }

      if dry_run {
        console.line(format!(" [DRY-RUN] public/{folder}/{relative_pathname} -> R2: {key}"));
        uploaded += 1;

        continue;
      }

      // PORT NOTE: PHP called `put` on a null disk here and failed with an `Error`. `handle` gives a real run a disk.
      let Some(disk) = disk else {
        return Err(laravel::Error::msg("media:upload-static has no R2 disk for a real run"));
      };

      // The r2 disk does not throw in PHP, so a rejected write only showed as `false`. Here it is an `Err`.
      // TODO(port): Cache-Control not set on the R2 object (PHP: `public, max-age=31536000, immutable`). The
      // framework's `put` takes no options (services.md 11.2). The 'public' visibility is dropped: no ACL is sent.
      // PERF(port): `fopen` stream. The file is read into memory.
      let stored = match tokio::fs::read(&real_path).await {
        Ok(contents) => disk.put(&key, contents).await.is_ok(),
        Err(_) => false,
      };
      if !stored {
        console.warn(format!(" Could not upload {key} to R2."));
        failed += 1;

        continue;
      }
      sizes.insert(key, tokio::fs::metadata(&real_path).await?.len());
      uploaded += 1;
    }
  }

  if dry_run {
    console.info(format!("Dry run: {uploaded} files to upload."));

    return Ok(if failed == 0 { 0 } else { 1 });
  }

  let Some(disk) = disk else {
    return Err(laravel::Error::msg("media:upload-static has no R2 disk for a real run"));
  };

  sizes.sort_keys();
  let manifest = php::json_encode(
    &Value::Object(
      sizes
        .iter()
        .map(|(key, size)| (key.clone(), Value::from(*size)))
        .collect::<Map<String, Value>>(),
    ),
    php::JsonFlags::PRETTY_PRINT | php::JsonFlags::UNESCAPED_SLASHES,
  ) + "\n";
  // TODO(port): Cache-Control not set on the R2 object (PHP: `no-cache`). The S3 disk sets the Content-Type from
  // the `.json` extension (http storage/s3.rs:212), which is the `application/json` that PHP passed.
  if disk.put(MANIFEST, manifest).await.is_err() {
    console.error(format!(" Could not write {MANIFEST} to R2."));

    return Ok(1);
  }

  console.info(format!("Uploaded {uploaded} files. static/ now holds {} files.", sizes.len()));

  Ok(if failed == 0 { 0 } else { 1 })
}

/// Every file under `static/` in the bucket, from one listing: its size, and
/// its MD5 where the store gives one. R2 gives it as the ETag of an object
/// that was uploaded in one part, which holds for a file below 16 MB. Where
/// there is none, only the size can show that a file was edited.
///
/// Returns key => size in bytes, key => MD5.
// TODO(port): no ETag, sizes only, so a file that was edited and kept its size passes as unchanged, where PHP
// warned and failed the run. The framework's `Metadata` has `size`, `content_type` and `last_modified` (http
// storage/disk.rs:19) and the listing gives paths only, so the map of hashes stays empty, the `Some(hash)` arm of
// `upload` never runs, and the PHP check of the ETag against `/^[0-9a-f]{32}$/` has nothing to read. It needs the
// ETag from the S3 client below the disk.
async fn remote_files(disk: &Disk) -> laravel::Result<(IndexMap<String, u64>, IndexMap<String, String>)> {
  let mut sizes = IndexMap::new();
  let hashes = IndexMap::new();
  // PERF(port): `listContents` gave each size with the listing. Here every object costs one `size` request.
  // PORT NOTE: one failed `size` request ends the run before any upload. PHP had no such request. A failed listing
  // threw in PHP too (`listContents` goes to Flysystem, which the `'throw' => false` of the disk does not cover).
  let paths: Vec<String> = disk.all_files("static").try_collect().await?;
  for path in paths {
    if path == MANIFEST {
      continue;
    }
    let size = disk.size(&path).await?;
    sizes.insert(path, size);
  }

  Ok((sizes, hashes))
}

// PORT STATUS
//   source:     app/Console/Commands/UploadStaticMedia.php (208 lines)
//   confidence: medium
//   todos:      8
//   notes:      pub items for media:pull: MANIFEST (&str), MODULES ([(&str, &str); 8], module then folder) and is_key(&str) -> bool; handle returns laravel::Result<u8>; upload and remote_files are private async fns that take the console and the disk as arguments (PHP $this); the lock closure `|| upload(.., &mut *console)` returns the future and borrows the console until the await ends (lock.rs:139 asks FnOnce() -> Fut, no Send bound); sizes is IndexMap<String, u64> with sort_keys() for ksort, the manifest goes through php::json_encode (PRETTY_PRINT, UNESCAPED_SLASHES), an empty map must print `{}` as PHP `(object) []`; no ETag in the framework, so hashes is always empty and its type is fixed by the return type; Cache-Control is not set on any object (3 TODOs with the lock and the local listing); storage::disk("r2") is Err until Cargo.toml has the `s3` feature; is_key uses Regex::new by hand (lookahead); not from verified.md: cache::lock().get, storage::build(LocalDisk), all_files + try_collect (laravel::stream::TryStreamExt), disk.size, disk.put(..).is_err(), config.filesystems.disks, S3Credentials.access_key, laravel::Error::msg, tokio::fs metadata and read; the static regex uses .expect(..) as routes/web.rs:49; module is Option<Option<String>> so a bare --module is None as in PHP; the lost ETag check and the missing `s3` feature are TODOs now; a non-UTF-8 local file name or one failed size request ends the run (PORT NOTEs)
//   review:     5 fixed, 0 rejected
