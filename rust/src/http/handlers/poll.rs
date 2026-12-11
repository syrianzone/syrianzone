//! PORT NOTE: of the four constructor properties only `$this->editor` holds a service: `PollEditor` is a
//! `#[singleton]` struct, taken as an `Inject<PollEditor>` argument by the handlers that write (core.md section 5).
//! `TierlistLeaderboard`, `PollDirectory` and `PollRules` have no state, so they are the modules
//! `tierlist_leaderboard`, `poll_directory` and `poll_rules` (DECISIONS.md, Structure). `VotingService`, a method
//! argument of `submit`, is the module `voting_service`.
//!
//! PORT NOTE: `$request->user()` is `sanctum::optional_user` (auth.md section 5.1): `can_view_inactive` runs on the web
//! pages and on the `api_user` routes, and `Auth<User>` answers a stateless guest on `/api` with a 500.

use laravel::db::Builder;
use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use laravel::str::Uuid;
use laravel::time::tz::TimeZone;
use laravel::validation::Sometimes;
use serde_json::{Value, json};

use crate::http::responses::cached_json;
use crate::http::responses::envelope::Envelope;
use crate::models::candidate::Candidate;
use crate::models::candidate_group::CandidateGroup;
use crate::models::poll::Poll;
use crate::services::polls::poll_directory;
use crate::services::polls::poll_editor::{PollAttributes, PollEditor};
use crate::services::polls::poll_rules::{self, BallotInput, PollInput, PollUpdateInput, StatusFiltersInput};
use crate::services::{tierlist_leaderboard, voting_service};
use crate::support::auth::actor::Actor;
use crate::support::auth::sanctum;
use crate::support::permissions::permission_catalogue;
use crate::support::php;
use crate::support::seo::seo_meta;
use crate::support::validation::strict_query::strict_query;

/// `$request->boolean('include_archived')` of `render_show` and `show`.
///
/// PORT NOTE: a missing or unknown value is `false`, as PHP `filter_var(.., FILTER_VALIDATE_BOOLEAN)` gave. The
/// framework reads `1`, `true`, `on`, `yes` and their `false` forms in lower case only
/// (laravel-rust-http-0.1.3/src/validation/presence.rs:168), where PHP ignored the case: `?include_archived=TRUE` is
/// `false` here and `true` in PHP.
// TODO(port): `#[default]` on a `bool` field of a `#[laravel::query]` struct is validation.md section 9, not
// verified.md (10.7 has `#[default]` on a `Vec` and `#[default = 10]` on a `u32`).
#[laravel::query]
pub struct ShowQuery {
  #[default]
  pub include_archived: bool,
}

pub async fn render_index(request: Request) -> laravel::Result<Page> {
  // Mirror the JSON index(): inactive polls are only visible to admins,
  // never rendered to guests.
  let polls = poll_directory::list(can_view_inactive(&request).await?).await?;

  Ok(inertia::render("Polls/Index", props! { polls }))
}

/// Whether the caller may see polls that are not currently running.
///
/// Used by render_index() to decide between every poll and the active-only
/// set, and by every read of one poll: a poll that is not running is not
/// found for anyone else. Seeing a deactivated poll is a moderation view, so it is gated on
/// polls.edit rather than on a role, which meant a capability-only staff
/// account was shown a polls tab and then an active-only list.
///
/// This governs the *poll* list, in both render_index() and index(). It says
/// nothing about *candidates*: show() filters archived candidates on its own
/// `include_archived` flag, and deliberately does not consult this. Archived
/// candidates are already public (the guest-accessible
/// /api/polls/{slug}/leaderboard?status=former returns exactly the same rows),
/// so that flag is a rendering convenience, not a moderation boundary, and
/// gating it here would hide nothing.
// PORT NOTE: async and fallible, because reading the user is (auth.md section 5.1).
async fn can_view_inactive(request: &Request) -> laravel::Result<bool> {
  let user = sanctum::optional_user(request).await?;

  Ok(user.is_some_and(|user| user.has_permission(permission_catalogue::POLLS_EDIT)))
}

