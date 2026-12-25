//! One test binary for every probe topic: `tests/probe/main.rs` declares a module for each topic, and the shared
//! helpers live in `support`. Cargo compiles `tests/<name>/main.rs` as the test binary `<name>`, so a new topic is a
//! new `mod` line here, not a new binary to link.

mod support;

mod auth;
mod database;
mod helpers;
mod http_core;
mod inertia;
mod mysql;
mod services;
mod validation;
