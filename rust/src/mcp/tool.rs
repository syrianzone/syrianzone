//! The items that every MCP tool file names: the tool record, its handler, its annotations and its response.
//!
//! PORT NOTE: shared file with no manifest row (DECISIONS, shared files; mcp.md Appendix A.1). A PHP tool is a class
//! with attributes, and laravel/mcp reads it by reflection. Here a tool is a `Tool` value that its file builds in
//! `pub fn tool()`. `ToolResponse` stands for `Laravel\Mcp\Response` and `ResponseFactory`, for the three forms the
//! app uses (`Response::text`, `Response::error`, `Response::structured`).
//!
//! Golden values: `tests/fixtures/golden/json_schema.json`, written by `porting/golden/json_schema.php`.

use std::future::Future;
use std::pin::Pin;

use laravel::errors::Status;
use serde_json::{Map, Value};

use crate::mcp::json_schema::{JsonSchema, Props};
use crate::support::agents::agent_context::AgentContext;
use crate::support::php::{JsonFlags, json_encode};

/// The `arguments` object of a `tools/call` request, as the client sent it.
pub type Args = Map<String, Value>;

/// A boxed future, so a tool's `async fn` fits in a `fn` pointer.
pub type BoxFut<T> = Pin<Box<dyn Future<Output = T> + Send>>;

/// PHP `run(Request $request, AgentContext $context)` of an audited tool.
pub type Run = fn(Args, AgentContext) -> BoxFut<laravel::Result<ToolResponse>>;

/// PHP `handle(Request $request)` of a public tool.
pub type PublicRun = fn(Args) -> BoxFut<laravel::Result<ToolResponse>>;

/// PHP `deletionWarning(array $input)` of a tool that confirms a deletion.
pub type DeletionWarning = fn(Args) -> BoxFut<laravel::Result<String>>;

/// PHP `Illuminate\Auth\Access\AuthorizationException`: the text is what the agent reads.
#[derive(Debug, thiserror::Error, Status)]
#[error("{0}")]
#[status(403)]
pub struct AuthorizationException(pub String);

/// A tool annotation attribute (`#[IsReadOnly]` and the three others). The bool is the attribute argument.
#[derive(Clone, Copy)]
pub enum Annotation {
  IsReadOnly(bool),
  IsIdempotent(bool),
  IsDestructive(bool),
  IsOpenWorld(bool),
}

impl Annotation {
  /// PHP `key()` of the attribute class.
  fn key(self) -> &'static str {
    match self {
      Annotation::IsReadOnly(_) => "readOnlyHint",
      Annotation::IsIdempotent(_) => "idempotentHint",
      Annotation::IsDestructive(_) => "destructiveHint",
      Annotation::IsOpenWorld(_) => "openWorldHint",
    }
  }

  fn value(self) -> bool {
    match self {
      Annotation::IsReadOnly(value) | Annotation::IsIdempotent(value) | Annotation::IsDestructive(value) | Annotation::IsOpenWorld(value) => value,
    }
  }
}

/// What a tool answers: PHP `Response::text`, `Response::error` and `Response::structured`.
// TODO(port): PHP `Response::structured([])` throws InvalidArgumentException("Structured content cannot be empty.")
// where the tool builds it. A variant has no constructor to refuse an empty value, so `Structured(json!([]))` and
// `Structured(json!({}))` go to the wire. The wave that ports the callers decides where the check lives.
// PORT NOTE: a PHP array that is empty prints `[]` at every depth, and an empty `serde_json::Map` prints `{}`. A ported
// tool builds an empty PHP array as `Value::Array(vec![])`, never as an empty map (golden case `meta`, `page.filters`).
#[derive(Debug, Clone)]
pub enum ToolResponse {
  Text(String),
  Error(String),
  Structured(Value),
}

impl ToolResponse {
  /// PHP `$response->isError()`.
  pub fn is_error(&self) -> bool {
    matches!(self, ToolResponse::Error(_))
  }

