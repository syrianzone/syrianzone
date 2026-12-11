//! Static reference catalogue of public Syrian Zone civic modules.

use serde_json::{Value, json};

use crate::mcp::server::Resource;
use crate::mcp::tool::Args;
use crate::support::agents::agent_context::AgentContext;
use crate::support::facts;
use crate::support::php::{JsonFlags, json_encode};

// TODO(port): calls crate::mcp::server::Resource, not ported yet (wave 6, unit shared-mcp-server). The fields and the
// type of `handle` are those of mcp.md A.3 and section 6. Not compiled: the coercion of the closure to the `fn` type
// of `handle` (mcp.md gotcha 8), and that the future of `handle` is `Send` as `BoxFut` needs.
pub fn resource() -> Resource {
  Resource {
    name: "civic-modules-catalog",
    title: "Syrian Zone Civic Modules Catalog",
    description: concat!(
      "Directory of public Syrian Zone civic modules, routes, Arabic/English titles, and descriptions. ",
      "Use this resource to discover which civic datasets and pages exist on Syrian Zone."
    ),
    uri: "syrianzone://catalog/modules",
    mime_type: "text/plain",
    handle: |args, context| Box::pin(handle(args, context)),
  }
}

async fn handle(_args: Args, _context: AgentContext) -> laravel::Result<String> {
  let site_modules = facts::site_modules()?;
  // PORT NOTE: PHP types the closure argument as `array`, so a module that is not an array was a TypeError. Here
  // such a module prints six nulls. Every entry of `site-modules.json` is a map.
  let module = |module: &Value| {
    json!({
      "id": first(module, &["id"]),
      "href": first(module, &["href"]),
      "label_ar": first(module, &["title", "label", "label_ar"]),
      "label_en": first(module, &["label_en"]),
      "description_ar": first(module, &["description", "description_ar"]),
      "category": first(module, &["group", "category"]),
    })
  };
  let modules: Vec<Value> = match site_modules.get("modules") {
    Some(Value::Array(items)) => items.iter().map(module).collect(),
    Some(Value::Object(items)) => items.values().map(module).collect(),
    // PORT NOTE: PHP `?? []` gives the empty list for a missing or null `modules` only. A string, number or bool was
    // a TypeError of `array_map`. Here it is an empty catalogue. `modules` of `site-modules.json` is a list.
    _ => Vec::new(),
  };

  let base_url = match first(facts::site()?, &["base_url"]) {
    Value::Null => json!("https://syrian.zone"),
    base_url => base_url,
  };
  let payload = json!({
    "base_url": base_url,
    "count": modules.len(),
    "modules": modules,
  });

  Ok(json_encode(
    &payload,
    JsonFlags::PRETTY_PRINT | JsonFlags::UNESCAPED_UNICODE | JsonFlags::UNESCAPED_SLASHES,
  ))
}

/// PHP `$module['a'] ?? $module['b'] ?? null`: the first key that is set and not null.
fn first(module: &Value, keys: &[&str]) -> Value {
  keys
    .iter()
    .find_map(|key| module.get(*key).filter(|value| !value.is_null()))
    .cloned()
    .unwrap_or(Value::Null)
}

// PORT STATUS
//   source:     app/Mcp/Resources/CivicModulesCatalogResource.php (48 lines)
//   confidence: medium
//   todos:      1
//   notes:      Resource (name, title, description, uri, mime_type, handle) is the planned struct of mcp.md A.3 in mcp/server.rs, which does not exist yet; the closure-to-fn coercion of `handle` is mcp.md gotcha 8, not compiled, nor is the Send bound of its future; facts::site and facts::site_modules are read from the ported file; a `modules` that is not a list or map gives an empty catalogue where PHP threw (PORT NOTE)
//   review:     3 fixed, 0 rejected
