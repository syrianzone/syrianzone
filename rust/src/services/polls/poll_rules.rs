//! Validation rules and vocabulary for poll candidate listings.
//!
//! The legacy leaderboard, the tier-list pages and the public API all filter
//! candidates by the same status set, and the set is not the column's set:
//! `former` is the public name for the `archived` column value. Defined once so
//! a filter cannot validate on one surface and 422 on another.
//!
//! PORT NOTE: `PollRules` has no state, so it is a module (DECISIONS.md). Each method that returns a rule array is an
//! input struct named `<Method>Input` (validation.md section 2). The GET filters (`StatusFiltersInput`,
//! `GroupListInput`, `ScoreFiltersInput`, `BallotFiltersInput`) are `#[laravel::query]`, read with `strict_query`. The
//! MCP tools validate their structs with `declared_rules()`. A helper that returns the rules of one field, or merges
//! other rule arrays, has no item: its rules are written on each field that uses it.
//!
//! PORT NOTE: no struct has `fills = Model`. PHP spreads `poll()`, `pollUpdate()`, `candidate()`,
//! `candidateUpdate()`, `group()` and `groupUpdate()` whole into `create` or `update` (PollEditor), but `timezone` and
//! `category` are `nullable` on NOT NULL columns, and an `Option<String>` does not fill a `String` column
//! (laravel-rust-database-0.1.3/src/model/write.rs:97 to 182). The editor writes the columns from the fields.
//!
//! PORT NOTE: over HTTP a `bool` field (`is_active`) also takes the text `true`, `on`, `yes`, `false`, `off` and `no`,
//! where PHP `boolean` took only true, false, 1, 0, "1" and "0" (DECISIONS.md, verified.md 10.1).
//!
//! PORT NOTE: the MCP tools decode with `serde_json::from_value` after `declared_rules()` (mcp.md A.5), which takes
//! JSON types only. `PollFiltersInput::only_active` refuses `1` and `"1"`, and `sort` of `AgentCandidateInput` and
//! `AgentCandidateChangesInput` refuses `"5"`, where PHP `boolean` and `integer` took them (mcp.md section 11).

use std::sync::LazyLock;

use indexmap::IndexMap;
use laravel::http::Request;
use laravel::validation::{DatabaseRules, Field, Rule, RuleError, Rules, Sometimes, ValidatesRequest, ValidationRule};
use regex::Regex;

/// Canonical filters: the public vocabulary.
pub const STATUSES: &[&str] = &["active", "former", "all"];

/// The stored `candidates.status` value the public calls "former".
pub const DB_STATUS_ALIAS: &str = "archived";

// PORT NOTE: `statusFilter()` returns the rules of one field. They are written on `StatusFiltersInput::status` and
// `CandidateFiltersInput::status`. The alias is accepted as an alias, never as a separate value.