pub async fn render_show(Params(slug): Params<String>, Query(query): Query<ShowQuery>, request: Request) -> laravel::Result<Page> {
  let poll = poll_directory::find_readable_or_fail(&slug, can_view_inactive(&request).await?).await?;
  seo_meta::remember(&request, "poll", Some(&poll));
  let today = laravel::now().in_tz(&poll.safe_timezone())?.start_of_day()?;

  let groups = poll.groups().scope(Poll::groups_order).get().await?;

  let candidates: Vec<Value> = public_candidates(&poll, query.include_archived, Some(groups.as_slice()))
    .await?
    .get()
    .await?
    .into_iter()
    .map(|c| {
      json!({
        "id": c.id,
        "name": c.name,
        "title": c.title,
        "imageUrl": c.image_url.as_deref().filter(|url| php::truthy_str(url)),
        "originalUrl": c.image_url.as_deref().filter(|url| php::truthy_str(url)),
        "category": c.category,
        "candidate_group_id": c.candidate_group_id,
      })
    })
    .collect();

  Ok(inertia::render(
    "Polls/Show",
    props! {
      poll,
      candidates,
      groups => groups.iter().filter(|group| group.is_active).collect::<Vec<_>>(),
      voteDay => php::to_iso8601_string(&today),
    },
  ))
}

pub async fn render_leaderboard(Params(slug): Params<String>, request: Request) -> laravel::Result<Page> {
  // A bad `status` is an `InvalidInput`: a browser with a session is sent back with the errors, as PHP did, and a JSON
  // request gets the 422 (laravel-rust-http-0.1.3/src/validation/invalid_input.rs:157).
  let validated: StatusFiltersInput = strict_query(&request).await?;
  let poll = poll_directory::find_readable_or_fail(&slug, can_view_inactive(&request).await?).await?;
  seo_meta::remember(&request, "poll", Some(&poll));
  // An empty `status` is a missing key: `$validated['status'] ?? 'active'` (poll_rules::StatusFiltersInput).
  let status = poll_rules::normalize_status(if validated.status.is_empty() {
    "active"
  } else {
    validated.status.as_str()
  });

  Ok(inertia::render("Polls/Leaderboard", leaderboard_payload(&poll, status).await?))
}

/// The core poll's pages, like every poll's, are not found while it is not running.
async fn ensure_readable(request: &Request, poll: &Poll) -> laravel::Result<()> {
  if !poll.is_active && !can_view_inactive(request).await? {
    laravel::abort!(404);
  }

  Ok(())
}

pub async fn render_tier_list(request: Request) -> laravel::Result<Page> {
  let poll = poll_directory::core_or_fail().await?;
  ensure_readable(&request, &poll).await?;
  let today = laravel::now().in_tz(&poll.safe_timezone())?.start_of_day()?;

  let groups = poll.groups().scope(Poll::groups_order).get().await?;

  let candidates: Vec<Value> = public_candidates(&poll, false, Some(groups.as_slice()))
    .await?
    .get()
    .await?
    .into_iter()
    .map(|c| {
      json!({
        "id": c.id,
        "name": c.name,
        "title": c.title,
        "imageUrl": c.image_url.as_deref().filter(|url| php::truthy_str(url)),
        "originalUrl": c.image_url.as_deref().filter(|url| php::truthy_str(url)),
        "category": c.category,
        "candidate_group_id": c.candidate_group_id,
      })
    })
    .collect();

  Ok(inertia::render(
    "TierList/Index",
    props! {
      poll,
      candidates,
      groups => groups.iter().filter(|group| group.is_active).collect::<Vec<_>>(),
      voteDay => php::to_iso8601_string(&today),
    },
  ))
}

