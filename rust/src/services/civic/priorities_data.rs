//! The reconstruction-priorities simulator (/priorities): the files a person
//! spreads a budget of points over, their sub-files, the reference profiles a
//! result is compared with, which sub-files depend on others, how tangled a
//! plan is, and the persona a finished plan earns.
//!
//! The content is `resources/data/priorities.json`, which the web page imports
//! too. Nothing a person chooses is stored: a result is shared as a link.
//!
//! PORT NOTE: the PHP class has no state and no test swaps it, so it is a module of free functions (DECISIONS.md).

use serde::Serialize;
use serde_json::Value;

use crate::support::facts;
use crate::support::php;

/// The PHP array of `all()`, keys in the PHP order.
///
/// PORT NOTE: `topics`, `comparisons`, `dependencies` and `complexity` are the decoded file as it is, so they are
/// `Value`s and not structs of the docblock shape: PHP passed along whatever the file holds.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PrioritiesAll {
  pub budget: i64,
  pub max_sub_files: i64,
  pub topics: Value,
  pub comparisons: Value,
  pub dependencies: Value,
  pub complexity: Value,
}

pub fn all() -> laravel::Result<PrioritiesAll> {
  let facts = facts::json("priorities")?;

  // PERF(port): PHP returned the decoded arrays. Each call here clones four subtrees of the memoised file (11 kB)
  // and walks them for whole floats, which `json_encode` printed as integers (facts.rs, PORT NOTE).
  // PORT NOTE: PHP raised an `ErrorException` (a 500) for a key that the file lacks. Each of the six reads below
  // gives 0 or `null` there (facts.rs). An empty object in one of the four parts prints `{}` where PHP printed `[]`.
  // priorities.json has every key and no empty object.
  Ok(PrioritiesAll {
    budget: php::value_to_int(&facts["budget"]),
    max_sub_files: php::value_to_int(&facts["max_sub_files"]),
    topics: php::whole_floats_as_integers(facts["topics"].clone()),
    comparisons: php::whole_floats_as_integers(facts["comparisons"].clone()),
    dependencies: php::whole_floats_as_integers(facts["dependencies"].clone()),
    complexity: php::whole_floats_as_integers(facts["complexity"].clone()),
  })
}

// PORT STATUS
//   source:     app/Services/Civic/PrioritiesData.php (42 lines)
//   confidence: high
//   todos:      0
//   notes:      a stateless class, so a module: priorities_data::all() is sync and returns laravel::Result<PrioritiesAll> (facts::json can fail), a Serialize struct with the PHP keys in order for Envelope::make; the four passed-along parts are cloned Values run through php::whole_floats_as_integers as facts.rs asks; a key that the file lacks is null here where PHP raised an ErrorException (the PORT NOTE of facts.rs); an empty object in the file would print {} where PHP printed [] (facts.rs), and priorities.json has none today.
//   review:     1 fixed, 0 rejected