/// The status filter as a request's whole rule set.
///
/// An empty `status` means the query string left it out: the handler applies its PHP default (`?? 'active'`, or
/// `?? 'all'` in `Api/V1/VotingDataController::candidates`).
// PORT NOTE: `sometimes|string` without `nullable` is a `#[default]` `String` (foundation.md section 7), so `?status=`
// is a 422 as in PHP.
#[laravel::query]
pub struct StatusFiltersInput {
  #[default]
  #[validate(
    Rule::one_of(STATUSES.iter().copied().chain([DB_STATUS_ALIAS])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: String,
}

pub fn normalize_status(status: &str) -> &str {
  if status == DB_STATUS_ALIAS { "former" } else { status }
}

/// A new poll.
#[laravel::input]
#[validate(anyone)]
pub struct PollInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    unique("polls", "slug").message("حقل :attribute مستخدم من قبل."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: String,
  // PORT NOTE: the Rust `timezone` rule is `jiff::tz::TimeZone::get` over the bundled tz database
  // (laravel-rust-http-0.1.3/src/validation/dates.rs:164). It ignores case and takes link names (`asia/damascus`,
  // `US/Pacific`), where PHP took only the exact names of `timezone_identifiers_list()`. PHP `Poll::safeTimezone`
  // reads such a stored name as UTC. No Pest test sends one.
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    timezone.message("حقل :attribute يجب أن يكون منطقة زمنية صالحة."),
    label = "المنطقة الزمنية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub timezone: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// An edit to a poll; its slug stays unique among the others.
// PORT NOTE: `pollUpdate($id)`. The `unique` rule that ignores `$id` is added by `poll_update_rules` in the hook.
#[laravel::input]
pub struct PollUpdateInput {
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<String>,
  #[validate(
    max_length(100).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    alpha_dash.message("حقل :attribute يجب أن يتكون من حروف وأرقام وشرطات وشرطات سفلية فقط."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub slug: Sometimes<String>,
  // PORT NOTE: the `timezone` rule takes more names than PHP did, see `PollInput::timezone`.
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    timezone.message("حقل :attribute يجب أن يكون منطقة زمنية صالحة."),
    label = "المنطقة الزمنية",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub timezone: Sometimes<Option<String>>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// The rules of `pollUpdate($id)` that need `$id`: `'unique:polls,slug,'.$id`.
// PORT NOTE: a hook rule runs only when every field decoded (laravel-rust-http-0.1.3/src/validation/request.rs:109).
// With a wrong type on another field (`is_active: "x"`), PHP still reported a taken slug in the same 422. Rust does not.
pub fn poll_update_rules(rules: Rules, id: Option<String>) -> Rules {
  rules.field(
    "slug",
    [Rule::unique_in::<String>("polls", "slug")
      .ignore(id)
      .message("حقل :attribute مستخدم من قبل.")],
  )
}

impl ValidatesRequest for PollUpdateInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(poll_update_rules(rules, request.route("id").map(str::to_owned)))
  }
}

/// The tiers of a ballot, best first.
pub const TIERS: &[&str] = &["S", "A", "B", "C", "D", "F"];

/// Far above any roster; it only bounds what one request can make the server read.
const MAX_TIER_ITEMS: usize = 500;

/// Schemes an image address may use: a web URL, or a path on this site (the
/// shipped portraits). Anything else with a scheme (`javascript:`, `data:`)
/// and protocol-relative addresses are refused.
// PORT NOTE: `IMAGE_URL_PATTERN` is `/^(https?:\/\/|(?!\/\/)(?![A-Za-z][A-Za-z0-9+.\-]*:))/`. Rust `regex` has no
// lookahead, so the pattern is this rule (validation.md section 4): the text starts with `http://` or `https://`, or
// it neither starts with `//` nor with a scheme.
struct ImageUrl;

static IMAGE_URL_SCHEME: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\A[A-Za-z][A-Za-z0-9+.-]*:").expect("a valid pattern"));

impl ValidationRule for ImageUrl {
  async fn validate(&self, field: &Field<'_>) -> Result<(), RuleError> {
    match field.value.and_then(|value| value.as_str()) {
      Some(value) if value.starts_with("http://") || value.starts_with("https://") => Ok(()),
      Some(value) if !value.starts_with("//") && !IMAGE_URL_SCHEME.is_match(value) => Ok(()),
      _ => Err(field.reject("The :attribute field format is invalid.")),
    }
  }
}

/// A tier-list ballot: the tiers, each a list of `{candidateId, pos}` as the
/// tier board sends it, and the device it came from.
// PORT NOTE: `tiers` is a map keyed by tier (the board sends `Record<TierKey, ..>`), in the submitted key order. Its
// item rules (`tiers.*`) are `each(..)`, and `tiers.*.*` is the item struct (validation.md section 5).
// PORT NOTE: a message of a tier (`tiers.S`, from `each(..)`) prints `:attribute` as `tiers. s`, where PHP printed the raw
// key `tiers.S` (FormatsMessages.php:302). One label cannot name every key. The item fields (`tiers.S.0.candidateId`)
// print the raw path in both apps (laravel-rust-http-0.1.3/src/validation/messages.rs:136).
#[laravel::input]
#[validate(anyone)]
pub struct BallotInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    Rule::allowed_keys(TIERS.iter().copied()).message("حقل :attribute يجب أن يكون مصفوفة."),
    each(
      list.message("حقل :attribute يجب أن يكون قائمة."),
      Rule::max_items(MAX_TIER_ITEMS).message("حقل :attribute يجب ألا يحتوي على أكثر من :max من العناصر.")
    )
    .invalid("حقل :attribute يجب أن يكون مصفوفة."),
    label = "الطبقات",
    invalid = "حقل :attribute يجب أن يكون مصفوفة."
  )]
  pub tiers: IndexMap<String, Vec<BallotInputTiersItem>>,
  #[serde(rename = "deviceId")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    min_length(8).message("حقل :attribute يجب ألا يقل عن :min حرفاً."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "معرّف الجهاز",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub device_id: String,
}

