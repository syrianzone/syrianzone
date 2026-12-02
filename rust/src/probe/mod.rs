//! Probes of Laravel Rust 0.1.3. Each module mirrors a pattern the PHP app uses, and `tests/probe` asserts what it
//! does. `porting/verified.md` is the cookbook written from these files.

pub mod auth;
pub mod config;
pub mod console;
pub mod database;
pub mod errors;
pub mod http;
pub mod inertia;
pub mod measures;
pub mod middleware;
pub mod models;
pub mod routes;
pub mod services;
pub mod validation;
