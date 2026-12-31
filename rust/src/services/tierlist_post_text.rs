//! The text of the X post that announces a change in one tierlist group.

use std::collections::HashMap;

use serde_json::Value;

use crate::support::{facts, php};

// X counts most text as one unit per character and emoji as two; mb_strlen
// matches that here because each arrow emoji is two code points. The raw
// URL also measures 32 against X's flat 23, so the check stays conservative.
const LIMIT: usize = 280;

struct Movement<'a> {
  candidate: &'a Value,
  old_rank: Option<i64>,
  distance: i64,
}

// $before and $after are one group's ordered candidate lists
// ([{id, name, title, x_handle, rank}, ...]).
// PORT NOTE: the lists stay serde_json values, as the snapshot columns of TierlistSocialState hold them. The
// Result is the one of facts::site().
pub fn make(before: &[Value], after: &[Value]) -> laravel::Result<Option<String>> {
  let movements = movements(before, after);
  let risers: Vec<&Movement> = movements
    .iter()
    .filter(|movement| movement.old_rank.is_none_or(|old_rank| rank(movement.candidate) < old_rank))
    .collect();
  let fallers: Vec<&Movement> = movements
    .iter()
    .filter(|movement| movement.old_rank.is_some_and(|old_rank| rank(movement.candidate) > old_rank))
    .collect();

  let header = "تغيّر جديد في ترتيب تقييم الحكومة السورية 📊";
  let footer = format!("صوّت الآن:\n{}/tierlist", facts::site()?["base_url"].as_str().unwrap_or_default());
  let mut lines: Vec<String> = Vec::new();

  for movement in [risers.first().copied(), fallers.first().copied()] {
    let Some(movement) = movement else {
      continue;
    };

    let line = line(movement, |line: &str| {
      let mut with_line: Vec<&str> = lines.iter().map(String::as_str).collect();
      with_line.push(line);

      compose(header, &with_line, &footer).chars().count() <= LIMIT
    });

    if let Some(line) = line {
      lines.push(line);
    }
  }

  // No nameable movement (for example a candidate left the ranking).
  // The caller publishes the new order silently instead of posting.
  if lines.is_empty() {
    return Ok(None);
  }

  let lines: Vec<&str> = lines.iter().map(String::as_str).collect();

  Ok(Some(compose(header, &lines, &footer)))
}

fn movements<'a>(before: &[Value], after: &'a [Value]) -> Vec<Movement<'a>> {
  let mut movements = Vec::new();
  let old_ranks: HashMap<String, &Value> = before.iter().map(|candidate| (id(candidate), candidate)).collect();

  for candidate in after {
    let old_rank = old_ranks.get(&id(candidate)).and_then(|old| old["rank"].as_i64());
    if old_rank == candidate["rank"].as_i64() {
      continue;
    }

    movements.push(Movement {
      candidate,
      old_rank,
      distance: match old_rank {
        None => 999,
        Some(old_rank) => (old_rank - rank(candidate)).abs(),
      },
    });
  }

  movements.sort_by(|left, right| {
    right
      .distance
      .cmp(&left.distance)
      .then_with(|| rank(left.candidate).cmp(&rank(right.candidate)))
  });

  movements
}

fn line(movement: &Movement, fits: impl Fn(&str) -> bool) -> Option<String> {
  let candidate = movement.candidate;
  let new_rank = rank(candidate);
  let old_rank = movement.old_rank;
  let name = limit(candidate["name"].as_str().unwrap_or_default(), 42);
  let title = candidate["title"]
    .as_str()
    .filter(|title| !title.is_empty())
    .map(|title| limit(title, 48));
  let handle = candidate["x_handle"]
    .as_str()
    .filter(|handle| !handle.is_empty())
    .map(|handle| format!("(@{handle})"));

  // Longest identity first; drop the title, then the handle, until it fits.
  // array_filter without a callback also drops the string "0", but only in the first two: the third is the bare name.
  let mut identities: Vec<String> = Vec::new();
  for identity in [
    implode_filtered(&[Some(&name), title.as_ref(), handle.as_ref()]),
    implode_filtered(&[Some(&name), handle.as_ref()]),
    name.clone(),
  ] {
    if !identities.contains(&identity) {
      identities.push(identity);
    }
  }

  for identity in identities {
    let line = match old_rank {
      None => format!("⬆️ دخول {identity} إلى الترتيب في المركز {new_rank}"),
      Some(old_rank) if new_rank < old_rank => format!("⬆️ صعود {identity} من المركز {old_rank} إلى المركز {new_rank}"),
      Some(old_rank) => format!("⬇️ تراجع {identity} من المركز {old_rank} إلى المركز {new_rank}"),
    };

    if fits(&line) {
      return Some(line);
    }
  }

  None
}

fn compose(header: &str, lines: &[&str], footer: &str) -> String {
  format!("{header}\n\n{}\n\n{footer}", lines.join("\n"))
}

fn limit(value: &str, length: i64) -> String {
  if value.chars().count() as i64 <= length {
    value.to_owned()
  } else {
    format!("{}...", php::rtrim(&php::mb_substr(value, 0, Some(length - 3))))
  }
}

// PORT NOTE: no PHP counterpart. `implode(' ', array_filter([..]))`.
fn implode_filtered(parts: &[Option<&String>]) -> String {
  parts
    .iter()
    .flatten()
    .filter(|part| php::truthy_str(part))
    .map(|part| part.as_str())
    .collect::<Vec<_>>()
    .join(" ")
}

// PORT NOTE: no PHP counterpart. Ranks are integers by the snapshot contract (TierlistLeaderboard::snapshot,
// SnapshotCandidate.rank: i64), so the cases below do not occur today. A new rank that is missing or not an integer
// reads as 0: PHP arithmetic gave a null the same 0, but PHP printed "" where this prints 0. An old rank that is not
// an integer reads as absent in movements(), so the candidate counts as an entry, where PHP kept the value.
fn rank(candidate: &Value) -> i64 {
  candidate["rank"].as_i64().unwrap_or(0)
}

// PORT NOTE: no PHP counterpart. The key that keyBy('id') gave the candidate: PHP array keys do not tell "1" from 1.
fn id(candidate: &Value) -> String {
  match &candidate["id"] {
    Value::String(id) => id.clone(),
    id => id.to_string(),
  }
}

// PORT STATUS
//   source:     app/Services/TierlistPostText.php (121 lines)
//   confidence: high
//   todos:      0
//   notes:      module of free fns (no constructor, no state); the caller (TierlistChangeDetector, not ported yet, so the signature is unchecked against it) is expected to call crate::services::tierlist_post_text::make(before, after)? with the two snapshot lists as &[Value] (TierlistSocialState.published_snapshot and observed_snapshot are Value); returns laravel::Result<Option<String>> because facts::site() is fallible, and laravel::Result is the only framework type used; ranks read as i64 and differ from PHP for a non-integer rank, unreachable by the snapshot contract (PORT NOTE on rank()); the third identity is the bare name, unfiltered, as in PHP; also uses php::truthy_str, php::rtrim, php::mb_substr and Option::is_none_or (Rust 1.82); not compiled yet.
//   review:     4 fixed, 0 rejected