/// One `{candidateId, pos}` of a tier (`tiers.*.*`).
// PORT NOTE: an item that is not an object fails on its type with the framework's English text, where PHP printed the
// Arabic `array` message: an item struct has no `invalid` of its own.
#[laravel::input]
pub struct BallotInputTiersItem {
  #[serde(rename = "candidateId")]
  #[validate(
    required.message("حقل :attribute مطلوب."),
    uuid.message("حقل :attribute يجب أن يكون UUID صالحاً."),
    invalid = "حقل :attribute يجب أن يكون UUID صالحاً."
  )]
  pub candidate_id: String,
  #[validate(
    min_value(0).message("حقل :attribute يجب ألا يقل عن :min."),
    Rule::max_value(MAX_TIER_ITEMS).message("حقل :attribute يجب ألا يزيد على :max."),
    invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً."
  )]
  pub pos: Sometimes<Option<i64>>,
}

/// A new candidate.
#[laravel::input]
#[validate(anyone)]
pub struct CandidateInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("polls", "id").message("حقل :attribute المختار غير صالح."),
    label = "الاستطلاع",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub poll_id: String,
  #[validate(exists("candidate_groups", "id").message("حقل :attribute المختار غير صالح."), invalid = "حقل :attribute المختار غير صالح.")]
  pub candidate_group_id: Sometimes<Option<String>>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  #[validate(
    regex(r"\A@?[A-Za-z0-9_]{1,15}\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "حساب إكس",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub x_handle: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    ImageUrl.message("صيغة حقل :attribute غير صالحة."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image_url: Sometimes<Option<String>>,
  #[validate(label = "التصنيف", invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub category: Sometimes<Option<String>>,
}

/// An edit to a candidate.
#[laravel::input]
#[validate(anyone)]
pub struct CandidateUpdateInput {
  #[validate(exists("candidate_groups", "id").message("حقل :attribute المختار غير صالح."), invalid = "حقل :attribute المختار غير صالح.")]
  pub candidate_group_id: Sometimes<Option<String>>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  #[validate(
    regex(r"\A@?[A-Za-z0-9_]{1,15}\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "حساب إكس",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub x_handle: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    ImageUrl.message("صيغة حقل :attribute غير صالحة."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image_url: Sometimes<Option<String>>,
  #[validate(label = "التصنيف", invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub category: Sometimes<Option<String>>,
  #[validate(label = "الترتيب", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub sort: Sometimes<i64>,
}

// PORT NOTE: `imageUrl()` returns the rules of one field: `max_length(2048)` and `ImageUrl` on each `image_url`.

/// Archiving candidate `$id`: when the term ended, why, and who took over
/// (not the candidate itself).
// PORT NOTE: `candidateArchive($id)`, the fields of `archiveFields()`. `Rule::notIn([$id])` is added by
// `candidate_archive_rules` in the hook.
#[laravel::input]
pub struct CandidateArchiveInput {
  // PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text (DECISIONS.md).
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    label = "تاريخ انتهاء الولاية",
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub term_ended_at: Option<String>,
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "سبب الأرشفة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub archive_reason: Option<String>,
  #[validate(
    exists("candidates", "id").message("حقل :attribute المختار غير صالح."),
    label = "الخلف",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub successor_id: Option<String>,
}

/// The rules of `candidateArchive($id)` that need `$id`: `Rule::notIn([(string) $id])` on the successor.
// PORT NOTE: as in `poll_update_rules`, a wrong type on another field skips this rule, where PHP still reported it.
pub fn candidate_archive_rules(rules: Rules, id: Option<String>) -> Rules {
  rules.field("successor_id", [Rule::not_one_of(id).message("حقل :attribute المختار غير صالح.")])
}

impl ValidatesRequest for CandidateArchiveInput {
  async fn authorize(_request: &Request) -> laravel::Result<bool> {
    Ok(true)
  }

