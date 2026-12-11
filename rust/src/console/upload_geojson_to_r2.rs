use laravel::config::filesystems::DiskConfig;
use laravel::console::{Console, command};
use laravel::storage::{self, Disk};

use crate::support::facts;
use crate::support::php;

/// Target GeoJSON files to upload.
const GEOJSON_FILES: [(&str, &str); 2] = [
  ("public/assets/population/syria_provinces.geojson", "downloads/syria_provinces.geojson"),
  ("public/assets/population/syr_admin1.geojson", "downloads/syr_admin1.geojson"),
];

/// Upload original master GeoJSON files to R2 storage (/downloads/)
#[command("geojson:upload-to-r2")]
pub async fn handle(
  /// Only log actions without uploading
  #[arg(long)]
  dry_run: bool,
  console: &mut Console,
) -> laravel::Result<u8> {
  let is_dry_run = dry_run;

  if is_dry_run {
    console.info("🔍 Running in DRY RUN mode. No files will be uploaded.");
  }

  // TODO(port): `config('filesystems.disks.r2.url')` and `.bucket` are read from the typed disk that
  // config/filesystems.rs builds from R2_URL and R2_BUCKET. The field path `config.filesystems.disks` and the
  // `DiskConfig::S3` variant are from the framework source (core config/filesystems.rs), as in
  // sy_official_presenter.rs. No CI run has built an S3 disk.
  let (r2_url, r2_bucket) = {
    let config = laravel::config();
    match config.filesystems.disks.get("r2") {
      Some(DiskConfig::S3(disk)) => (disk.public_url.clone().unwrap_or_default(), disk.bucket.clone()),
      _ => (String::new(), String::new()),
    }
  };
  let r2_url = r2_url.trim_end_matches('/').to_owned();

  if (!php::truthy_str(&r2_url) || !php::truthy_str(&r2_bucket)) && !is_dry_run {
    console.error("R2 storage (R2_URL / R2_BUCKET) is not configured in environment.");
    return Ok(1);
  }

  let mut disk: Option<Disk> = None;
  // TODO(port): `storage::disk("r2")` is an Err until the `laravel-rust` line of rust/Cargo.toml has the `s3`
  // feature that DECISIONS.md names. Until then a real run prints "Failed to initialize R2 disk" and exits 1, and
  // docker/s6/post-boot-run runs this command on every boot.
  if php::truthy_str(&r2_bucket) {
    match storage::disk("r2") {
      Ok(r2) => disk = Some(r2),
      Err(e) => {
        if !is_dry_run {
          console.error(format!("Failed to initialize R2 disk: {e}"));
          return Ok(1);
        }
      }
    }
  }

  let mut uploaded_count = 0;
  let mut skipped_count = 0;

  for (rel_path, r2_path) in GEOJSON_FILES {
    // PORT NOTE: the Rust base path is `rust/`, and `rust/public` links to the `public/` of the PHP app.
    let abs_path = laravel::config().app.base_path.join(rel_path);

    if !tokio::fs::try_exists(&abs_path).await.unwrap_or(false) {
      console.warn(format!("Local file {rel_path} does not exist. Skipping."));
      continue;
    }

    let cdn_url = format!(
      "{}/{r2_path}",
      if php::truthy_str(&r2_url) {
        r2_url.clone()
      } else {
        php::value_to_string(&facts::media()?["public_base"])
      }
    );

    if is_dry_run {
      console.line(format!(" [DRY-RUN] Would upload: {rel_path} -> R2: {r2_path} ({cdn_url})"));
      uploaded_count += 1;
      continue;
    }

    // A failed `exists` threw in PHP too: `FilesystemAdapter::exists` has no catch, `'throw' => false` covers writes.
    let exists = match &disk {
      Some(disk) => disk.exists(r2_path).await?,
      None => false,
    };
    if !exists {
      console.line(format!(" Uploading: {rel_path} -> R2: {r2_path}"));
      if let Some(disk) = &disk {
        // PORT NOTE: PHP ignored a failed write (the disk has `'throw' => false`), and counted the file as uploaded.
        // Here a failed read or write ends the command with the error. The 'public' visibility is dropped: the
        // framework sends no ACL, the bucket's policy decides.
        // PERF(port): `fopen` stream. The file is read into memory.
        disk.put(r2_path, tokio::fs::read(&abs_path).await?).await?;
      }
      uploaded_count += 1;
    } else {
      console.line(format!(" Skipping existing R2 file: {r2_path}"));
      skipped_count += 1;
    }
  }

  console.info(format!("GeoJSON upload completed. Uploaded: {uploaded_count}, Skipped: {skipped_count}."));

  Ok(0)
}

// PORT STATUS
//   source:     app/Console/Commands/UploadGeojsonToR2.php (91 lines)
//   confidence: medium
//   todos:      2
//   notes:      handle returns laravel::Result<u8>; r2.url and r2.bucket come from config.filesystems.disks.get("r2") as DiskConfig::S3 (public_url is None when R2_URL is empty), read in a block so the config guard does not live over an await; storage::disk("r2") is Err until Cargo.toml has the `s3` feature of laravel-rust, which the command prints as "Failed to initialize R2 disk"; a failed put is an Err here (services.md 11.2), PHP ignored it; not from verified.md: laravel::storage::Disk as a type, disk.exists and put on an S3 disk, put of a Vec<u8>, config.app.base_path.join, tokio::fs::try_exists and read; `if !exists .. else` may trip clippy if_not_else if pedantic is on; the `s3` feature is a TODO now; exists keeps `?` because PHP exists() threw on an R2 error too (FilesystemAdapter.php:229)
//   review:     1 fixed, 1 rejected
