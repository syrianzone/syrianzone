//! Single source of truth for the Government CVs (`السير الذاتية للمسؤولين`)
//! vocabularies, reading `resources/data/govtcvs.json` via `facts::json("govtcvs")`.
//!
//! PORT NOTE: every function returns `laravel::Result`, because `facts::json` can fail where PHP threw. A PHP array
//! from the file is a `&'static serde_json::Value`, borrowed from the memo of `facts`. A keyed PHP array is an
//! `IndexMap`, which keeps the order of the file.
//!
//! PORT NOTE: PHP raised an `ErrorException` for an entry without a `key` (`tier_ranks`) or without a `key` or a
//! `label` (`office_status_card_states`). Indexing a `Value` gives `null` there, and the cast makes it `""`, as the
//! PORT NOTE at the top of support/facts.rs says. Every entry of the file has both.

use indexmap::IndexMap;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

pub fn all() -> laravel::Result<&'static Value> {
  let data = facts::json("govtcvs")?;

  Ok(data)
}

pub fn cutoff_date() -> laravel::Result<String> {
  Ok(match all()?.get("cutoff_date") {
    None | Some(Value::Null) => "2024-12-08".to_owned(),
    Some(cutoff_date) => php::value_to_string(cutoff_date),
  })
}

/// One vocabulary's entries, in display order. Every entry has a `key` and
/// an Arabic `label`; the presentation hints are optional.
pub fn list(name: &str) -> laravel::Result<Vec<&'static Value>> {
  // PORT NOTE: what a PHP `foreach` over `self::all()[$name] ?? []` visits: the items of a list, or the values of a
  // map. Every vocabulary of the file is a list.
  let items = match all()?.get(name) {
    Some(Value::Array(items)) => items.iter().collect(),
    Some(Value::Object(items)) => items.values().collect(),
    _ => Vec::new(),
  };

  Ok(items)
}

pub fn keys(name: &str) -> laravel::Result<Vec<String>> {
  Ok(
    list(name)?
      .into_iter()
      .filter_map(|entry| entry.get("key"))
      .map(php::value_to_string)
      .collect(),
  )
}

pub fn labels(name: &str) -> laravel::Result<IndexMap<String, String>> {
  let mut labels = IndexMap::new();
  for entry in list(name)? {
    let Some(label) = entry.get("label") else {
      continue;
    };
    // PORT NOTE: `array_column` gives an entry without a `key` the next integer index. Every entry of the file has a
    // `key`, so the port leaves such an entry out.
    // PORT NOTE: `array_column` kept a null `label` as null, and `label()` then fell back to the key (`??`). A null
    // `label` is `""` here, also in `label()`. No entry of the file has a null `label`.
    let Some(key) = entry.get("key") else {
      continue;
    };
    labels.insert(php::value_to_string(key), php::value_to_string(label));
  }

  Ok(labels)
}

pub fn label(name: &str, key: Option<&str>) -> laravel::Result<Option<String>> {
  let Some(key) = key.filter(|key| !key.is_empty()) else {
    return Ok(None);
  };

  Ok(Some(labels(name)?.get(key).cloned().unwrap_or_else(|| key.to_owned())))
}

pub fn item(name: &str, key: Option<&str>) -> laravel::Result<Option<&'static Value>> {
  let Some(key) = key.filter(|key| !key.is_empty()) else {
    return Ok(None);
  };

  for entry in list(name)? {
    if entry.get("key").and_then(Value::as_str) == Some(key) {
      return Ok(Some(entry));
    }
  }

  Ok(None)
}

pub fn office_statuses() -> laravel::Result<Vec<String>> {
  keys("office_statuses")
}

pub fn tiers() -> laravel::Result<Vec<String>> {
  keys("tiers")
}

/// Numeric priority rank per tier (lower = higher seniority).
pub fn tier_ranks() -> laravel::Result<IndexMap<String, i64>> {
  let mut ranks = IndexMap::new();
  for (index, tier) in list("tiers")?.into_iter().enumerate() {
    let rank = match tier.get("rank") {
      None | Some(Value::Null) => index as i64 + 1,
      Some(rank) => php::value_to_int(rank),
    };
    ranks.insert(php::value_to_string(&tier["key"]), rank);
  }

  Ok(ranks)
}

pub fn tier_rank(tier: Option<&str>) -> laravel::Result<i64> {
  let Some(tier) = tier else {
    return Ok(999);
  };

  Ok(tier_ranks()?.get(tier).copied().unwrap_or(999))
}

pub fn government_phases() -> laravel::Result<Vec<String>> {
  keys("government_phases")
}

pub fn tenure_statuses() -> laravel::Result<Vec<String>> {
  keys("tenure_statuses")
}

pub fn end_reasons() -> laravel::Result<Vec<String>> {
  keys("end_reasons")
}

pub fn cv_sections() -> laravel::Result<Vec<String>> {
  keys("cv_sections")
}

pub fn cv_completeness() -> laravel::Result<Vec<String>> {
  keys("cv_completeness")
}

pub fn evidence_types() -> laravel::Result<Vec<String>> {
  keys("evidence_types")
}

pub fn publish_statuses() -> laravel::Result<Vec<String>> {
  keys("publish_statuses")
}

pub fn verification_levels() -> laravel::Result<Vec<String>> {
  keys("verification_levels")
}

pub fn alias_types() -> laravel::Result<Vec<String>> {
  keys("alias_types")
}

pub fn date_precisions() -> laravel::Result<Vec<String>> {
  let keys = keys("date_precisions")?;

  Ok(if !keys.is_empty() {
    keys
  } else {
    ["exact", "month", "year", "first_seen", "inferred_successor"].map(String::from).to_vec()
  })
}

pub fn slot_statuses() -> laravel::Result<Vec<String>> {
  let keys = keys("slot_statuses")?;

  Ok(if !keys.is_empty() {
    keys
  } else {
    ["active", "merged", "abolished"].map(String::from).to_vec()
  })
}

/// Map of office_status => [label, card_tone, glyph] for OG preview cards.
pub fn office_status_card_states() -> laravel::Result<IndexMap<String, [String; 3]>> {
  let mut out = IndexMap::new();
  for entry in list("office_statuses")? {
    out.insert(
      php::value_to_string(&entry["key"]),
      [
        php::value_to_string(&entry["label"]),
        match entry.get("card_tone") {
          None | Some(Value::Null) => "primary".to_owned(),
          Some(card_tone) => php::value_to_string(card_tone),
        },
        match entry.get("glyph") {
          None | Some(Value::Null) => "BadgeCheck".to_owned(),
          Some(glyph) => php::value_to_string(glyph),
        },
      ],
    );
  }

  Ok(out)
}

// PORT STATUS
//   source:     app/Services/GovtCvs/GovtCvVocabulary.php (210 lines)
//   confidence: high
//   todos:      0
//   notes:      every function is sync and returns laravel::Result (facts::json can fail); list and item give &'static Value entries, keys a Vec<String>, labels and tier_ranks an IndexMap, office_status_card_states an IndexMap<String, [String; 3]>; label and item take Option<&str>; a caller with Rule::in(GovtCvVocabulary::tiers()) needs the Vec inside a rules hook or after a ?; a missing key or label and a null label give "" where PHP threw or fell back to the key (PORT NOTEs)
//   review:     4 fixed, 0 rejected