  async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
    Ok(candidate_archive_rules(rules, request.route("id").map(str::to_owned)))
  }
}

// PORT NOTE: `archiveFields($notItself)` merges rules: its three fields are repeated in `CandidateArchiveInput`,
// `AgentCandidateChangesInput` and `AgentCandidateArchiveInput`, with `not_one_of` over HTTP and `different(id)` for
// agents.

/// Listing a poll's categories.
#[laravel::query]
pub struct GroupListInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("polls", "id").message("حقل :attribute المختار غير صالح."),
    label = "الاستطلاع",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub poll_id: String,
}

/// A new category.
#[laravel::input]
#[validate(anyone)]
pub struct GroupInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("polls", "id").message("حقل :attribute المختار غير صالح."),
    label = "الاستطلاع",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub poll_id: String,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
}

/// Renaming, reordering or enabling a category.
#[laravel::input]
#[validate(anyone)]
pub struct GroupUpdateInput {
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  #[validate(label = "الترتيب", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub sort_order: Sometimes<i64>,
  #[validate(label = "حالة التفعيل", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub is_active: Sometimes<bool>,
}

/// A new order for a poll's categories.
#[laravel::input]
#[validate(anyone)]
pub struct GroupOrderInput {
  // PORT NOTE: a list. The admin client (resources/js/Domain/polls/api.ts:72) and the Pest tests send one. A keyed
  // object, which PHP `array` took (the handler calls `array_values`), is a 422 here.
  #[validate(required.message("حقل :attribute مطلوب."), label = "المجموعات", invalid = "حقل :attribute يجب أن يكون مصفوفة.")]
  pub groups: Vec<GroupOrderInputGroupsItem>,
}

/// One `{id, sort_order}` of `groups`.
#[laravel::input]
pub struct GroupOrderInputGroupsItem {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    exists("candidate_groups", "id").message("حقل :attribute المختار غير صالح."),
    label = "المجموعة",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub id: String,
  #[validate(required.message("حقل :attribute مطلوب."), label = "ترتيب المجموعة", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub sort_order: i64,
}

/// A date range over a poll's daily scores, optionally for one candidate.
// PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text that
// `VotingDataController::window` then parsed (DECISIONS.md, foundation.md section 4).
#[laravel::query]
pub struct ScoreFiltersInput {
  #[validate(date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."), label = "من", invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً.")]
  pub from: Option<String>,
  #[validate(date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."), label = "إلى", invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً.")]
  pub to: Option<String>,
  #[validate(uuid.message("حقل :attribute يجب أن يكون UUID صالحاً."), invalid = "حقل :attribute يجب أن يكون UUID صالحاً.")]
  pub candidate_id: Option<String>,
}

/// A date range over a poll's ballots.
// PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text that
// `VotingDataController::window` then parsed (DECISIONS.md, foundation.md section 4).
#[laravel::query]
pub struct BallotFiltersInput {
  #[validate(date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."), label = "من", invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً.")]
  pub from: Option<String>,
  #[validate(date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."), label = "إلى", invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً.")]
  pub to: Option<String>,
}

