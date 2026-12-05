# Appendix: MCP server, agent tools, API docs

Read `PORTING.md`, `DECISIONS.md` and `verified.md` sections 0, 4, 6, 7, 10.4, 10.7, 12.4, 12.5, 14.1, 16, 17 and 18 first. This appendix covers `app/Mcp` (2 servers, 155 tools, 15 abstract bases, 1 trait, 3 resources), `routes/ai.php`, `config/mcp.php`, `app/Support/Agents`, `app/Support/ApiDocs` and `docs/reference/openapi.json`. A tool porter reads sections 4 to 7, 11, 12 and Appendix A.1, A.2, A.4 and A.5.

Laravel Rust 0.1.3 has no MCP server and no OpenAPI generator, and `crates.md` names no crate for either. The MCP core (`rust/src/mcp/{tool,json_schema,server,tool_search,transport}.rs`) has no PHP source and no manifest row. The coordinator writes it from Appendix A and `vendor/laravel/mcp/src` before wave 3, where the first MCP unit lands. verified.md has no MCP section and nothing here was compiled: a framework call is cited to verified.md (`V n`) or to the 0.1.3 source.

In tables, `\|` is the Markdown escape of `|`: write a plain `|` in Rust. Citations: `V n` is verified.md section n. `http/` is `laravel-rust-http-0.1.3/src/`, `core/` is `laravel-rust-core-0.1.3/src/`, `db/` is `laravel-rust-database-0.1.3/src/`, `fw/` is `laravel-rust-0.1.3/src/`, `docs/` is its docs folder, `mcp/` is `vendor/laravel/mcp/src/` (laravel/mcp v1.0.1). "PHP probe" means the PHP app was booted in the `sz-php-cli` image on 2026-12-01 and the bytes were read off the HTTP kernel.

## 1. What the app has

| PHP | Count | Evidence |
|---|---|---|
| Tool classes (`#[Name]`, `#[Title]`, `#[Description]` on each) | 155 (146 admin, 9 public) | `app/Mcp/Tools/Crossings/DeleteCrossingTool.php` |
| Abstract bases: `AuditedTool`, `PublicTool`, 13 group bases (`abstract class XTool extends AuditedTool`); trait `ValidatesToolInput` | 15 and 1 | `app/Mcp/Tools/Crossings/CrossingsTool.php` |
| `#[IsDestructive]` / `#[IsDestructive(false)]` / `#[IsIdempotent]` / `#[IsReadOnly]` / `#[IsOpenWorld]` | 105 / 1 / 101 / 49 / 0 | `Wildlife/CreateWildlifeSpeciesTool.php:27` has the `false` |
| `$permissions` / `$anyPermissions` / `$superadminOnly` / `$confirmsDeletion = true` / `deletionWarning()` overrides | 115 / 16 / 4 / 21 / 3 | |
| `__construct` that sets `$anyPermissions` | 8 (6 `= PermissionCatalogue::forModule(..)`, 2 build a list) | `Polls/ListPollsTool.php:31` |
| `Response::structured` / `Response::error` / `Response::text` | 159 / 59 / 4 | |
| `$schema->string` / `integer` / `boolean` / `array` / `object` / `number` | 658 / 147 / 70 / 65 / 56 / 14 | |
| `->description` / `->required` / `->max` / `->nullable` / `->enum` / `->items` / `->min` / `->default` | 663 / 178 / 122 / 114 / 71 / 65 / 62 / 51. No `title`, `pattern`, `format` or `unique` in a schema | |
| `inputRules()` / `$this->validated(` / `$validated[` / `outputSchema()` / `notFoundHint()` / `attempt()` / `messages()` overrides / `$formMessages = true` | 149 / 148 / 297 / 23 / 13 / 9 groups / 6 / 13 | `Promises/PromisesTool.php:49`, `:65` |
| `app(X::class)` / `Actor::fromAgent(` / `$request->get(` / `array_key_exists(` | 377 / 107 / 11 / 7 | |
| Pest: `callTool(` / `toolPayload(` / `toolText(` / `isError(` / `mcpToolNames(` / `mcpSearchToolNames(` / `mcpExecuteTool(` / `mcpCall(` | 311 / 166 / 91 / 65 / 17 / 17 / 13 / 10 | `tests/Pest.php:73` to `228` |
| Resources / never used: prompts, completions, resource templates, OAuth, stdio, icons, `_meta` on tools, notifications from tools, `Response::image/audio/blob` | 3 / 0 | `app/Mcp/Resources`. Do not port the unused features |

## 2. Decision: a hand-written core (settled)

| Point | Finding |
|---|---|
| Protocol | laravel/mcp 1.0.1 serves the 2026-07-28 draft: `server/discover`, `resultType`, `_meta` keys `io.modelcontextprotocol/*`, the `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name` headers, error codes -32020 to -32022 (`mcp/Enums/*.php`). It still answers the 2025 `initialize` handshake. No session id, no GET stream |
| Parity | DECISIONS, Tests: the MCP goldens are compared byte for byte. Key order, `\/` escaping, `isError` on tool failures and 404 for -32601 are PHP-specific. A general MCP SDK does not produce these bytes. `rmcp` is not on this machine |
| Decision | Hand-written, no MCP crate. Appendix A is the contract of the core |

## 3. The wire contract (byte for byte)

### 3.1 HTTP surface

| Item | PHP behavior | Rust |
|---|---|---|
| Registration | `routes/ai.php`, outside the `web` and `api` groups, only when `MCP_ENABLED` is true | `routing.routes(routes::ai::routes)` inside `if config.section::<Mcp>().enabled` is already in the `app.rs` block of `core.md` section 3 (http/routing/files.rs:39). Rust tests set `MCP_ENABLED=true` (`testing.md`), as `phpunit.xml` does |
| `POST /mcp/admin` | ReorderJsonAccept, ValidateMcpHeaders, AddWwwAuthenticateHeader, `auth:sanctum`, `RequireApiToken`, `throttle:mcp`, in this order (PHP probe stack trace, `mcp/Server/Registrar.php:42`) | the code below. A tuple runs in written order (V 7) |
| `POST /mcp/public` | the three package middleware, then `throttle:public-api` | the code below |
| `GET`, `DELETE` on both paths | 405, empty body, `Allow: POST`, `Content-Type: text/html; charset=utf-8`, no route middleware | `transport::method_not_allowed` (A.5) |
| Limiters `mcp` (120 a minute, key `token:<id>`, else `user:<id>`, else the IP) and `public-api` (60 a minute by IP), Arabic 429 body | `AppServiceProvider.php:119`, `:183` | `throttle::mcp`, `throttle::public_api` in `http/middleware/throttle.rs`, owned by `core.md` section 2 |
| Guest on `/mcp/admin` with `Accept: application/json` (MCP clients and `mcpCall` send it) | 401 `{"message":"Unauthenticated."}` and `WWW-Authenticate: Bearer realm="mcp", error="invalid_token"` | the guard's 401 (V 6.2, V 12.4). `mcp_transport` adds the header |
| `RequireApiToken` denial | 403 `{"message":m,"error":m}`, `WWW-Authenticate: Bearer realm="mcp"` | `require_api_token::handle` (`auth.md` 5.3, `core.md` row `RequireApiToken`). It inserts the `AgentContext` (section 8) |
| Body | read raw, whatever the content type (`mcp/Server/Transport/HttpTransport.php:45`) | `mcp_transport` sets `content-type: application/octet-stream` before `load_input`, so the framework keeps the bytes and parses nothing (http/http/request.rs:113, 323). The handler reads `request.content()` (http/http/request.rs:725) |