  /// The text content. A structured response prints its value as `Response::structured` does.
  pub fn text(&self) -> String {
    match self {
      ToolResponse::Text(text) | ToolResponse::Error(text) => text.clone(),
      ToolResponse::Structured(value) => json_encode(value, JsonFlags::UNESCAPED_SLASHES | JsonFlags::UNESCAPED_UNICODE),
    }
  }

  /// PHP `getStructuredContent()`: the value of a structured response.
  pub fn structured(&self) -> Option<&Value> {
    match self {
      ToolResponse::Structured(value) => Some(value),
      ToolResponse::Text(_) | ToolResponse::Error(_) => None,
    }
  }

  /// The `result` of `tools/call` (`ToolInvoker::serializable`): `content`, `isError`, then `structuredContent`.
  // PORT NOTE: PHP stores `array_merge([], $response)` (HasStructuredContent), which renumbers integer top-level keys
  // of `structuredContent` while the text keeps them. The port keeps the value as built: no tool of the app builds
  // integer top-level keys.
  pub fn to_result(&self) -> Value {
    let mut content = Map::new();
    content.insert("type".to_owned(), Value::String("text".to_owned()));
    content.insert("text".to_owned(), Value::String(self.text()));

    let mut result = Map::new();
    result.insert("content".to_owned(), Value::Array(vec![Value::Object(content)]));
    result.insert("isError".to_owned(), Value::Bool(self.is_error()));
    if let Some(structured) = self.structured() {
      result.insert("structuredContent".to_owned(), structured.clone());
    }

    Value::Object(result)
  }
}

/// PHP `$permissions`, `$anyPermissions` and `$superadminOnly` of an audited tool.
#[derive(Clone, Default)]
pub struct Gate {
  pub permissions: Vec<&'static str>,
  pub any_permissions: Vec<&'static str>,
  pub superadmin_only: bool,
}

/// How a tool runs. `deletion_warning` is `Some` exactly when PHP sets `$confirmsDeletion = true`.
pub enum Handler {
  Audited {
    gate: Gate,
    deletion_warning: Option<DeletionWarning>,
    run: Run,
  },
  Public(PublicRun),
  SearchTools,
  ExecuteTools,
}

/// One MCP tool: the attributes and the methods of the PHP tool class.
pub struct Tool {
  pub name: &'static str,
  pub title: &'static str,
  pub description: &'static str,
  pub annotations: &'static [Annotation],
  pub schema: fn(&JsonSchema) -> Props,
  pub output_schema: fn(&JsonSchema) -> Props,
  pub handler: Handler,
}

impl Tool {
  /// PHP `Tool::toArray()`: the entry of `tools/list`.
  pub fn to_array(&self) -> Value {
    let mut annotations = Map::new();
    for annotation in self.annotations {
      annotations.insert(annotation.key().to_owned(), Value::Bool(annotation.value()));
    }

    let mut schema = JsonSchema.object((self.schema)(&JsonSchema)).to_value();
    let output_schema = JsonSchema.object((self.output_schema)(&JsonSchema)).to_value();

    if let Some(schema) = schema.as_object_mut()
      && !schema.contains_key("properties")
    {
      schema.insert("properties".to_owned(), Value::Object(Map::new()));
    }

    let mut result = Map::new();
    result.insert("name".to_owned(), Value::String(self.name.to_owned()));
    result.insert("title".to_owned(), Value::String(self.title.to_owned()));
    result.insert("description".to_owned(), Value::String(self.description.to_owned()));
    result.insert("inputSchema".to_owned(), schema);
    result.insert("annotations".to_owned(), Value::Object(annotations));

    if output_schema.get("properties").is_some() {
      result.insert("outputSchema".to_owned(), output_schema);
    }

    Value::Object(result)
  }
}

// PORT STATUS
//   source:     vendor/laravel/mcp/src (Response.php, ResponseFactory.php, Server/Tool.php, Server/ToolInvoker.php; shared file, no manifest row)
//   confidence: high
//   todos:      1
//   notes:      definitions are mcp.md Appendix A.1 word for word; let chains need edition 2024; AgentContext imports AuthorizationException from here (a module cycle, which Rust allows); two PORT NOTEs on structured content: an empty PHP array is Value::Array, and integer top-level keys are not renumbered
//   review:     2 fixed, 0 rejected