/// Filtering the poll list an agent reads.
#[laravel::input]
#[validate(anyone)]
pub struct PollFiltersInput {
  #[validate(label = "العناصر المفعّلة فقط", invalid = "حقل :attribute يجب أن يكون صواباً أو خطأً.")]
  pub only_active: Sometimes<bool>,
}

/// Naming one poll by its UUID or its slug.
#[laravel::input]
#[validate(anyone)]
pub struct PollRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub poll: String,
}

/// Filtering one poll's candidates: by status, category (its id or its
/// key) and a name or title search.
// PORT NOTE: `[...pollRef(), 'status' => statusFilter(), ..]`: the fields of `PollRefInput` and the status rules are
// repeated here.
#[laravel::input]
#[validate(anyone)]
pub struct CandidateFiltersInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub poll: String,
  #[validate(
    Rule::one_of(STATUSES.iter().copied().chain([DB_STATUS_ALIAS])).message("حقل :attribute المختار غير صالح."),
    label = "الحالة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub status: Sometimes<String>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub candidate_group_id: Sometimes<Option<String>>,
  #[validate(max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."), invalid = "حقل :attribute يجب أن يكون نصاً.")]
  pub group_key: Sometimes<Option<String>>,
  #[validate(
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "البحث",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub search: Sometimes<Option<String>>,
}

/// Naming one candidate.
#[laravel::input]
#[validate(anyone)]
pub struct CandidateRefInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
}

/// An agent's new candidate: the poll by UUID or slug instead of its id,
/// the candidate fields, its sort order and when its term started.
// PORT NOTE: `agentCandidate()` merges `pollRef()`, `candidate()` without `poll_id`, `agentImageUrl()`,
// `agentCategory()`, the `sort` of `candidateUpdate()` with `sometimes`, and `term()`. The fields are repeated in the
// key order of the merged PHP array.
#[laravel::input]
#[validate(anyone)]
pub struct AgentCandidateInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(128).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub poll: String,
  #[validate(exists("candidate_groups", "id").message("حقل :attribute المختار غير صالح."), invalid = "حقل :attribute المختار غير صالح.")]
  pub candidate_group_id: Option<String>,
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: String,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Option<String>,
  #[validate(
    regex(r"\A@?[A-Za-z0-9_]{1,15}\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "حساب إكس",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub x_handle: Option<String>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    ImageUrl.message("صيغة حقل :attribute غير صالحة."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image_url: Option<String>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Option<String>,
  #[validate(label = "الترتيب", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub sort: Sometimes<i64>,
  // PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text (DECISIONS.md).
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    label = "تاريخ بدء الولاية",
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub term_started_at: Option<String>,
}