`rust/src/routes/ai.rs` (rustfmt clean; `throttle::mcp` and `throttle::public_api` are `core.md`'s):

```rust
use laravel::auth::Authenticate;
use laravel::routing::Router;

use crate::http::middleware::{require_api_token, throttle};
use crate::mcp::transport;
use crate::support::auth::sanctum::SanctumGuard;

pub fn routes(route: &mut Router) {
  // Mcp::web(): GET and DELETE answer 405 without the route middleware.
  route.get("/mcp/admin", transport::method_not_allowed);
  route.delete("/mcp/admin", transport::method_not_allowed);
  route.post("/mcp/admin", transport::admin).middleware((
    transport::mcp_transport,
    Authenticate::via::<SanctumGuard>(),
    require_api_token::handle,
    throttle::mcp,
  ));
  route.get("/mcp/public", transport::method_not_allowed);
  route.delete("/mcp/public", transport::method_not_allowed);
  route
    .post("/mcp/public", transport::public)
    .middleware((transport::mcp_transport, throttle::public_api));
}
```

### 3.2 Messages and status codes

Every reply is `json_encode($message, JSON_UNESCAPED_UNICODE)`: `/` is `\/`, Arabic stays raw, `1.0` is `1`. Use `php::json_encode(&message, php::JsonFlags::UNESCAPED_UNICODE)` (`src/support/php.rs`, ported with PHP goldens), never `serde_json::to_string`.

| Request | Status | Body (PHP probe, or `mcp/` source where no probe ran) |
|---|---|---|
| Not JSON | 400 | `{"jsonrpc":"2.0","error":{"code":-32700,"message":"Parse error: Invalid JSON was received by the server."}}` |
| No `id`, or `id: null` (a notification) | 202 | empty, `Content-Type: application/json` |
| A notification with a bad `jsonrpc` / `method` / `params` | 400 | -32600 `Invalid Request: Invalid JSON-RPC version. Must be "2.0".` / -32600 `Invalid Request: Invalid or missing "method". Must be a string.` / -32602 `Invalid params: The [params] member must be an object.`, no `id` |
| A JSON list (batch) / a JSON scalar | 400 / 500 | the notification `jsonrpc` error above / -32603 `Something went wrong while processing the request.` |
| `id` neither an integer nor a string | 400 | -32600 `Invalid Request: The [id] member must be a string, number.`, no `id` (`mcp/Transport/JsonRpcRequest.php:35`) |
| `jsonrpc` not `"2.0"` / no string `method` / `params` not an object | 400 | -32600 `Invalid Request: The [jsonrpc] member must be exactly [2.0].` / -32600 `Invalid Request: The [method] member is required and must be a string.` / -32602 `Invalid params: The [params] member must be an object.` |
| `_meta` has one protocol key but misses the other | 400 | -32602 `Invalid params: The request [_meta] is missing the required [io.modelcontextprotocol/clientCapabilities] member.` |
| `_meta` version not `2026-07-28` | 400 | -32022 `Unsupported protocol version`, `"data":{"supported":["2026-07-28"],"requested":"..."}` |
| `_meta` has a protocol key, and `MCP-Protocol-Version`, `Mcp-Method` or `Mcp-Name` is missing or differs | 400 | -32020 `Header mismatch: The [MCP-Protocol-Version] header is required.`, encoded with no flags. Runs before auth |
| Unknown method / `completion/complete` | 404 | -32601 `The method [nope] was not found.` / -32601 `Server does not support completions capability.` |
| `arguments` not an object (any method) | 400 | -32602 `Invalid params: The [arguments] member must be an object.` |
| `tools/call` without `name` / unknown or not offered | 400 | -32602 `Missing [name] parameter.` / `Tool [x] not found.` |
| `resources/read` without `uri` / unknown; `prompts/get` | 400 | -32602 `Missing [uri] parameter.` / `Resource [nope:\/\/x] not found.`; `Missing [name] parameter.` or `Prompt [x] not found.` |
| A failing tool | 200 | a normal result with `"isError":true` (3.3) |

Result envelope: `{"jsonrpc":"2.0","id":ID,"result":{"resultType":"complete",[cache],...result,"_meta":{"io.modelcontextprotocol/serverInfo":{"name":N,"version":"1.0.0"}}}}`. `[cache]` is `"ttlMs":0,"cacheScope":"private"` for `server/discover`, `tools/list`, `resources/list`, `resources/templates/list`, `prompts/list` and `resources/read`, unless `params.inputResponses` or `params.requestState` is set. Server names: `Syrian Zone Admin`, `Syrian Zone Public Civic Data`.

| Method | `result` keys, in order |
|---|---|
| `initialize` | `protocolVersion` (the requested one when it is `2025-11-25` or `2025-06-18`, else `2025-11-25`), `capabilities` (`{"tools":{"listChanged":false},"resources":{"listChanged":false},"prompts":{"listChanged":false}}`), `serverInfo`, `instructions` |
| `server/discover` | `supportedVersions` `["2026-07-28"]`, `capabilities`, `instructions` |
| `ping` | nothing but `resultType` and `_meta` |
| `tools/list`, `resources/list`, `resources/templates/list`, `prompts/list` | the list key, then `nextCursor` when more pages exist. 15 a page, `per_page` up to 50. The cursor is base64 of `{"offset":N}`. A non-integer `per_page` is a 500 (PHP TypeError) |
| `tools/call` | `content` `[{"type":"text","text":T}]`, `isError`, then `structuredContent` (structured responses only) |
| `resources/read` | `contents` `[{"text":T,"uri":U,"mimeType":"text/plain"}]` |
| `subscriptions/listen` | an event stream: a `notifications/subscriptions/acknowledged` notification, then the result with `_meta.io.modelcontextprotocol/subscriptionId` |

Event stream (`execute_tools` when its arguments validate, and `subscriptions/listen`): status 200, `Content-Type: text/event-stream; charset=utf-8`, `X-Accel-Buffering: no`, body `data: <json>\n\n` per message. Do not use `EventStream`: it sends `update` events and a final `</stream>` event (docs/responses.md#event-streams). Build the string and set the headers (V 5).

### 3.3 Tool listing and tool results

| Item | Shape |
|---|---|
| `tools/list` entry | `name`, `title`, `description`, `inputSchema`, `annotations` (`{}` when none, else `readOnlyHint`, `idempotentHint`, `destructiveHint`, `openWorldHint` in attribute order), then `outputSchema` when the tool has one |
| `inputSchema` | with fields `{"properties":{...},"type":"object","required":[...]}`, without `{"type":"object","properties":{}}` (`mcp/Server/Tool.php:70`) |
| A property | keys in this order: `title`, `description`, `default`, `enum`, `minLength`/`minimum`/`minItems`, `maxLength`/`maximum`/`maxItems`, `pattern`, `format`, `items`, `uniqueItems`, `additionalProperties`, `properties`, `type`, `required` (PHP property order, `Illuminate/JsonSchema/Serializer.php`). Nullable: `"type":["string","null"]`. PHP probe: `{"description":"...","default":50,"minimum":1,"maximum":200,"type":"integer"}` |
| Admin order | the 40 direct tools in `$tools` order, then `search_tools`, `execute_tools`, filtered by `shouldRegister` for the token |
| Catalogue tools | never in `tools/list`, not callable by `tools/call`; reached through `execute_tools` only |
| `Response::structured($a)` | text is `json_encode($a, JSON_UNESCAPED_SLASHES \| JSON_UNESCAPED_UNICODE)`, `structuredContent` is `$a`. `$a === []` throws |
| Validation failure, public tool | `isError`, every message joined by one space: `حقل الحد يجب أن يكون عدداً صحيحاً.` |
| Validation failure, admin tool | `The arguments were rejected as invalid: ` and the messages |
| Unexpected error | admin: `The action could not be completed due to an internal error.` Public and package: `An internal server error occurred.`, or the message when `APP_DEBUG` is on |

## 4. Files and the per-tool port rule

| PHP | Rust target |
|---|---|
| `app/Mcp/Servers/AdminServer.php`, `PublicServer.php` | `rust/src/mcp/servers/admin_server.rs`, `public_server.rs` (section 7) |
| `app/Mcp/Tools/AuditedTool.php`, `PublicTool.php`, `Concerns/ValidatesToolInput.php` | `rust/src/mcp/tools/audited_tool.rs`, `public_tool.rs`, `concerns/validates_tool_input.rs` (A.4, A.5) |
| `app/Mcp/Tools/<Dir>/<Base>Tool.php`, `<Dir>/XTool.php` | `rust/src/mcp/tools/<dir>/<base>_tool.rs`, `<dir>/x_tool.rs`. Keep the `_tool` suffix. `SyOfficial` is `sy_official`, `GovtCvs` is `govt_cvs`, `GuessWho` is `guess_who`, `GovApps/ListGovAppsTool.php` is `gov_apps/list_gov_apps_tool.rs` |
| `app/Mcp/Resources/XResource.php`, `routes/ai.php`, `config/mcp.php` | `rust/src/mcp/resources/x_resource.rs`, `rust/src/routes/ai.rs`, `rust/src/config/mcp.rs` |

| PHP idiom | Rust | Source |
|---|---|---|
| `class XTool extends GroupTool` | `pub fn tool() -> Tool { Tool { .. } }`, then `pub fn schema`, `fn output_schema`, `async fn run` and the other methods in PHP order | A.1 |
| `#[Name('a')]`, `#[Title('b')]`, `#[Description('x '.'y')]` | `name: "a"`, `title: "b"`, `description: concat!("x ", "y")`. A class constant inside (`Places/MergePlacesTool.php:25`): its value as a literal and a `PORT NOTE` | |
| `#[IsReadOnly]` `#[IsIdempotent]` | `annotations: &[Annotation::IsReadOnly(true), Annotation::IsIdempotent(true)]`, PHP order. `#[IsDestructive(false)]` is `Annotation::IsDestructive(false)`. None: `&[]` | A.1 |
| `schema(JsonSchema $schema)` | `pub fn schema(schema: &JsonSchema) -> Props { vec![("key".into(), schema.string()..), ..] }` and the field `schema,` | A.2 |
| `outputSchema()`, or none of the two | `fn output_schema(schema: &JsonSchema) -> Props` and `output_schema,`. Missing: `json_schema::none` | A.2 |
| `$permissions`, `$anyPermissions`, `$superadminOnly` on the tool or its group | `gate: Gate { permissions: vec![permission_catalogue::X], ..group_tool::gate() }`. Take each field from the nearest PHP class that sets it | `auth.md` row `permission_catalogue` |
| `__construct` with `$this->anyPermissions = PermissionCatalogue::forModule('polls')` (6), or a list (2) | `any_permissions: permission_catalogue::for_module("polls")`. The list: `[permission_catalogue::for_module("govtcvs"), vec![permission_catalogue::CIVIC_SITES]].concat()` in PHP order | `auth.md` |
| `protected bool $confirmsDeletion = true` (21) | `deletion_warning: Some(\|args\| Box::pin(audited_tool::default_deletion_warning::<FooInput>(args)))` and the property `("confirm".into(), audited_tool::confirm_field(schema))` | A.4 |
| `deletionWarning(array $input)` override (3) | `async fn deletion_warning(args: Args) -> laravel::Result<String>`: `let input: FooInput = validated(&args).await?;`, then the text. `deletion_warning: Some(\|args\| Box::pin(deletion_warning(args)))` | |
| `run(Request $request, AgentContext $context)` | `run: \|args, context\| Box::pin(run(args, context))` in `Handler::Audited { gate, deletion_warning, run }`, and `async fn run(args: Args, context: AgentContext) -> laravel::Result<ToolResponse>`. Public: `handler: Handler::Public(\|args\| Box::pin(run(args)))`, `async fn run(args: Args)` | gotcha 8 |
| `inputRules()` = `XRules::foo()`, then `$this->validated($request)` | `let validated: FooInput = validated(&args).await?;` (`FooInput` per `validation.md` 2). `inputRules()` returns `[]` or is absent: no call | A.5 |
| `inputRules()` with a dynamic part (`$this->idArgument($request)`) | `validated_with(foo_rules(FooInput::declared_rules(), id), &args).await?` with `use laravel::validation::Validate;` | `validation.md` 2.1, 11 |
| `$validated['k']`, `$validated['k'] ?? 50`, `?? ''` | `validated.k`, `validated.k.unwrap_or(50)`, `.unwrap_or_default()` (an `Option<T>` field) | |
| `array_key_exists('k', $validated)` (7) | `args.contains_key("k")`: a key with a rule is in `$validated` whenever the caller sent it, `null` included | |
| `$request->get('k')` (11) | `args.get("k")`, an `Option<&Value>`: not validated, not trimmed | |
| `Response::structured([...])` | `ToolResponse::Structured(json!({ .. }))` in PHP key order, or `serde_json::to_value(&x)?` of a `#[derive(Serialize)]` struct | PORTING rule 4 |
| `Response::error(sprintf('%s .. %d', $a, $b))`, `Response::text($t)` | `ToolResponse::Error(format!("{} .. {}", a, b))`, `ToolResponse::Text(t)` | |
| `try { $m = X::findOrFail($id); } catch (ModelNotFoundException) { return Response::error(..); }` | `match .. { Ok(m) => m, Err(error) if error.is::<ModelNotFound>() => return Ok(ToolResponse::Error(..)), Err(error) => return Err(error) }`, `use laravel::model::ModelNotFound;` | V 6.2, core/error.rs:227, db/model/mod.rs:328 |
| An exception that escapes `run()` | `?`. `audited_tool::handle` turns it into the PHP answer | A.4 |
| `throw new AuthorizationException($m)` | `return Err(AuthorizationException(m).into());` (`crate::mcp::tool::AuthorizationException`) | A.1 |
| `$context->authorize(A, B)`, `->authorizeAny([..])`, `->can(x)` | `context.authorize(&[a, b])?`, `context.authorize_any(&[..])?`, `context.can(x)` | section 8 |
| `Actor::fromAgent($context)` | `Actor::from_agent(&context)` | section 8 |
| `app(Service::class)->m(..)` (`app(XRules::class)->foo()` is the struct `FooInput`) | A `#[singleton]` struct (DECISIONS, Structure): `laravel::resolve::<Service>().await?.m(..)`. A module: `service::m(..)`. Read the ported file | docs/container.md#anywhere-else, core/container/mod.rs:234 |
| `$x?->toIso8601String()` | `x.as_ref().map(php::to_iso8601_string)` (`+00:00`, not `Z`) | `src/support/php.rs` |

## 5. Group base classes and helpers

| PHP | Rust |
|---|---|
| A group class with gate fields | `pub fn gate() -> Gate` in `<base>_tool.rs` |
| `protected const READ_PERMISSIONS = [..]` | `pub const READ_PERMISSIONS: &[&str] = &[permission_catalogue::PROMISES_CREATE, ..];`, used as `READ_PERMISSIONS.to_vec()` |
| Schema helpers (`crossingOutputProperties`, `promiseFieldsSchema`) | `pub fn crossing_output_properties(schema: &JsonSchema) -> Props`, or `-> Type` for one property. Splice with `.extend(..)` or `[a, b].concat()` |
| Any other method of a group class (`findPromise`, `idArgument`, `restatementNote`) | a `pub fn` or `pub async fn` in the group module. A tool calls `promises_tool::find_promise(..)` |
| `attempt(callable $callback)` (9 groups), catching the module's `XActionException` | `pub fn attempt(result: laravel::Result<ToolResponse>, not_found_hint: &str) -> laravel::Result<ToolResponse>`. Body: `let Some(error) = result.as_ref().err().and_then(\|error\| error.downcast_ref::<DomainActionException>()) else { return result; };` then `if error.class != "PromiseActionException" { return result; }` then `Ok(ToolResponse::Error(match error.kind { promise_action_exception::NOT_FOUND => format!("{} {}", error.message, not_found_hint), .., _ => error.message.clone() }))`. `$e->context['version'] ?? 0` is `error.context.get("version").and_then(Value::as_i64).unwrap_or(0)`. The struct is DECISIONS' `crate::exceptions::domain_action_exception::DomainActionException`, fields of `php-to-rust.md` D2 |
| `return $this->attempt(function () use (..) { ..; return Response::structured(..); });` | `promises_tool::attempt(async { ..; Ok::<ToolResponse, laravel::Error>(ToolResponse::Structured(..)) }.await, NOT_FOUND_HINT)`. `notFoundHint()` (13 definitions) is `pub const NOT_FOUND_HINT: &str` in the group file and in each overriding tool: pass the nearest one |
| `messages()` and `$formMessages` | The input struct carries the messages (`validation.md` 6). Reuse the HTTP struct. Where a Pest test asserts a default text that the struct overrides, the tool gets its own struct; else one `PORT NOTE` |
| `TransitTool::isCityScoped()`, `cityIdFor()`, `authorizeCity()` | not ported: `authorizeCity` is empty in every class. `PORT NOTE` in `audited_tool.rs` |
| `TransitTool::guardCity($context, $perm, $city)` (4 calls) | `pub fn guard_city(context: &AgentContext, permission: &str, city_id: Option<&str>) -> laravel::Result<()>`, an `AuthorizationException` with the PHP text. A null city prints `unknown` |

## 6. Resources and prompts

| PHP | Rust |
|---|---|
| `#[Name]`, `#[Uri]`, `#[Title]`, `#[Description]` on `extends Resource` | `pub fn resource() -> Resource { Resource { name: "agent-permissions", title: "..", description: concat!(..), uri: "syrianzone://agent/permissions", mime_type: "text/plain", handle: \|args, context\| Box::pin(handle(args, context)) } }` (A.3) |
| `handle(Request $request)` returning `Response::text(json_encode($p, JSON_PRETTY_PRINT \| JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES))` | `async fn handle(args: Args, context: AgentContext) -> laravel::Result<String>` returning `php::json_encode(&payload, JsonFlags::PRETTY_PRINT \| JsonFlags::UNESCAPED_UNICODE \| JsonFlags::UNESCAPED_SLASHES)` (4-space indent) |
| `$request->get('limit')`, `min(200, max(1, (int) ($request->get('limit') ?? 50)))` | `args.get("limit")` (the `arguments` of `resources/read`), `args.get("limit").filter(\|v\| !v.is_null()).map_or(50, php::value_to_int).clamp(1, 200)` |
| `app(AgentContext::class)`, `app(AgentAuthorizer::class)->missing(..)` | the `context` argument (the token's, or `AgentContext::anonymous()` on the public server), `agent_authorizer::missing(..)` (section 8) |
| `$prompts = []` | nothing: `prompts/list` answers `[]`, `prompts/get` errors (3.2) |

## 7. Servers

| PHP | Rust |
|---|---|
| `#[Name]`, `#[Version]`, `#[Instructions(<<<'MARKDOWN' .. MARKDOWN)]` | `pub fn server() -> Server { Server { name: "Syrian Zone Admin", version: "1.0.0", instructions: INSTRUCTIONS, tools: vec![..], resources: vec![..], audits_refused_calls: true } }`. `const INSTRUCTIONS: &str` is a normal string with `\n` and `\u{2014}` (gotcha 2), never a raw string. The nowdoc has no final newline |
| `$tools = [A::class, ..]` | `tools: vec![Entry::Tool(a_tool::tool()), ..]` in the same order |
| `ToolSearch::class => [B::class, ..]` | one entry `tool_search::catalog(vec![b_tool::tool(), ..])` at the same place (last in `AdminServer`) |
| `$resources = [..]` | `resources: vec![x_resource::resource(), ..]` |
| `runMethodHandle` override (`AdminServer.php:444`) | `audits_refused_calls: true`, and `pub async fn audit_refused_calls` in `admin_server.rs` (A.6). `PublicServer`: `false` |

## 8. `app/Support/Agents`, `Actor::fromAgent`, `config/mcp.php`

None of these files is about `llms.txt`: `/llms.txt` is a web route (`routes/web.php:74`, `LlmsTxtController`), owned by `core.md`.

| PHP | Rust |
|---|---|
| `AgentContext.php` | `agent_context.rs`: `#[derive(Clone)] pub struct AgentContext { pub user: Option<User>, pub token: Option<PersonalAccessToken> }`. The authorizer is a module, not a field. Methods: `r#for(user: User, token: PersonalAccessToken)`, `anonymous()`, `id()`, `token_id()`, `token_name()`, `can(&str)`, `can_any(&[&str])`, `can_all(&[&str])`, `can_in_city(&str, Option<&str>)`, `allowed_transit_cities() -> Option<Vec<String>>`, `abilities() -> Vec<String>`, `authorize(&[&str]) -> laravel::Result<()>` (PHP variadic), `authorize_any(&[&str]) -> laravel::Result<()>`. A denial is `Err(AuthorizationException(text).into())` with the PHP text and `permission_catalogue::label` |
| `AgentAuthorizer.php` | `agent_authorizer.rs`: module functions `allows`, `allows_in_city`, `effective_abilities`, `can`, `missing`. `mixed $token` is `Option<&PersonalAccessToken>`, its abilities `token.abilities_list()` (`auth.md` 5.4) |
| `AgentAudit.php` | `agent_audit.rs`: `OUTCOME_OK`, `OUTCOME_DENIED`, `OUTCOME_INVALID`, `OUTCOME_ERROR` and `pub async fn record(context: &AgentContext, http: &HttpInfo, tool: &str, outcome: &str, error: Option<&str>, duration_ms: Option<i64>, arguments: &Args)`, no return value. Skip when `audit_enabled` is false (`let config = laravel::config();` first, V 14.1). `mb_substr($e, 0, 2000)` is `php::mb_substr(e, 0, Some(2000))`, the user agent `php::mb_substr(ua, 0, Some(255))` and `None` when empty. `arguments` go through the ported `Redactor::redact` (`crate::support::audit::redactor`, wave 1: read its signature). A failed write logs `tracing::warn!(tool, outcome, exception = %error, "mcp.audit.write_failed")` (V 14.8) and returns |
| `TokenAbilities.php`, `TokenIssuer.php`, `ApiTokenIssuer.php`, `InvalidTokenAbilities.php` | `auth.md` 5.4 and `validation.md` 11 |
| `Actor::fromAgent($context)` (`app/Support/Auth/Actor.php:50`) | `pub fn from_agent(context: &AgentContext) -> Actor`: `user` cloned, `channel: Actor::CHANNEL_AGENT`, `token_id: context.token_id()`, and the context kept. PHP keeps it in `private ?AgentContext $agent`, which `can` and `isSuperAdmin` read: `Actor` has a fourth field `agent: Option<AgentContext>` (not `pub`) besides the three of `auth.md` |
| `app()->instance(AgentContext::class, AgentContext::for($user, $token))` in `RequireApiToken` | DECISIONS, Auth: `request.extensions_mut().insert(AgentContext::r#for(user, token));` (V 12.5 does the same insert). `transport::admin` reads `request.extension::<AgentContext>()` (V 4) |
| `bind(AgentContext::class, fn () => AgentContext::anonymous())`, `singleton(AgentAuthorizer::class)` | no container entry. Where PHP resolved the context without `RequireApiToken`, Rust passes `AgentContext::anonymous()` |
| `config('mcp.enabled')`, `config('mcp.audit.enabled')` | `#[derive(Debug, Clone, Section)] pub struct Mcp { #[env("MCP_ENABLED", default = false)] pub enabled: bool, #[env("MCP_AUDIT_ENABLED", default = true)] pub audit_enabled: bool }` in `config/mcp.rs` (V 14.1) |
| `mcp.rate_limiter`, `mcp.audit.redact`, `mcp.tool_search.*` (no env) | constants in `config/mcp.rs`: `RATE_LIMITER = "mcp"`, `AUDIT_REDACT: [&str; 8]`, `TOOL_SEARCH_MAX_TOOL_CALLS: usize = 10`, `TOOL_SEARCH_MAX_OUTPUT_BYTES: usize = 65_536`. The OAuth keys (`redirect_domains`, `custom_schemes`, `authorization_server`) are unused: no item |

## 9. Tests

| Pest | Rust (`rust/tests/support/pest.rs`, `testing.md` 12) |
|---|---|
| `config()->set('mcp.enabled', true)` (6 files) | drop the line: every Rust test app has `MCP_ENABLED=true` |
| `agentToken($user, $abilities)` | `agent_token(&user, &[..], "30d").await?` gives `(PersonalAccessToken, String)`. Nothing is bound (DECISIONS, Structure): build `AgentContext::r#for(user.clone(), token)` for `call_tool`, or send a token request. The two tests that bind `AgentContext::anonymous()` themselves (`Agent/PlacesToolsTest.php:240`, `Mcp/CivicContentMcpToolsTest.php:299`) pass `AgentContext::anonymous()` |
| `callTool(X::class, [...])` (311) | `call_tool(x_tool::tool(), json!({ .. }), &context).await`: `server::invoke(&tool, args, &Call { context: context.clone(), http: HttpInfo { ip: "127.0.0.1".into(), user_agent: None } }).await.unwrap_or_else(server::to_error_response)`, where `args` is the object of the `json!`. Without a token the context is `AgentContext::anonymous()`, as PHP's binding was. `toolPayload($r)`, `toolText($r)`, `$r->isError()` are `r.structured()` (an `Option<&Value>`), `r.text()`, `r.is_error()` (A.1) |
| `mcpCall($plain, $payload)` | `app.post("/mcp/admin").token(plain).json(body).await`, `body` = `{"jsonrpc":"2.0","id":1}` merged with the payload, `jsonrpc` and `id` first. `.json` also sets `Accept: application/json` (fw/testing/request.rs:218, 293) |
| `mcpToolNames`, `mcpSearchToolNames`, `mcpExecuteTool` | the `name`s of `response.json()["result"]["tools"]`. `serde_json::from_str` of `result.content[0].text`. The last line of `response.text()` that starts with `data:`, then its `result.content[0].text` (fw/testing/response.rs:283) |
| `McpToolContractTest` (manifest target `rust/tests/tooling/mcp_tool_contract.rs`) | Port the registry checks over `admin_server::server()`: every admin tool is `Handler::Audited` with a non-empty gate, has `IsReadOnly` or `IsDestructive`, and every `delete-*` tool with `IsDestructive(true)` has `deletion_warning`. The schema-versus-rules cases and the `final` check: `// NOT PORTED: Rules has no public field list` (`validation.md` 11) |
| Wire goldens (DECISIONS, Tests) | A PHP test, run with `UPDATE_MCP_FIXTURES=1`, writes `rust/tests/fixtures/mcp/<case>.txt`: line 1 is `<status> <content-type>`, the rest is the body. One case per row of 3.2, plus `tools/list` with `per_page` 50, every page, for a superadmin token that holds every capability. Rust compares `response.text()` byte for byte |

## 10. API docs (`app/Support/ApiDocs`, Scramble)

| PHP | Port |
|---|---|
| Scramble 0.13.55 (dev package) and the 15 `ApiDocs` classes, which are Scramble extensions and PHPDoc markers (`FreeFormJson`) | Not ported (DECISIONS, Tests; `crates.md`). The manifest still has a unit for each `app/Support/ApiDocs/*.php`: its target holds one line, `//! PORT NOTE: Scramble extension, documentation only; not ported (mcp.md section 10).`, and the PORT STATUS trailer. A PHPDoc mention of `FreeFormJson` in another file has no Rust form |
| `ApiDocumentationServiceProvider.php` (manifest target `app.rs`) | No code. It configures Scramble and the `viewApiDocs` gate. No `/docs/api` or `/docs/api.json` route: deployed images install without dev packages, so no server has them (`ApiDocumentationServiceProvider.php:44`). One `PORT NOTE` in `app.rs` |
| `docs/reference/openapi.json` (3.9 MB, OpenAPI 3.1.2, 252 paths, 304 operations) | frozen and checked in (DECISIONS, Tests) |
| `tests/Support/Contract.php` (`assertMatchesContract`, 260 calls in 40 files) | `rust/tests/support/contract.rs`: a line-for-line port of `contractViolations` over `serde_json::Value` (`$ref`, `type`, `enum`, `properties`, `additionalProperties`, `required`, `items`, `anyOf`, `oneOf`, `allOf`; an integral float counts as an integer). No JSON Schema crate: it would also enforce formats and lengths that the PHP checker ignores |
| `OpenApiSpecTest` (manifest target `rust/tests/tooling/open_api_spec.rs`) | Port the cases that read the frozen file. `matches the code` becomes: every `(method, "/api" + path)` of the spec is in `app.routes().iter()` (`RouteInfo { methods, uri, .. }`, fw/foundation/mod.rs:276, http/routing/table.rs:148, a GET lists `HEAD` too). The two cases on `/docs/api` routes: `// NOT PORTED: Scramble dev routes` |

## 11. Gotchas that break silently

1. Never encode an MCP reply with `serde_json`. `php::json_encode` with `UNESCAPED_UNICODE` for envelopes, `UNESCAPED_SLASHES | UNESCAPED_UNICODE` for `Response::structured` text and tool search, `PRETTY_PRINT | UNESCAPED_UNICODE | UNESCAPED_SLASHES` for resources, `NONE` for the header-mismatch body.
2. U+2014 is in 24 code lines of `app/Mcp` (descriptions, schema descriptions, the admin instructions). The wire needs it and PORTING rule 9 bans it in a file: write `\u{2014}` in a normal string literal.
3. With a JSON content type, loading the input parses the body and answers bad JSON with `400 {"message":"Invalid JSON body: .."}` (V 10.4, V 17, http/http/request.rs:818), where PHP answers -32700. `mcp_transport` stays the first route middleware, so the content type is opaque before anything loads the input.
4. Tool arguments come from the raw body: `TrimStrings` and `ConvertEmptyStringsToNull` never touch them (they transform parsed input only, http/http/request.rs:401). `"  "` stays `"  "`, `""` stays `""`. Never read tool input with `request.parse()` (V 19.5 turns `""` into `null`).
5. `json!` keeps key order, but `result["k"] = v` on a missing key appends at the end, and `Map::remove` moves the last key into the gap: use `shift_remove` (DECISIONS). Build in PHP order.
6. A PHP `[]` prints `[]`, also where it stands for an empty map. Write `json!([])` there, never `json!({})`.
7. The `async { .. }` block passed to `attempt` ends with `Ok::<ToolResponse, laravel::Error>(..)`, or inference fails.
8. `|args, context| Box::pin(run(args, context))` relies on the coercion of a non-capturing closure to the `fn` type of the field. UNVERIFIED by a compiler. If it fails, write `fn run_boxed(args: Args, context: AgentContext) -> BoxFut<laravel::Result<ToolResponse>> { Box::pin(run(args, context)) }` and `run: run_boxed`. Every future inside `run` must be `Send` (`BoxFut` is `+ Send`): hold no `std::sync::MutexGuard` and no `Rc` across an `.await`.
9. `ModelNotFound.model` is the Rust struct name (fw model macro, laravel-rust-model-macros-0.1.3/src/model.rs:579), and `describe_missing` makes `gov app` of `GovApp`. Keep model names equal to the PHP class names. `key` is an `Option<String>`.
10. DECISIONS, Validation: a tool validates with `declared_rules().validate(&args)`, then `serde_json::from_value`, and a decode error becomes an `InvalidInput` (A.5). So `"5"` for an integer field and `"1"` for a `bool` field are refused where PHP accepted them, with serde's text (`validation.md` 11).
11. `confirm` passes only for `true`, `1` and `"1"`. `1.0` and `"true"` do not (`AuditedTool.php:251`, strict `in_array`).
12. `execute_tools` answers plain JSON when its own arguments fail validation, a stream otherwise.
13. Never take `Auth<User>` or `Authenticated<User>` in MCP code: `/mcp/public` has no guard and answers 500 (V 12.5). The user is `context.user`.

## 12. Worked example

`app/Mcp/Tools/Crossings/CrossingsTool.php` (46 lines) and `DeleteCrossingTool.php` (71 lines). `CivicRules::recordId()` is `['id' => 'required|integer|min:1']`, so `RecordIdInput` with `id: i64` (`validation.md` 2, wave 2). `CivicDirectory` has no constructor and no property: a module (wave 6). `CivicEditor` takes a `CivicPolicy` in its constructor: a `#[singleton]` (wave 7). The implementer reads the three ported files for the real signatures. The first block is the gate of `crossings_tool.rs` (its schema helper is the section 5 row). Both blocks pass `rustfmt --check`.

```rust
// rust/src/mcp/tools/crossings/crossings_tool.rs, the gate

use crate::mcp::tool::Gate;
use crate::support::permissions::permission_catalogue;

/// `$permissions` and `$superadminOnly` of `CrossingsTool`.
pub fn gate() -> Gate {
  Gate {
    permissions: vec![permission_catalogue::CIVIC_CROSSINGS],
    superadmin_only: true,
    ..Gate::default()
  }
}
```

```rust
// rust/src/mcp/tools/crossings/delete_crossing_tool.rs

use laravel::model::ModelNotFound;
use serde_json::json;

use crate::mcp::json_schema::{self, JsonSchema, Props};
use crate::mcp::tool::{Annotation, Args, Handler, Tool, ToolResponse};
use crate::mcp::tools::audited_tool;
use crate::mcp::tools::concerns::validates_tool_input::validated;
use crate::mcp::tools::crossings::crossings_tool;
use crate::services::civic::civic_directory;
use crate::services::civic::civic_editor::CivicEditor;
use crate::services::civic::civic_rules::RecordIdInput;
use crate::support::agents::agent_context::AgentContext;
use crate::support::auth::actor::Actor;

pub fn tool() -> Tool {
  Tool {
    name: "delete-crossing",
    title: "Delete Border Crossing",
    description: concat!(
      "Permanently delete a border crossing by numeric id and flush the public crossings cache. ",
      "To hide a crossing while keeping its data, use update-crossing with is_active=false instead. Superadmin only."
    ),
    annotations: &[Annotation::IsDestructive(true)],
    schema,
    output_schema: json_schema::none,
    handler: Handler::Audited {
      gate: crossings_tool::gate(),
      // `$confirmsDeletion = true`, with the default `deletionWarning()`.
      deletion_warning: Some(|args| Box::pin(audited_tool::default_deletion_warning::<RecordIdInput>(args))),
      run: |args, context| Box::pin(run(args, context)),
    },
  }
}

pub fn schema(schema: &JsonSchema) -> Props {
  vec![
    (
      "id".into(),
      schema
        .integer()
        .description("Numeric id of the crossing to delete permanently.")
        .min(1)
        .required(),
    ),
    ("confirm".into(), audited_tool::confirm_field(schema)),
  ]
}

/// `inputRules()` is `CivicRules::recordId()`, whose struct is `RecordIdInput`.
async fn run(args: Args, context: AgentContext) -> laravel::Result<ToolResponse> {
  let validated: RecordIdInput = validated(&args).await?;

  let crossing = match civic_directory::crossing_or_fail(validated.id).await {
    Ok(crossing) => crossing,
    Err(error) if error.is::<ModelNotFound>() => {
      return Ok(ToolResponse::Error(format!(
        "Crossing with id {} not found. Call list-crossings-admin to see valid ids.",
        validated.id
      )));
    }
    Err(error) => return Err(error),
  };

  let id = crossing.id;
  let slug = crossing.slug.clone();
  laravel::resolve::<CivicEditor>()
    .await?
    .delete_crossing(&Actor::from_agent(&context), crossing)
    .await?;

  Ok(ToolResponse::Structured(json!({
    "deleted": true,
    "id": id,
    "slug": slug,
  })))
}

// PORT STATUS
//   source:     app/Mcp/Tools/Crossings/DeleteCrossingTool.php (71 lines)
//   confidence: medium
//   todos:      0
//   notes:      calls of civic_directory, CivicEditor and RecordIdInput follow their ported files (waves 2, 6, 7)
```

## Appendix A: the core contract (coordinator)

Requires `crate::support::php::{json_encode, value_to_int, mb_substr, JsonFlags}` (ported) and the crates `base64` and `regex` (in `Cargo.toml`). The definitions of A.1 and the code of `validates_tool_input.rs` (A.5) are exact (rustfmt clean, not compiled). Port the rest from the named PHP source, by the behavior in these tables. The goldens of section 9 pin every byte.

### A.1 `rust/src/mcp/tool.rs`

The items that every tool file names. Imports: `std::future::Future`, `std::pin::Pin`, `laravel::errors::Status` (V 6.5), `serde_json::{Map, Value}`, `crate::mcp::json_schema::{JsonSchema, Props}`, `crate::support::agents::agent_context::AgentContext`.

| Item | Definition |
|---|---|
| `Args`, `BoxFut<T>` | `pub type Args = Map<String, Value>;` `pub type BoxFut<T> = Pin<Box<dyn Future<Output = T> + Send>>;` |
| `Run`, `PublicRun`, `DeletionWarning` | `pub type Run = fn(Args, AgentContext) -> BoxFut<laravel::Result<ToolResponse>>;` `pub type PublicRun = fn(Args) -> BoxFut<laravel::Result<ToolResponse>>;` `pub type DeletionWarning = fn(Args) -> BoxFut<laravel::Result<String>>;` |
| `AuthorizationException` | `#[derive(Debug, thiserror::Error, Status)] #[error("{0}")] #[status(403)] pub struct AuthorizationException(pub String);` |
| `Annotation` | `#[derive(Clone, Copy)] pub enum Annotation { IsReadOnly(bool), IsIdempotent(bool), IsDestructive(bool), IsOpenWorld(bool) }`. The bool is the attribute argument |
| `ToolResponse` | `#[derive(Debug, Clone)] pub enum ToolResponse { Text(String), Error(String), Structured(Value) }`. Methods `is_error(&self) -> bool`, `text(&self) -> String` (structured: `json_encode` with `UNESCAPED_SLASHES \| UNESCAPED_UNICODE`), `structured(&self) -> Option<&Value>`, `to_result(&self) -> Value` (`content`, `isError`, then `structuredContent`) |
| `Gate` | `#[derive(Clone, Default)] pub struct Gate { pub permissions: Vec<&'static str>, pub any_permissions: Vec<&'static str>, pub superadmin_only: bool }` |
| `Handler` | `pub enum Handler { Audited { gate: Gate, deletion_warning: Option<DeletionWarning>, run: Run }, Public(PublicRun), SearchTools, ExecuteTools }`. `deletion_warning` is `Some` exactly when PHP sets `$confirmsDeletion = true` |
| `Tool` | `pub struct Tool { pub name: &'static str, pub title: &'static str, pub description: &'static str, pub annotations: &'static [Annotation], pub schema: fn(&JsonSchema) -> Props, pub output_schema: fn(&JsonSchema) -> Props, pub handler: Handler }`. `to_array(&self) -> Value` is the `tools/list` entry of 3.3 |

### A.2 `rust/src/mcp/json_schema.rs` (from `Illuminate/JsonSchema`)

| Item | Shape |
|---|---|
| Types | `pub type Props = Vec<(String, Type)>;` `pub struct JsonSchema;` `#[derive(Clone)] pub struct Type` (private fields: kind, required, nullable, keys, properties). `pub fn none(_schema: &JsonSchema) -> Props` returns `Vec::new()` |
| `$schema->string()` .. `number()`, `object([..])`, `object()` | `schema.string()`, `integer()`, `number()`, `boolean()`, `array()`, `object(props)`, `object(Vec::new())` |
| `->required()`, `->nullable()`, `->title(..)`, `->description(..)` | the same names. Text takes `impl Into<String>` |
| `->default(v)`, `->enum([..])`, `->min(n)`, `->max(n)` | `.default(v)` (`impl Into<Value>`), `.r#enum(["a", "b"])` (`impl IntoIterator<Item: Into<Value>>`; a constant list: `.r#enum(CONST.iter().copied())`), `.min(n)`, `.max(n)` (`minLength` on a string, `minItems` on an array, `minimum` on a number) |
| `->items($type)`, `->unique()`, `->withoutAdditionalProperties()`, `->pattern()`, `->format()` | `.items(t)`, `.unique()`, `.without_additional_properties()`, `.pattern(..)`, `.format(..)` |
| `->toArray()` | `.to_value() -> Value`: the key order of 3.3, unset keys left out, `required` lists the required properties in order, an object without properties has no `properties` key |

### A.3 `rust/src/mcp/server.rs` (from `mcp/Server.php`, `Server/Methods/*`, `ToolInvoker.php`, `ServerContext.php`, `Pagination/CursorPaginator.php`, `Middleware/ValidateMcpHeaders.php`)

| Item | Shape and behavior |
|---|---|
| Types | `pub struct HttpInfo { pub ip: String, pub user_agent: Option<String> }`. `pub struct Call { pub context: AgentContext, pub http: HttpInfo }` (PHP always had a context: the binding fell back to anonymous). `pub enum Entry { Tool(Tool), Catalog { search: Tool, execute: Tool, tools: Vec<Tool> } }`. `pub struct Resource` with the `pub` fields `name`, `title`, `description`, `uri`, `mime_type` (all `&'static str`) and `handle: fn(Args, AgentContext) -> BoxFut<laravel::Result<String>>`. `pub struct Server` with the `pub` fields `name`, `version`, `instructions` (`&'static str`), `tools: Vec<Entry>`, `resources: Vec<Resource>`, `audits_refused_calls: bool` |
| `pub async fn handle(server: &Server, raw: &[u8], call: &Call) -> Response` | The checks of 3.2 in this order: decode; list or scalar; notification (202); `id` type; `jsonrpc`; `method`; `params`; `_meta`; known method; for `tools/call` on the admin server `admin_server::audit_refused_calls`; `arguments`; dispatch. Status from the error code: none 200, -32601 404, -32603 500, any other 400. PORT NOTE: with `APP_DEBUG` PHP rethrows an unexpected error to the error page |
| Envelope, pagination | 3.2. `per_page`: missing or `null` 15, else `min(per_page, 50)`, a non-integer is -32603. The cursor: base64 of a JSON object, `offset` read as PHP `(int)`, anything else 0 |
| `impl Server`: `tools(&self, context: &AgentContext) -> Vec<&Tool>`, `all_tools(&self)`, `catalog(&self) -> &[Tool]` | `ServerContext::tools()`: the direct tools with search_tools and execute_tools at the catalogue's place, then `eligible`. `all_tools` is every tool, the catalogue's too. `pub fn eligible(tool: &Tool, context: &AgentContext) -> bool`: `Audited` calls `audited_tool::should_register`, any other is true |
| `pub async fn invoke(tool: &Tool, args: Args, call: &Call) -> laravel::Result<ToolResponse>` | `Audited`: `Ok(audited_tool::handle(..).await)`. `Public`: `public_tool::handle(*run, args).await`. The catalogue tools are not callable here |
| `pub fn to_error_response(error: laravel::Error) -> ToolResponse` | `InvalidInput` (`downcast_ref`, core/error.rs:238): messages joined by a space, or `The given data was invalid.`. `AuthorizationException`: its text. Else `APP_DEBUG` (`laravel::config().app.debug`, core/config/app.rs:27) gives `error.to_string()`, otherwise `laravel::report(error)` and `An internal server error occurred.` |
| `pub fn validate_mcp_headers(raw: &[u8], header: impl Fn(&str) -> Option<String>) -> Option<String>` | Only for a body object with a non-null `id`, a string `method` and a `_meta` protocol key. Checks `MCP-Protocol-Version`, `Mcp-Method`, and `Mcp-Name` (`name` of `tools/call` and `prompts/get`, `uri` of `resources/read`, also as `=?base64?..?=`). Returns the -32020 body |

### A.4 `rust/src/mcp/tools/audited_tool.rs` (unit of wave 6, from `AuditedTool.php`)

`pub const DELETION_WARNING: &str` (the PHP text), `pub fn confirm_field(schema: &JsonSchema) -> Type`, `pub async fn default_deletion_warning<T: Validate + DeserializeOwned>(args: Args) -> laravel::Result<String>` (validates `T`, then returns `DELETION_WARNING`), `pub fn should_register(gate: &Gate, context: &AgentContext) -> bool`, and `pub async fn handle(name: &'static str, gate: &Gate, deletion_warning: Option<DeletionWarning>, run: Run, args: Args, context: AgentContext, http: &HttpInfo) -> ToolResponse`. `handle` authorizes as `AuditedTool::authorize` (superadmin: `user` and `token` set, `is_super_admin()`, not banned; then `authorize_any` when `any_permissions` is set and not met, else `authorize(&permissions)`), answers an unconfirmed delete with the warning, runs, then audits with the duration in whole milliseconds. Its `Err` branches, in PHP catch order:

| PHP catch | Rust test | Audit outcome, audit error | `ToolResponse::Error` text |
|---|---|---|---|
| `AuthorizationException` | `downcast_ref::<AuthorizationException>()` | `denied`, the text | the text |
| `ValidationException` | `downcast_ref::<InvalidInput>()` | `invalid`, `invalid.to_string()` | `The arguments were rejected as invalid: ` and the messages joined by a space, or `The arguments were rejected as invalid.` |
| `ActionNotAllowed` | `DomainActionException` with `class == "ActionNotAllowed"` | `denied`, the message | the message |
| `DomainActionException` | `downcast_ref::<DomainActionException>()` | `error`, the message | the message |
| `ModelNotFoundException` | `downcast_ref::<ModelNotFound>()` | `error`, the text | `Not found: no {model} exists with id {key}. Re-read the matching list tool for valid ids.` (`that id` without a key) |
| `Throwable` | anything else | `error`, `error.to_string()`, then `laravel::report(error)` | `The action could not be completed due to an internal error.` |

An `Ok(ToolResponse::Error(t))` audits `error` with `t` (`None` when empty). Any other `Ok` audits `ok`.

### A.5 `validates_tool_input.rs`, `public_tool.rs`, `transport.rs`

`public_tool.rs` (wave 4): `pub async fn handle(run: PublicRun, args: Args) -> laravel::Result<ToolResponse>`. An `InvalidInput` error becomes `ToolResponse::Error` of the messages joined by a space. Any other error goes up to `server::to_error_response`.

```rust
// rust/src/mcp/tools/concerns/validates_tool_input.rs: ValidatesToolInput::validated() (DECISIONS, Validation).
use laravel::validation::{InvalidInput, Rules, Validate};
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::mcp::tool::Args;

/// `$this->validated($request)` when `inputRules()` has no dynamic part.
pub async fn validated<T: Validate + DeserializeOwned>(args: &Args) -> laravel::Result<T> {
  validated_with(T::declared_rules(), args).await
}

/// The same when the rules need a value: `validated_with(foo_rules(FooInput::declared_rules(), id), &args)`.
pub async fn validated_with<T: DeserializeOwned>(rules: Rules, args: &Args) -> laravel::Result<T> {
  rules.validate(args).await?;
  // PORT NOTE: a value of a type that no rule checked fails here with serde's text, where PHP had answered the rule's
  // message. It is a validation error, so the tool answers it as one (DECISIONS, Validation).
  serde_json::from_value(Value::Object(args.clone())).map_err(|error| InvalidInput::new().with("arguments", error.to_string()).into())
}
```

`Rules::validate(&self, &Map<String, Value>) -> Result<(), ValidationError>` (http/validation/mod.rs:1362, V 10.7), `ValidationError` into `laravel::Error` (http/validation/validation_error.rs:58), `InvalidInput::new().with(..)` (http/validation/invalid_input.rs:58, 65). `#[laravel::input]` derives `Deserialize` and gives a `Sometimes` field `#[serde(default)]` (laravel-rust-http-macros-0.1.3/src/input.rs:44 to 57).

`rust/src/mcp/transport.rs` (`Registrar::web()` and its three route middleware). Imports: `laravel::http::{HeaderValue, IntoResponse, Next, Request, Response, StatusCode, header, middleware}` (fw/http.rs:29). No `Middleware` import (V 0.17).

| Item | Code |
|---|---|
| `pub async fn method_not_allowed() -> Response` | `"".with_status(405).with_headers([("allow", "POST"), ("content-type", "text/html; charset=utf-8")])` (http/http/into_response.rs:78, 122) |
| `pub async fn admin(request: Request) -> Response` | `let context = request.extension::<AgentContext>().cloned().unwrap_or_else(AgentContext::anonymous);` then `serve(&admin_server::server(), &request, context).await` |
| `pub async fn public(request: Request) -> Response` | `serve(&public_server::server(), &request, AgentContext::anonymous()).await` |
| `async fn serve(server: &Server, request: &Request, context: AgentContext) -> Response` | `HttpInfo { ip: request.ip().to_string(), user_agent: request.header(header::USER_AGENT).map(str::to_owned) }`, `let raw = request.content().map(\|bytes\| bytes.to_vec()).unwrap_or_default();`, `server::handle(server, &raw, &Call { context, http }).await` |
| `#[middleware] pub async fn mcp_transport(mut request: Request, next: Next) -> laravel::Result<Response>` | 1. An `Accept` with a comma: split on `,`, trim, `sort_by_key(\|media\| !media.contains("application/json"))` (stable, as PHP `usort`), join with `", "`, `request.headers_mut().insert(header::ACCEPT, HeaderValue::from_str(&joined)?)`. 2. `request.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream"));` then `request.load_input().await?;` (`PORT NOTE`: PHP reads the raw body whatever its type). 3. `if let Some(body) = server::validate_mcp_headers(&raw, \|name\| request.header(name).map(str::to_owned)) { return Ok(body.with_status(400).with_header("content-type", "application/json")); }`. 4. `let response = next.run(request).await;` and on `response.status() == StatusCode::UNAUTHORIZED` add `www-authenticate: Bearer realm="mcp", error="invalid_token"`. Sources: http/http/request.rs:323, 540, 697, 725, http/http/response.rs:85 (`Response` derefs to `http::Response`) |

### A.6 `rust/src/mcp/tool_search.rs` and `admin_server::audit_refused_calls`

| Item | Behavior (PHP source) |
|---|---|
| `pub fn catalog(tools: Vec<Tool>) -> Entry` | `search_tools` (`IsReadOnly`; `query` string max 4096, `limit` integer 1 to 50) and `execute_tools` (`IsOpenWorld`; `calls` required array 1 to 10 of objects without additional properties: `name` required string max 255, `arguments` object). Copy titles and descriptions from `mcp/Server/Tools/SearchTools.php` and `ExecuteTools.php` |
| `pub async fn search(server: &Server, args: Args, call: &Call)` | `ToolSearch::search`: terms are the lowercase text split on `[^\p{L}\p{N}]+`. Score 8 when the terms equal the name's terms, plus 4, 2, 1 per term found in the name, the description, the `inputSchema` JSON (`UNESCAPED_UNICODE` only). Keep a score above 0 (all for no terms), sort by score then catalogue index, cap at `limit` (`(int)`, default 10) and 65,536 bytes. `ToolResponse::Text` of `{"ok":true,"tools":[..],"hasMore":b}`. `TODO(port)`: the `query` (nullable, string, max 4096) and `limit` (nullable, integer, between 1 and 50) validation of `SearchTools::handle` as an input struct |
| `pub async fn execute(server: &Server, args: Args, call: &Call)` | `ToolSearch::execute`: per call, `Tool [x] was not found in the catalog.`, `Tool [x] is not available.`, or `server::invoke(..)`. Entry `{"name":x,..result}`. Stop at the first error (`{"ok":false,"results":..}` as an error) or past 65,536 bytes (`OutputLimitExceeded`). `TODO(port)`: the `calls` validation of `ExecuteTools::handle` as an input struct |
| `admin_server::audit_refused_calls(server: &Server, params: &Map<String, Value>, call: &Call)` | `AdminServer.php:453`: the names are `params.name`, or for `execute_tools` the string `name`s of the first 10 `arguments.calls`, unique. Each known tool that is not `eligible` is recorded `denied` with `Refused before execution: this tool is not available to the token.`, no duration, no arguments |
