//! The partial-update form of a full rule set: every top-level field becomes
//! optional (`sometimes`, no `required`), and each field that is sent still
//! passes the same rules, nested ones included. MCP update tools take only the fields an agent wants to change;
//! the web form sends them all. Both validate against the one Rules class.
//!
//! PORT NOTE: no item. PHP `PartialRules::of($rules)` rewrites a rule array at run time, and the framework's `Rules`
//! has no public field listing and cannot drop a rule (laravel-rust-http-0.1.3/src/validation/mod.rs:1042). Each of
//! the 7 callers has a second input struct, named after the method that calls `PartialRules::of`: every top-level
//! field is `Sometimes<T>` (`Sometimes<Option<T>>` when PHP had `nullable`) without `required`, and the other rules
//! and the nested item structs stay as they are (validation.md section 11, verified.md 10.5).
//!
//! PORT NOTE: PHP removes only the exact strings `required` and `sometimes` from a top-level field. Every other rule of
//! the field stays in the second struct: `required_with`, `required_if` and the like, rule objects (`Rule::in`,
//! `Rule::unique`, `Rule::requiredIf`) and closures. A key with a dot (`faqs.*.q`) keeps its rule unchanged, its
//! `required` and `required_with:faqs` included. Today no caller has a conditional required rule on a top-level field:
//! the only ones are `faqs.*.q` and `faqs.*.a` of GovAppRules, which are nested.

// PORT STATUS
//   source:     app/Support/Validation/PartialRules.php (39 lines)
//   confidence: medium
//   todos:      0
//   notes:      doc and PORT NOTE only, by validation.md section 11; callers (GovAppRules, PhonebookRules, CompassRules, GuessWhoRules, SyOfficialRules, PollRules) write a Sometimes<T> struct; medium until the units of the 7 call sites are reviewed against the second PORT NOTE
//   review:     1 fixed, 0 rejected
