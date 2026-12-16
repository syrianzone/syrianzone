//! Describes one kind of database-backed page (a promise, a poll, a place...).
//!
//! This is the one place a record type's title, description, canonical URL and
//! share card are decided. To give a new kind of page its own link preview,
//! write a resolver and add it to Previews::RESOLVERS.
//!
//! The preview for this request, or null when the request is not one of this
//! resolver's pages or the record does not exist or is not public. `path` is the
//! request path, with a leading slash.
//!
//! PORT NOTE: no item. PHP never injects the interface: in app/ the name is only in `implements PreviewResolver`, its
//! `use` lines and a comment of SeoMeta.php, and `Previews::RESOLVERS` lists the classes. Most resolvers are modules of
//! free functions, which cannot implement a trait (inertia.md section 6). The contract is the signature that each
//! resolver writes, with `&self` first on a `#[singleton]` struct:
//! `pub async fn resolve(request: &SeoRequest, path: &str) -> laravel::Result<Option<Preview>>`, where `SeoRequest` is
//! `crate::support::seo::seo_meta::SeoRequest` and `Preview` is `crate::support::seo::preview::preview::Preview`.
//! `crate::support::seo::preview::previews::Resolver` is the `enum` that dispatches to them. Its `resolve` calls all 24
//! resolvers, the free functions and the `&self` methods, so the compiler checks each signature there and nowhere else.

// PORT STATUS
//   source:     app/Support/Seo/Preview/PreviewResolver.php (23 lines)
//   confidence: high
//   todos:      0
//   notes:      no code by decision (inertia.md section 6): the file holds the interface's doc comment and its contract as a PORT NOTE; `SeoRequest` in place of PHP `Request` is deliberate (inertia.md section 6); the match of `previews::Resolver::resolve` calls all 24 resolvers in both forms (free function, and `&self` on the seven `#[singleton]` structs), and it is the only check of a resolver's signature
//   review:     3 fixed, 0 rejected