/// The candidates a guest may see and rank: archived ones are included on
/// request, but anyone in a disabled category never is. A disabled
/// category is not published, so neither is its roster.
// PORT NOTE: PHP defaulted `$includeArchived` to false and `$groups` to null. Rust has no default argument, and every
// caller passes both. The query is async because the branch without `groups` reads the disabled ids.
async fn public_candidates(poll: &Poll, include_archived: bool, groups: Option<&[CandidateGroup]>) -> laravel::Result<Builder<Candidate>> {
  let mut query = poll.candidates().order_by(Candidate::sort);

  if !include_archived {
    query = query.filter(Candidate::status.eq("active"));
  }

  // Callers that also render the category list pass the groups they
  // already loaded, so the roster costs one groups query, not two.
  let disabled_group_ids: Vec<String> = match groups {
    Some(groups) => groups.iter().filter(|group| !group.is_active).map(|group| group.id.clone()).collect(),
    None => {
      poll
        .groups()
        .filter(CandidateGroup::scope_disabled())
        .scope(Poll::groups_order)
        .pluck(CandidateGroup::id)
        .await?
    }
  };

  Ok(query.scope(|query| Candidate::scope_outside_disabled_groups(query, &disabled_group_ids)))
}

pub async fn render_tier_list_leaderboard(request: Request) -> laravel::Result<Page> {
  let validated: StatusFiltersInput = strict_query(&request).await?;
  let poll = poll_directory::core_or_fail().await?;
  ensure_readable(&request, &poll).await?;
  let status = poll_rules::normalize_status(if validated.status.is_empty() {
    "active"
  } else {
    validated.status.as_str()
  });

  Ok(inertia::render("TierList/Leaderboard", leaderboard_payload(&poll, status).await?))
}

pub async fn store(editor: Inject<PollEditor>, request: Request) -> laravel::Result<Envelope> {
  let data: PollInput = request.validate().await?;

  // PORT NOTE: the validated array is the `PollAttributes` struct. `title` and `slug` are required, so present. A
  // `timezone` or an `is_active` that the request left out stays `Missing`, as PHP left the key out of `$data`.
  let data = PollAttributes {
    slug: Sometimes::Present(data.slug),
    title: Sometimes::Present(data.title),
    timezone: data.timezone,
    is_active: data.is_active,
  };

  Ok(Envelope::make(editor.create_poll(&Actor::from_request(&request).await?, data).await?).status(201))
}

pub async fn update(Params(id): Params<Uuid>, editor: Inject<PollEditor>, request: Request) -> laravel::Result<Envelope> {
  // PORT NOTE: the route's `whereUuid('id')` is the `Uuid` type (DECISIONS.md, Database). PHP gave one `$id` to
  // `findOrFail` and to the `unique` rule that ignores it. That rule reads the segment as the route gave it
  // (`PollUpdateInput::rules`), so the find takes the same text and not `id.to_string()`: an upper-case id finds and
  // ignores the same row on MySQL and neither on SQLite, and an id without hyphens finds no row (404), as in PHP.
  let id = request.route("id").map_or_else(|| id.to_string(), str::to_owned);
  let poll = poll_directory::find_or_fail(&id).await?;
  let validated: PollUpdateInput = request.validate().await?;
  let validated = PollAttributes {
    slug: validated.slug,
    title: validated.title,
    timezone: validated.timezone,
    is_active: validated.is_active,
  };

  // Renaming the core poll away is refused inside (it backs /tierlist).
  Ok(Envelope::make(
    editor.update_poll(&Actor::from_request(&request).await?, poll, validated).await?,
  ))
}

pub async fn destroy(Params(id): Params<Uuid>, editor: Inject<PollEditor>, request: Request) -> laravel::Result<Envelope> {
  // Deleting the core poll is refused inside (it backs /tierlist).
  editor
    .delete_poll(
      &Actor::from_request(&request).await?,
      poll_directory::find_or_fail(&id.to_string()).await?,
    )
    .await?;

  Ok(Envelope::make(Value::Null))
}

