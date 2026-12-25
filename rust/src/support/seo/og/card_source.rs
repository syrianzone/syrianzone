//! A kind of record that has a share card of its own, drawn on demand.
//!
//! Implemented by the PreviewResolver of that record type, so the text of a
//! preview and its image are built from the same lookup and cannot disagree.
//!
//! PORT NOTE: no item. PHP never injects the interface, and most resolvers are modules of free functions, which cannot
//! implement a trait (inertia.md section 6, core.md section 10). Those rows are the rule for this interface and win over
//! the general `interface X` row of php-to-rust.md section 12, which calls it a trait. The contract is the three
//! functions that each card source resolver writes. On a `#[singleton]` struct `card` takes `&self` first, and the
//! other two stay associated functions without `self`, as they were static in PHP:
//!
//! - `pub fn card_type() -> &'static str`: the type segment of the card URL, `/og/r/{type}/{key}.png`.
//! - `pub fn fallback_card() -> &'static str`: the fixed-page card served when a record is unknown or drawing fails.
//! - `pub async fn card(key: &str) -> laravel::Result<Option<RecordCard>>`: the card of one record, or `None` when it
//!   does not exist or is not public. `RecordCard` is `crate::support::seo::og::record_card::RecordCard`.
//!
//! `previews::Resolver` (wave 14) dispatches to them, and its `card_type` and `fallback_card` give `None` for a
//! resolver that is not a card source.

// PORT STATUS
//   source:     app/Support/Seo/Og/CardSource.php (21 lines)
//   confidence: high
//   todos:      0
//   notes:      no code by decision (inertia.md section 6 and core.md section 10 win over the trait row of php-to-rust.md section 12), the same shape as preview/preview_resolver.rs: the file holds the interface's doc comments and its contract as a PORT NOTE; the three signatures match inertia.md section 6 and record_card::RecordCard exists
//   review:     1 fixed, 0 rejected
