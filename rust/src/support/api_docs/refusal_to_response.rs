//! PORT NOTE: Scramble extension, documentation only; not ported (mcp.md section 10).

// PORT STATUS
//   source:     app/Support/ApiDocs/RefusalToResponse.php (47 lines)
//   confidence: high
//   todos:      0
//   notes:      no code by decision (DECISIONS.md, Tests): Scramble is a dev package and docs/reference/openapi.json stays frozen; the statuses that it documented are the `status` of crate::exceptions::domain_action_exception::DomainActionException, which each subclass module sets from its httpStatus() and the one renderer in app.rs answers; the twin of tests/Feature/Tooling/RefusalDocsTest.php is rust/tests/tooling/refusal_docs.rs
//   review:     1 fixed, 0 rejected
