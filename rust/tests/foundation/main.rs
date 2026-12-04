//! The tests of the shared support files (`src/support`) that need the application or a database. The pure
//! functions have unit tests next to their code. The handlers and the model that these tests call are in
//! `src/probe/measures.rs`.

mod auth;
mod dimensions;
mod eloquent;
mod http;
mod mcp;
mod pagination;
mod php;
mod pilot_routes;
mod strict_query;