pub async fn show(Params(id_or_slug): Params<String>, Query(query): Query<ShowQuery>, request: Request) -> laravel::Result<Envelope> {
  // The dashboard editor reads this endpoint and must still see disabled
  // categories (it is how they get re-enabled), so a polls editor gets the
  // full roster. Everyone else gets what the public pages show: published
  // categories only, and no candidate from a disabled one.
  let is_editor = can_view_inactive(&request).await?;

  let poll = poll_directory::find_readable_or_fail(&id_or_slug, is_editor).await?;
  let today = laravel::now().in_tz(&poll.safe_timezone())?.start_of_day()?;

  let groups = poll.groups().scope(Poll::groups_order).get().await?;

  let mut candidates_query = if is_editor {
    poll.candidates().order_by(Candidate::sort)
  } else {
    public_candidates(&poll, query.include_archived, Some(groups.as_slice())).await?
  };

  if is_editor && !query.include_archived {
    candidates_query = candidates_query.filter(Candidate::status.eq("active"));
  }

  // The poll is `data`; its categories and candidates are `included`, and
  // today's scores and the vote day the board counts toward are `meta`.
  let groups: Vec<&CandidateGroup> = if is_editor {
    groups.iter().collect()
  } else {
    groups.iter().filter(|group| group.is_active).collect()
  };
  let candidates = candidates_query.get().await?;
  // PORT NOTE: PHP bound the Carbon day as its wall clock text in the poll's time zone. `scores_on` takes the
  // `Timestamp` whose UTC text is that wall clock, the `vote_day` that `voting_service::submit` stores.
  let day = today.datetime().to_zoned_datetime(TimeZone::UTC)?.timestamp();
  let today_scores = poll_directory::scores_on(&poll, day).await?;

  Ok(
    Envelope::make(&poll)
      .included(json!({
        "groups": groups,
        "candidates": candidates,
      }))
      .meta(json!({
        "today_scores": today_scores,
        "vote_day": php::to_iso8601_string(&today),
      })),
  )
}

pub async fn leaderboard(Params(slug): Params<String>, request: Request) -> laravel::Result<Response> {
  // Resolve by UUID or slug (matches show()); canonical vocabulary is
  // active | former | all, with 'archived' accepted as an alias of
  // 'former'. Anything else is a 422, not a silent fallback to 'active'.
  let validated: StatusFiltersInput = strict_query(&request).await?;
  let poll = poll_directory::find_readable_or_fail(&slug, can_view_inactive(&request).await?).await?;
  let status = poll_rules::normalize_status(if validated.status.is_empty() {
    "active"
  } else {
    validated.status.as_str()
  });
  let results = leaderboard_payload(&poll, status).await?;

  let response = Envelope::make(results);

  // Only an editor reads a poll that is not running: a shared cache must
  // not hand their copy to the next guest.
  if !poll.is_active {
    // `setPrivate()` alone: Symfony sends `Cache-Control: private` (core.md section 7).
    return Ok(response.into_response().with_header("cache-control", "private"));
  }

  // generated_at is part of the cached payload, so the ETag is stable
  // for the cache TTL and a second viewer within 60s gets a 304.
  // PORT NOTE: `setEtag(sha1(getContent()))`, `setPublic()`, `setMaxAge(60)`, `setSharedMaxAge(60)` and
  // `isNotModified($request)` are the body of `CachedJson::share` with 60, so this is `cached_json::share`. Both PHP
  // branches after `isNotModified` returned the same response.
  cached_json::share(&request, response, 60)
}

/// The leaderboard both pages and the API serve (see
/// tierlist_leaderboard::public_payload(), which caches it).
async fn leaderboard_payload(poll: &Poll, status: &str) -> laravel::Result<Value> {
  tierlist_leaderboard::public_payload(poll, status).await
}