/// An agent's edit of a candidate: its id, and only the fields to change,
/// term dates, reason and successor included.
// PORT NOTE: `agentCandidateChanges()` is `candidateRef()` and `PartialRules::of` over `candidateUpdate()`, `term()`
// and `archiveFields('different:id')`, with `agentImageUrl()` and `agentCategory()`. Every field but `id` is
// `Sometimes`, without `required` (src/support/validation/partial_rules.rs). The message of `different` is
// `agentMessages()`.
#[laravel::input]
#[validate(anyone)]
pub struct AgentCandidateChangesInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  #[validate(exists("candidate_groups", "id").message("حقل :attribute المختار غير صالح."), invalid = "حقل :attribute المختار غير صالح.")]
  pub candidate_group_id: Sometimes<Option<String>>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "الاسم",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub name: Sometimes<String>,
  #[validate(
    max_length(255).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "العنوان",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub title: Sometimes<Option<String>>,
  #[validate(
    regex(r"\A@?[A-Za-z0-9_]{1,15}\n?\z").message("صيغة حقل :attribute غير صالحة."),
    label = "حساب إكس",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub x_handle: Sometimes<Option<String>>,
  #[validate(
    max_length(2048).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    ImageUrl.message("صيغة حقل :attribute غير صالحة."),
    label = "رابط الصورة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub image_url: Sometimes<Option<String>>,
  #[validate(
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "التصنيف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub category: Sometimes<Option<String>>,
  #[validate(label = "الترتيب", invalid = "حقل :attribute يجب أن يكون عدداً صحيحاً.")]
  pub sort: Sometimes<i64>,
  // PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text (DECISIONS.md).
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    label = "تاريخ بدء الولاية",
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub term_started_at: Sometimes<Option<String>>,
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    label = "تاريخ انتهاء الولاية",
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub term_ended_at: Sometimes<Option<String>>,
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "سبب الأرشفة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub archive_reason: Sometimes<Option<String>>,
  #[validate(
    exists("candidates", "id").message("حقل :attribute المختار غير صالح."),
    different(id).message("A candidate cannot be their own successor."),
    label = "الخلف",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub successor_id: Sometimes<Option<String>>,
}

/// An agent archiving a candidate. `different:id` compares the successor
/// with the `id` the agent sends, so a candidate cannot succeed itself.
// PORT NOTE: `[...candidateRef(), ...archiveFields('different:id')]`, repeated here. The message of `different` is
// `agentMessages()`.
#[laravel::input]
#[validate(anyone)]
pub struct AgentCandidateArchiveInput {
  #[validate(
    required.message("حقل :attribute مطلوب."),
    max_length(64).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "المعرّف",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub id: String,
  // PORT NOTE: the Rust `date` rule takes ISO dates only, where PHP took any `strtotime` text (DECISIONS.md).
  #[validate(
    date.message("حقل :attribute يجب أن يكون تاريخاً صالحاً."),
    label = "تاريخ انتهاء الولاية",
    invalid = "حقل :attribute يجب أن يكون تاريخاً صالحاً."
  )]
  pub term_ended_at: Option<String>,
  #[validate(
    max_length(200).message("حقل :attribute يجب ألا يتجاوز :max حرفاً."),
    label = "سبب الأرشفة",
    invalid = "حقل :attribute يجب أن يكون نصاً."
  )]
  pub archive_reason: Option<String>,
  #[validate(
    exists("candidates", "id").message("حقل :attribute المختار غير صالح."),
    different(id).message("A candidate cannot be their own successor."),
    label = "الخلف",
    invalid = "حقل :attribute المختار غير صالح."
  )]
  pub successor_id: Option<String>,
}

// PORT NOTE: `agentMessages()` has no function. Its one message, `successor_id.different`, is the `.message(..)` of
// `different(id)` on `AgentCandidateChangesInput` and `AgentCandidateArchiveInput` (validation.md section 6).

// PORT NOTE: `term()`, `agentImageUrl()`, `agentCategory()` and `list()` reshape rule arrays: their rules are written
// on the fields of `AgentCandidateInput` and `AgentCandidateChangesInput`.

// PORT STATUS
//   source:     app/Services/Polls/PollRules.php (401 lines)
//   confidence: medium
//   todos:      0
//   notes:      20 input structs and 2 item structs, no fills (module doc); no probe compiles these, signatures read in the 0.1.3 source: IndexMap field with each(..).invalid (validation-macros validation/mod.rs:678), Rule::allowed_keys, max_items, max_value(usize) and one_of(chain) wrapped by Rule::custom (http validation/rules.rs:1308, 1229, 445, 308, 1437), list/uuid/timezone/alpha_dash/date/different built-ins, Rule::unique_in(..).ignore and Rule::not_one_of in a rules hook, ImageUrl.message(..) peeled by the macro; accepted differences are PORT NOTEs (bool spellings, MCP decode, timezone names, hook order, tiers.* :attribute, groups list)
//   review:     7 fixed, 6 rejected
