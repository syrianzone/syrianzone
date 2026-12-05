//! Validation rules for the asset manager: listing the R2 bucket a page at a
//! time, uploading a file into an allowed folder, and deleting one.
//!
//! PORT NOTE: `AssetRules` has no state, so it is a module (DECISIONS.md). Each method is an input struct named
//! `<Method>Input` (validation.md section 2). `listing` is validated on a GET, so `ListingInput` is a
//! `#[laravel::query]` struct for `strict_query`.

use laravel::http::UploadedFile;
use laravel::validation::{Field, RuleError, ValidationRule};

use crate::support::php;

pub const ALLOWED_EXTENSIONS: &[&str] = &[
  "jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "txt", "csv", "json", "zip", "woff", "woff2", "ttf", "mp3", "mp4", "webm",
];

/// Query of GET /api/v1/admin/assets/list.
///
/// PORT NOTE: `refresh` with a value that is not a bool (`?refresh=x`) falls back to `None` without a word, where PHP
/// answered 422: `strict_query` checks declared rules only, and a `bool` has none (validation.md section 9.1). And
/// `true`, `false`, `on`, `off`, `yes` and `no` decode as a bool (http validation/presence.rs:168), where PHP
/// `boolean` took only `1` and `0` from a query string (accepted, DECISIONS.md). The asset manager sends `0` or `1`.
///
/// TODO(port): not compiled: a custom rule, `.message(..)`, `label` and `invalid` on a `#[laravel::query]` field
/// (the forms of contributor_rules.rs, also not compiled). From the source: the decode pass of `request.query` runs
/// `Integer` again on the same raw text (`field.value` is the submitted value, http validation/mod.rs:1551), and a
/// rule that fails there drops the `Option` field to `None` (validation/request.rs `strip_failed_lenient`), not a 400.
#[laravel::query]
pub struct ListingInput {
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المؤشر",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub cursor: Option<String>,
  #[validate(
    Integer,
    min_value(1).message("حقل :attribute يجب ألا يقل عن :min."),
    max_value(200).message("حقل :attribute يجب ألا يزيد على :max."),
    label = "عدد العناصر في الصفحة",
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub per_page: Option<i64>,
  #[validate(label = "التحديث", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub refresh: Option<bool>,
}

/// PORT NOTE: `mimes:` with `ALLOWED_EXTENSIONS` is the rule `AllowedMimes` below: the built-in `mimes` refuses every
/// `txt`, `csv` and `json` file (validation.md section 4).
#[laravel::input]
#[validate(anyone)]
pub struct UploadInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    file.message("حقل :attribute يجب أن يكون ملفاً."),
    max_kilobytes(51200).message("حقل :attribute يجب ألا يزيد حجمه على :max كيلوبايت."),
    AllowedMimes,
    label = "الملف",
    invalid = "حقل :attribute يجب أن يكون ملفاً."
  )]
  pub file: UploadedFile,
  #[validate(
    max_length(50).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المجلد",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub folder: Option<String>,
}

#[laravel::input]
#[validate(anyone)]
pub struct DestroyInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(1024).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المسار",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub path: String,
}

// ***** PHP rules that Laravel Rust does not have (no PHP source) *****

/// The entries of `ALLOWED_EXTENSIONS` that are text: the file detector of Laravel Rust (`infer`) names no text
/// format except HTML, XML and shell scripts.
const TEXT_EXTENSIONS: [&str; 3] = ["txt", "csv", "json"];

/// PHP `UploadedFile::guessExtension()`, the extension of the file's content. `AssetUploadController::store` reads
/// it as `$file->extension()`, so its port calls this too.
///
/// TODO(port): PHP asked `finfo`, which also names text. Here text that `infer` does not know is named by the
/// client's file name, when that name ends in `.txt`, `.csv` or `.json` (any case). So an SVG without `<?xml`, PHP
/// source or JavaScript named `x.txt` passes, where `finfo` said `svg`, `php` or `js` and PHP refused it; plain text
/// named `notes.md` fails, where `finfo` said `txt`; and an empty `x.txt` passes, where `finfo` said nothing. The
/// controller also stores the file under this extension, so `path` and `filename` of the 201 body can differ: JSON
/// named `data.txt` is stored as `.txt`, where `finfo` said `json`, and a `list.csv` that `finfo` called
/// `text/plain` (no comma in it) is stored as `.csv`, where PHP stored `.txt`.
///
/// PORT NOTE: source looks wrong: `ttf` is in `ALLOWED_EXTENSIONS`, but `finfo` names a TrueType font `font/sfnt`,
/// which Symfony's `MimeTypes` maps to no extension. So `guessExtension()` was null and PHP refused every `.ttf` (seen
/// on PHP 8.4 with scripts/answers-card/fonts/IBMPlexSansArabic-Bold.ttf). `infer` names it `ttf`, so that answer is
/// `None` here, without the client-name fallback.
pub fn guess_extension(file: &UploadedFile) -> Option<&str> {
  match file.extension() {
    Some("ttf") => None,
    Some(extension) => Some(extension),
    None => {
      let name = file.client_extension()?;
      TEXT_EXTENSIONS.into_iter().find(|text| text.eq_ignore_ascii_case(name))
    }
  }
}