// PORT NOTE: `#[BodyParameter('tiers', ..)]` is a Scramble attribute. Scramble is not ported (DECISIONS.md, Tests).
pub async fn submit(Params(id_or_slug): Params<String>, request: Request) -> laravel::Result<Envelope> {
  let data: BallotInput = request.validate().await?;

  let poll = poll_directory::find_or_fail_by_id_or_slug(&id_or_slug).await?;
  let user = sanctum::optional_user(&request).await?;

  // One ballot a day per account when signed in; otherwise per device.
  // The account key is keyed with the app secret: a guest picks its
  // deviceId freely, so a plain hash of `user:<id>` could be forged to
  // take an account's ballot for the day.
  let voter_key = match &user {
    Some(user) => {
      // `(string) config('app.key')`: the raw text with its `base64:` prefix (DECISIONS.md, Code that needs care).
      let config = laravel::config();
      php::hmac_sha256_hex(config.app.key.as_deref().unwrap_or_default(), &format!("poll-voter:user:{}", user.id))
    }
    None => php::sha256_hex(&data.device_id),
  };
  // PORT NOTE: `$request->ip() ?: 'unknown'`. Where PHP had no address, `request.ip()` is `0.0.0.0`. The text is the
  // canonical form of the address (an IPv4-mapped IPv6 address prints as IPv4), where PHP hashed the text of
  // `REMOTE_ADDR` or of the proxy header as given: on the cutover day a PHP ballot and a Rust ballot of one IPv6
  // client can carry different `ip_hash` values, which the daily address cap counts apart.
  let ip = request.ip();
  let ip = if ip.is_unspecified() { "unknown".to_owned() } else { ip.to_string() };
  // PORT NOTE: `request.header(..)` is `None` for a value with a byte outside visible ASCII, where PHP returned the
  // text, so the bytes are read. A byte sequence that is not UTF-8 becomes U+FFFD.
  let user_agent = request.headers().get("user-agent").map(|value| String::from_utf8_lossy(value.as_bytes()));
  voting_service::submit(
    &poll,
    &data.tiers,
    &voter_key,
    &php::sha256_hex(ip),
    user_agent.as_deref(),
    user.is_some(),
  )
  .await?;

  Ok(Envelope::make(Value::Null))
}

// PORT STATUS
//   source:     app/Http/Controllers/PollController.php (294 lines)
//   confidence: medium
//   todos:      1
//   notes:      module of 11 handlers in PHP order; PollEditor is Inject<PollEditor>, the other services are modules; $request->user() is sanctum::optional_user everywhere (web and api_user routes); render_* return laravel::Result<Page> (props! with poll/candidates shorthand, Polls/Leaderboard and TierList/Leaderboard take the Value of tierlist_leaderboard::public_payload); include_archived is Query<ShowQuery> with a #[default] bool (TODO); status filters are strict_query::<StatusFiltersInput> with "" read as the missing key; store/update/submit validate with request.validate() (verified.md 10.4) and map PollInput/PollUpdateInput onto poll_editor::PollAttributes; update/destroy take Params<Uuid> for whereUuid (DECISIONS.md, Database; a value that does not parse is a 404, http routing/params.rs:69); ROUTES: update and destroy must name their parameter {id} (PHP /{id}), because PollUpdateInput::rules reads request.route("id") for the unique ignore and update finds the poll by that same text (PORT NOTE); groups reads apply Poll::groups_order; show passes scores_on the Timestamp whose UTC text is the local midnight (the voting_service convention, PORT NOTE); leaderboard is cached_json::share(.., 60) for an active poll and cache-control: private otherwise (with_header replaces, http/into_response.rs:109); submit hashes "unknown" for an unspecified ip and reads User-Agent as bytes (request.headers() as cached_json.rs); not from verified.md: poll.groups().scope(..).get() and .pluck(), and Builder::scope with a closure (as tierlist_leaderboard.rs:240, database db/builder.rs:703), inertia::render with a Value payload (IntoProps for any Serialize, inertia-laravel-rust props/mod.rs:167), jiff in_tz/start_of_day/to_zoned_datetime (as voting_service.rs)
//   review:     5 fixed, 5 rejected
