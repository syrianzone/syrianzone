use laravel::config::filesystems::{Filesystems, LocalDisk, S3Disk};
use laravel::config::{self, Env, Section};

// disk used for user-facing media (place photos, avatars); tests rely on the
// 'public' default so Storage::fake('public') keeps working untouched
#[derive(Debug, Clone, Section)]
pub struct Media {
  #[env("MEDIA_DISK", default = "public")]
  pub disk: String,
}

// PORT NOTE: `Filesystems::from_env` already has `default` (FILESYSTEM_DISK, `local`), the `local` disk
// (storage/app/private), the `public` disk (storage/app/public, served at /storage, which replaces the `url` key
// and the `links` entry) and the `s3` disk from the AWS_* variables. `throw` and `report` have no equivalent.
#[config::section]
fn filesystems(env: &Env) -> Filesystems {
  let mut filesystems = Filesystems::from_env(env);
  let get = |key: &str| env.get::<String>(key).unwrap_or_default();
  // An empty endpoint or public URL fails every use of the disk, and empty credentials would sign with an empty
  // key where PHP passed null, so each is set only when present.
  let r2 = |bucket: String, key: String, secret: String| {
    let mut disk = S3Disk::new(bucket, "auto").path_style();
    if !key.is_empty() && !secret.is_empty() {
      disk = disk.credentials(key, secret);
    }
    let endpoint = get("R2_ENDPOINT");
    if endpoint.is_empty() { disk } else { disk.endpoint(endpoint) }
  };

  let r2_url = get("R2_URL");
  let media = r2(get("R2_BUCKET"), get("R2_ACCESS_KEY_ID"), get("R2_SECRET_ACCESS_KEY"));
  filesystems.add_disk("r2", if r2_url.is_empty() { media } else { media.public_url(r2_url) });

  filesystems.add_disk("backups", LocalDisk::new("storage/app/backups"));

  // Offsite copy of the db backups. Separate PRIVATE bucket: the media
  // bucket is world-readable via its r2.dev url, a db dump must never land there.
  // Separate creds too: the media token is scoped to its bucket only.
  // TODO(port): PHP `env(A, env(B))` falls back to the media credentials only when A is unset. `Env` reads an empty
  // value as unset and has no public way to tell the two apart, so an empty R2_BACKUP_ACCESS_KEY_ID (as .env.example
  // ships it) also falls back here, where PHP signed with no credentials.
  let or = |first: &str, second: &str| {
    let value = get(first);
    if value.is_empty() { get(second) } else { value }
  };
  let backups = r2(
    get("R2_BACKUP_BUCKET"),
    or("R2_BACKUP_ACCESS_KEY_ID", "R2_ACCESS_KEY_ID"),
    or("R2_BACKUP_SECRET_ACCESS_KEY", "R2_SECRET_ACCESS_KEY"),
  );
  filesystems.add_disk("r2-backups", backups);

  filesystems
}

// PORT STATUS
//   source:     config/filesystems.php (83 lines)
//   confidence: medium
//   todos:      1
//   notes:      section Media { disk } and the r2, backups, r2-backups disks; Cargo.toml does not enable the `s3` feature of laravel-rust (DECISIONS, Services lists it), and until it does every use of the r2 and r2-backups disks fails with "enable the `s3` feature to use S3 disks" (http storage.rs:158); the S3 disks were not probed in CI
//   review:     2 fixed, 0 rejected