/// The client extensions that Laravel's `mimes` refuses whatever the content, unless the list holds `php`
/// (`ValidatesAttributes::shouldBlockPhpUpload`). `ALLOWED_EXTENSIONS` does not.
const PHP_EXTENSIONS: [&str; 8] = ["php", "php3", "php4", "php5", "php7", "php8", "phtml", "phar"];

/// PHP `shouldBlockPhpUpload`: `trim(strtolower($value->getClientOriginalExtension()))` is a PHP extension.
///
/// PORT NOTE: the extension is the text after the last `.` of the client name, as `pathinfo(.., PATHINFO_EXTENSION)`
/// reads it. `client_extension()` is `None` for the name `.php`, where `pathinfo` says `php`.
fn should_block_php_upload(file: &UploadedFile) -> bool {
  let extension = file.client_name().rsplit_once('.').map_or("", |(_, extension)| extension);
  PHP_EXTENSIONS.contains(&php::trim(&extension.to_ascii_lowercase()))
}

/// PHP `mimes:` over `ALLOWED_EXTENSIONS`: a client name with a PHP extension fails, then the guessed extension is in
/// the list. `infer` names a JPEG `jpg`, as `guessExtension()` did, so the `jpg`/`jpeg` merge of PHP changes nothing.
/// `infer` and `finfo` differ on text and on `ttf`: see `guess_extension`.
struct AllowedMimes;

impl ValidationRule for AllowedMimes {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    let file = field.value.and_then(|value| value.as_file());
    if file.is_some_and(should_block_php_upload) {
      return Err(mimes_failure(field));
    }
    match file.and_then(guess_extension) {
      Some(extension) if ALLOWED_EXTENSIONS.contains(&extension) => Ok(()),
      _ => Err(mimes_failure(field)),
    }
  }
}

fn mimes_failure(field: &Field<'_>) -> RuleError {
  field.reject(format!("حقل :attribute يجب أن يكون ملفاً من النوع: {}.", ALLOWED_EXTENSIONS.join(", ")))
}

/// PHP `integer`: `filter_var($value, FILTER_VALIDATE_INT)`. The same rule as in `contributor_rules.rs`.
///
/// PORT NOTE: `strict_query` runs the rules over the query text, where `min_value` reads `1.5`, `05` and `1e3` as
/// numbers and lets them through. PHP `integer` answered 422 for all three. A missing text passes.
struct Integer;

impl ValidationRule for Integer {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value {
      None => Ok(()),
      Some(value) if value.as_str().is_some_and(|value| php::filter_int(value).is_some()) => Ok(()),
      Some(_) => Err(field.reject("حقل :attribute يجب أن يكون عدداً صحيحاً.")),
    }
  }
}

// PORT STATUS
//   source:     app/Services/Admin/AssetRules.php (52 lines)
//   confidence: medium
//   todos:      2
//   notes:      ALLOWED_EXTENSIONS is a &[&str]; ListingInput is #[laravel::query] for strict_query; UploadInput and DestroyInput are #[laravel::input] with anyone; mimes is the private custom rule AllowedMimes: Laravel's PHP-upload block on the client name (pathinfo extension, php::trim), then pub fn guess_extension(&UploadedFile) -> Option<&str> in the list (infer with ttf as None as finfo had it, then the client name for txt/csv/json, TODO), which asset_upload.rs should call for `$file->extension()` (the stored extension differs for text, TODO); the private Integer rule is a copy of contributor_rules.rs; not compiled (TODO on ListingInput): a custom rule, label and invalid on a #[laravel::query] field (as contributor_rules.rs); not from verified.md: file and invalid on UploadedFile (as transit_rules.rs), field.value.and_then(|value| value.as_file()) (as support/validation/dimensions.rs), field.reject(String) (From<String> for Message, http validation/messages.rs:109), UploadedFile::extension, client_extension and client_name (http http/upload.rs:119, 125, 149), a string literal pattern on Option<&str>.
//   review:     7 fixed, 1 rejected
