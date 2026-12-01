# Appendix: MCP server, agent tools, API docs

Read `PORTING.md` first. This appendix covers `app/Mcp` (2 servers, 155 tools, 16 base classes, 3 resources), `routes/ai.php`, `config/mcp.php`, `app/Support/Agents`, `app/Support/ApiDocs` and `docs/reference/openapi.json`.

Laravel Rust 0.1.3 has no MCP package and no OpenAPI generator. The MCP server is hand-written: sections 1 to 9 are its design, and Appendix A holds the complete core code (the coordinator writes those files once). Tool porters read sections 4 to 7, 11 and 12.

In tables, `\|` is the Markdown escape of `|`. Write a plain `|` in Rust.

Citation prefixes: `docs/` is the `laravel-rust` docs folder. `http/` is `laravel-rust-http-0.1.3/src/`, `core/` is `laravel-rust-core-0.1.3/src/`, `db/` is `laravel-rust-database-0.1.3/src/`, `fw/` is `laravel-rust-0.1.3/src/`. `mcp/` is `vendor/laravel/mcp/src/` (laravel/mcp v1.0.1, composer.lock). "PHP probe" means the PHP app was booted in the `sz-php-cli` image on 2026-12-01 and the bytes were read off the HTTP kernel.

## 1. What the app has

| PHP | Count | Evidence |
|---|---|---|
| Tool classes (`#[Name]`, `#[Title]`, `#[Description]` on each) | 155 (146 admin, 9 public) | `app/Mcp/Tools/Crossings/DeleteCrossingTool.php` |
| Group base classes (`abstract class XTool extends AuditedTool`) | 13 | `app/Mcp/Tools/Crossings/CrossingsTool.php` |
| `#[IsDestructive]` / `#[IsIdempotent]` / `#[IsReadOnly]` / `#[IsDestructive(false)]` | 106 / 101 / 49 / 1 | |
| `$permissions` / `$anyPermissions` / `$superadminOnly` / `$confirmsDeletion` | 115 / 16 / 4 / 22 | |
| `Response::structured` / `Response::error` / `Response::text` | 159 / 59 / 4 | |
| `$schema->string` / `integer` / `boolean` / `array` / `object` / `number` | 658 / 147 / 70 / 65 / 56 / 14 | |
| `->description` / `->required` / `->max` / `->nullable` / `->enum` / `->min` / `->default` / `->items` / `->unique` / `->format` | 663 / 178 / 122 / 114 / 71 / 62 / 51 / 65 / 1 / 1 | |
| `outputSchema()` / `inputRules()` / `attempt()` helper / `notFoundHint()` | 23 / 149 / 9 groups / 13 | `app/Mcp/Tools/Promises/PromisesTool.php:65` |
| Resources / prompts | 3 / 0 | `app/Mcp/Resources/AgentTokenResource.php` |
| Pest: `callTool(` / `toolPayload(` / `isError(` / `mcpSearchToolNames(` / `mcpToolNames(` / `mcpExecuteTool(` / `mcpCall(` | 311 / 166 / 65 / 17 / 17 / 13 / 10 | `tests/Pest.php:107` to `228` |
| Features the app never uses: prompts, completions, resource templates, OAuth, stdio, icons, `_meta` on tools, notifications from tools, `Response::image/audio/blob` | 0 | do not port |

## 2. Decision: hand-written core, not `rmcp`

| Point | Finding |
|---|---|
| Protocol | laravel/mcp 1.0.1 serves the 2026-07-28 draft: `server/discover`, `resultType`, `_meta` keys `io.modelcontextprotocol/*`, `MCP-Protocol-Version`/`Mcp-Method`/`Mcp-Name` headers, error codes -32020 to -32022 (`mcp/Enums/*.php`). It still answers the 2025 `initialize` handshake. No session id, no GET stream. |
| Parity | Every message, key order and status code below is PHP-specific (`resultType` first, `ttlMs`, `\/` escaping, `isError` on tool failures, 404 for -32601). A general SDK will not produce these bytes. |
| `rmcp` | UNVERIFIED: its source is not on this machine. It brings its own transport and server loop; the framework owns the HTTP server, and nothing in Laravel Rust 0.1.3 mounts a foreign tower service under its middleware. |
| Size | The whole PHP surface the app uses fits in about 1,300 formatted Rust lines (Appendix A). |
| Recommendation | Hand-write. No MCP crate. DECISION NEEDED D-M1 only if the coordinator wants to revisit. |

## 3. The wire contract (match it byte for byte)

### 3.1 HTTP surface

| Item | PHP behavior | Rust |
|---|---|---|
| Registration | `routes/ai.php`, outside `web` and `api` groups, only when `MCP_ENABLED` is true | `routing.routes(routes::ai::routes)` inside `if config.section::<Mcp>().enabled` in `src/app.rs` (docs/routing.md#the-default-route-files, core/config/mod.rs:414). Rust tests set `MCP_ENABLED=true`, as `phpunit.xml` forces |
| `POST /mcp/admin` | middleware in this order: ReorderJsonAccept, ValidateMcpHeaders, AddWwwAuthenticateHeader, `auth:sanctum`, `RequireApiToken`, `throttle:mcp` (PHP probe stack trace) | `.middleware((transport::mcp_transport, Authenticate::via::<SanctumGuard>(), require_api_token, throttle_mcp))`. Middleware run in written order (auth.md gotcha 5) |
| `POST /mcp/public` | the three package middleware, then `throttle:public-api` | `.middleware((transport::mcp_transport, throttle_public_api))` |
| `GET` and `DELETE` on both paths | 405, empty body, `Allow: POST`, `Content-Type: text/html; charset=utf-8`, no middleware | `route.get(p, transport::method_not_allowed)` and `route.delete(...)` without middleware |
| Named limiters `mcp` (120 a minute, keyed `token:<id>`, then `user:<id>`, then IP) and `public-api` (60 a minute by IP), Arabic 429 body | `app/Providers/AppServiceProvider.php:119`, `:183` | `throttle_mcp`, `throttle_public_api` in `rust/src/http/middleware/`, owned by `core.md` (docs/rate-limiting.md#choosing-a-limit-for-each-request) |
| Guest on `/mcp/admin` | 401 `{"message":"Unauthenticated."}` plus `WWW-Authenticate: Bearer realm="mcp", error="invalid_token"` | the guard's 401 (auth.md), header added by `mcp_transport` |
| `RequireApiToken` denial | 403 `{"message":m,"error":m}`, `WWW-Authenticate: Bearer realm="mcp"` | `require_api_token` (auth.md). It must also insert the `AgentContext` as a request extension (http/http/request.rs:702), see 8 |
| Body | read raw, whatever the content type (`mcp/Server/Transport/HttpTransport.php:46`) | `mcp_transport` sets the content type to `application/octet-stream` before `load_input`, so the framework keeps the bytes and parses nothing (http/http/request.rs:323, 805). The handler reads `request.content()` (http/http/request.rs:725) |

### 3.2 Messages and status codes

Every reply is `json_encode($message, JSON_UNESCAPED_UNICODE)`: `/` becomes `\/`, Arabic stays raw, `1.0` becomes `1`. Use `php::json_encode` (php-to-rust.md section 2), never `serde_json::to_string`.

| Request | Status | Body (PHP probe, or `mcp/` source where no probe ran) |
|---|---|---|
| Not JSON | 400 | `{"jsonrpc":"2.0","error":{"code":-32700,"message":"Parse error: Invalid JSON was received by the server."}}` |
| No `id` or `id: null` (notification) | 202 | empty, `Content-Type: application/json` |
| Notification with a bad `jsonrpc` / `method` / `params` | 400 | -32600 `Invalid Request: Invalid JSON-RPC version. Must be "2.0".` / -32600 `Invalid Request: Invalid or missing "method". Must be a string.` / -32602 `Invalid params: The [params] member must be an object.`, no `id` |
| A JSON list (batch) | 400 | the notification `jsonrpc` error above |
| A JSON scalar | 500 | -32603 `Something went wrong while processing the request.` |
| `id` not int or string | 400 | -32600 `Invalid Request: The [id] member must be a string, number.`, no `id` |
| `jsonrpc` not `"2.0"` / no string `method` / `params` not an object | 400 | -32600 `...The [jsonrpc] member must be exactly [2.0].` / -32600 `...The [method] member is required and must be a string.` / -32602 `Invalid params: The [params] member must be an object.` |
| `_meta` holds a protocol key but misses one | 400 | -32602 `Invalid params: The request [_meta] is missing the required [io.modelcontextprotocol/clientCapabilities] member.` |
| `_meta` version not `2026-07-28` | 400 | -32022 `Unsupported protocol version`, `"data":{"supported":["2026-07-28"],"requested":"..."}` |
| A request whose `_meta` carries a protocol key, with the `MCP-Protocol-Version`, `Mcp-Method` or `Mcp-Name` header missing or different | 400 | -32020 `Header mismatch: The [MCP-Protocol-Version] header is required.` Runs before auth |
| Unknown method | 404 | -32601 `The method [nope] was not found.` |
| `completion/complete` | 404 | -32601 `Server does not support completions capability.` |
| `arguments` not an object (any method) | 400 | -32602 `Invalid params: The [arguments] member must be an object.` |
| `tools/call` without `name` / unknown or not offered | 400 | -32602 `Missing [name] parameter.` / `Tool [x] not found.` |
| `resources/read` without `uri` / unknown | 400 | -32602 `Missing [uri] parameter.` / `Resource [nope:\/\/x] not found.` |
| `prompts/get` | 400 | -32602 `Missing [name] parameter.` or `Prompt [x] not found.` |
| A failing tool | 200 | a normal result with `"isError":true` (3.3) |

Result envelope: `{"jsonrpc":"2.0","id":ID,"result":{"resultType":"complete",[cache],...result,"_meta":{"io.modelcontextprotocol/serverInfo":{"name":N,"version":"1.0.0"}}}}`. `[cache]` is `"ttlMs":0,"cacheScope":"private"` for `server/discover`, `tools/list`, `resources/list`, `resources/templates/list`, `prompts/list`, `resources/read` (unless `params.inputResponses` or `params.requestState` is set). Server names: `Syrian Zone Admin`, `Syrian Zone Public Civic Data`.

| Method | `result` keys (in order) |
|---|---|
| `initialize` | `protocolVersion` (the requested one when it is `2025-11-25` or `2025-06-18`, else `2025-11-25`), `capabilities` (`{"tools":{"listChanged":false},"resources":{...},"prompts":{...}}`), `serverInfo`, `instructions` |
| `server/discover` | `supportedVersions` `["2026-07-28"]`, `capabilities`, `instructions` |
| `ping` | nothing but `resultType` and `_meta` |
| `tools/list`, `resources/list`, `resources/templates/list`, `prompts/list` | the list key, then `nextCursor` when more pages exist. 15 per page, `per_page` up to 50. The cursor is base64 of `{"offset":N}`. A non-integer `per_page` is a 500 (PHP TypeError) |
| `tools/call` | `content` `[{"type":"text","text":T}]`, `isError`, `structuredContent` (structured responses only) |
| `resources/read` | `contents` `[{"text":T,"uri":U,"mimeType":"text/plain"}]` |
| `subscriptions/listen` | event stream: a `notifications/subscriptions/acknowledged` notification, then the result with `_meta.io.modelcontextprotocol/subscriptionId` |

Event stream (only `execute_tools` when its arguments validate, and `subscriptions/listen`): status 200, `Content-Type: text/event-stream; charset=utf-8`, `X-Accel-Buffering: no`, body `data: <json>\n\n` per message. Do not use `EventStream`: it sends `update` events and a final `</stream>` event (docs/responses.md#event-streams). Build the string and attach the headers (docs/responses.md#status-codes-and-headers).

### 3.3 Tool listing and tool results

| Item | Shape |
|---|---|
| `tools/list` entry | `name`, `title`, `description`, `inputSchema`, `annotations` (`{}` when none, else `readOnlyHint`/`idempotentHint`/`destructiveHint`/`openWorldHint` in attribute order), then `outputSchema` when the tool has one |
| `inputSchema` with fields | `{"properties":{...},"type":"object","required":[...]}`. Without fields: `{"type":"object","properties":{}}` |
| A property | keys in this order: `title`, `description`, `default`, `enum`, `minLength`/`minimum`/`minItems`, `maxLength`/`maximum`/`maxItems`, `pattern`, `format`, `items`, `uniqueItems`, `additionalProperties`, `properties`, `type`, `required`. Nullable: `"type":["string","null"]` (PHP probe: `{"description":"...","default":50,"minimum":1,"maximum":200,"type":"integer"}`) |
| Listing order (admin) | the 40 direct tools in `$tools` order, then `search_tools`, `execute_tools`, then filtered by `shouldRegister` for the token |
| Catalogue tools | never in `tools/list` and not callable by `tools/call`; reached through `execute_tools` only |
| `Response::structured($a)` | text is `json_encode($a, UNESCAPED_SLASHES \| UNESCAPED_UNICODE)`, and `structuredContent` is `$a` |
| Validation failure in a public tool | `isError`, text = every message joined by one space (Arabic, from `lang/ar/validation.php`): `حقل الحد يجب أن يكون عدداً صحيحاً.` |
| Validation failure in an admin tool | `The arguments were rejected as invalid: ` + the messages |
| Unexpected error | admin: `The action could not be completed due to an internal error.`; public and package: `An internal server error occurred.` (with `APP_DEBUG`, the error message) |

## 4. Files and the per-tool port rule

| PHP | Rust target |
|---|---|
| laravel/mcp package code | `rust/src/mcp/{tool,json_schema,server,tool_search,transport}.rs` (Appendix A) |
| `app/Mcp/Servers/AdminServer.php`, `PublicServer.php` | `rust/src/mcp/servers/admin_server.rs`, `public_server.rs`: `pub fn server() -> Server`, plus `audit_refused_calls` (Appendix A) |
| `app/Mcp/Tools/AuditedTool.php`, `PublicTool.php`, `Concerns/ValidatesToolInput.php` | `rust/src/mcp/tools/audited_tool.rs`, `public_tool.rs`, `concerns/validates_tool_input.rs` (Appendix A) |
| `app/Mcp/Tools/<Dir>/<Base>Tool.php` (abstract) | `rust/src/mcp/tools/<dir>/<base>_tool.rs`: `Sites/SyrianSitesTool.php` is `sites/syrian_sites_tool.rs`, `Polls/PollTool.php` is `polls/poll_tool.rs`, `SyOfficial` is `sy_official`, `GovtCvs` is `govt_cvs`, `GuessWho` is `guess_who` |
| `app/Mcp/Tools/<Dir>/XTool.php` | `rust/src/mcp/tools/<dir>/x_tool.rs`, keep the `_tool` suffix: `GovApps/ListGovAppsTool.php` is `gov_apps/list_gov_apps_tool.rs` |
| `app/Mcp/Resources/XResource.php` | `rust/src/mcp/resources/x_resource.rs` |
| `routes/ai.php`, `config/mcp.php` | `rust/src/routes/ai.rs`, `rust/src/config/mcp.rs` |

| PHP idiom | Rust | Source |
|---|---|---|
| `class XTool extends GroupTool` | `pub fn tool() -> Tool { Tool { .. } }`, then `pub fn schema`, `fn output_schema`, `async fn run` in PHP method order | Appendix A `tool.rs` |
| `#[Name('a')]`, `#[Title('b')]` | `name: "a"`, `title: "b"` | |
| `#[Description('x '.'y')]` | `description: concat!("x ", "y")`. A class constant inside (1 site, `MergePlacesTool.php:25`): write the value, `PORT NOTE` | |
| `#[IsReadOnly]` `#[IsIdempotent]`, `#[IsDestructive(false)]` | `annotations: &[Annotation::IsReadOnly(true), Annotation::IsIdempotent(true)]`, `Annotation::IsDestructive(false)`. Keep the PHP order | |
| `schema(JsonSchema $schema)` | `pub fn schema(schema: &JsonSchema) -> Props { vec![("key".into(), schema.string()...), ...] }`; field `schema,` in `tool()` | `json_schema.rs` |
| No `schema()` / no `outputSchema()` | `schema: json_schema::none` / `output_schema: json_schema::none` | |
| `outputSchema()` | `fn output_schema(schema: &JsonSchema) -> Props`; field `output_schema,` | |
| `$permissions` / `$anyPermissions` / `$superadminOnly` on the tool or its group | `gate: Gate { permissions: vec![permission_catalogue::X], ..group_tool::gate() }`. Take each field from the nearest PHP class that sets it; `Gate::default()` is AuditedTool's | auth.md section 3 |
| `$this->anyPermissions = PermissionCatalogue::forModule('phonebook')` in `__construct` (4) | `any_permissions: permission_catalogue::for_module("phonebook")` | |
| `protected bool $confirmsDeletion = true` (22) | `deletion_warning: Some(\|args\| Box::pin(audited_tool::default_deletion_warning::<FooInput>(args)))` where `FooInput` is the tool's input struct; property `("confirm".into(), audited_tool::confirm_field(schema))` | |
| `deletionWarning(array $input)` override (3) | `async fn deletion_warning(args: Args) -> laravel::Result<String>`: validate `FooInput` first, then build the text; `deletion_warning: Some(\|args\| Box::pin(deletion_warning(args)))` | |
| `run(Request $request, AgentContext $context)` | `run: \|args, context\| Box::pin(run(args, context))` and `async fn run(args: Args, context: AgentContext) -> laravel::Result<ToolResponse>`. Public: `Handler::Public(\|args\| Box::pin(run(args)))`, `async fn run(args: Args)` | |
| `inputRules()` = `XRules::foo()`; `$this->validated($request)` | `let validated: FooInput = validated(&args).await?;` (`FooInput` per validation.md section 2) | validation.md 11 |
| `inputRules()` with a dynamic part (`$this->idArgument($request)`) | `let validated: FooInput = validated_with(foo_rules(FooInput::declared_rules(), id), &args).await?;` | validation.md 2 |
| `inputRules()` returns `[]` | no validation call | |
| `$validated['k']` / `$request->get('k')` | `validated.k` / `args.get("k")` (a `Value`) | |
| `Response::structured([...])` | `ToolResponse::Structured(json!({ ... }))` or a `#[derive(Serialize)]` struct through `serde_json::to_value`, keys in PHP order | PORTING.md rule 4 |
| `Response::error(sprintf('%s ... %d', $a, $b))` / `Response::text($t)` | `ToolResponse::Error(format!("{} ... {}", a, b))` / `ToolResponse::Text(t)` | |
| `try { $m = X::findOrFail($id) } catch (ModelNotFoundException) { return Response::error(..) }` | `match x::find_or_fail(id).await { Ok(m) => m, Err(e) if e.is::<ModelNotFound>() => return Ok(ToolResponse::Error(..)), Err(e) => return Err(e) }` | docs/errors.md#inspecting-errors, db/model/mod.rs:328 |
| An exception that escapes `run()` | let it escape with `?`; `audited_tool::handle` translates `AuthorizationException`, `InvalidInput`, `DomainActionException`, `ModelNotFound`, anything else | Appendix A |
| `throw new AuthorizationException($m)` | `return Err(AuthorizationException(m).into());` (`crate::mcp::tool::AuthorizationException`) | |
| `Actor::fromAgent($context)` | `Actor::from_agent(&context)` (section 8) | |
| `app(Service::class)->m(..)` | `core.md` service rows; a class without state is a module (`civic_directory::crossing_or_fail(..)`) | docs/container.md#anywhere-else |

## 5. Group base classes and helpers

| PHP | Rust |
|---|---|
| Group class with only gate fields (`CrossingsTool`, `HouseTool`, `SyrianSitesTool`) | `pub fn gate() -> Gate` |
| Shared schema helpers (`crossingOutputProperties`, `promiseFieldsSchema`, `slugSchema`, ...) | `pub fn crossing_output_properties(schema: &JsonSchema) -> Props` (or `-> Type` for one property). Splice a `Props` into a list with `.extend(..)` or `[a, b].concat()` |
| `attempt(callable $callback)` (9 groups) catching the module's `XActionException` | `pub fn attempt(result: laravel::Result<ToolResponse>, not_found_hint: &str) -> laravel::Result<ToolResponse>`. Body: `if let Some(e) = result.as_ref().err().and_then(\|e\| e.downcast_ref::<DomainActionException>()) && e.class == "PromiseActionException" { return Ok(ToolResponse::Error(match e.kind { .. })); } result`. TODO(port): D2 (php-to-rust.md) fixes the error type and the type of `kind` |
| `return $this->attempt(function () use (...) { ...; return Response::structured(..); });` | `promises_tool::attempt(async { ...; Ok::<ToolResponse, laravel::Error>(ToolResponse::Structured(..)) }.await, NOT_FOUND_HINT)` |
| `notFoundHint()` (group default, 13 overrides) | `pub const NOT_FOUND_HINT: &str` in the group file and in each overriding tool; pass the nearest one to `attempt` |
| `$formMessages` / `messages()` (Promises, 14 tools) | messages live on the input struct. A tool whose PHP `messages()` returns `[]` gets the catalogue text; if its HTTP struct carries custom messages, it needs its own struct. TODO(port) on each such tool |
| `TransitTool::isCityScoped()`, `cityIdFor()`, `authorizeCity()` | not ported: `authorizeCity` is empty everywhere (PORT NOTE in `audited_tool.rs`) |
| `TransitTool::guardCity($context, $perm, $city)` | `transit_tool::guard_city(&context, perm, city)?` returning `Err(AuthorizationException(format!(..)).into())`; `%s` of a null city prints `unknown` |

## 6. Resources and prompts

| PHP | Rust |
|---|---|
| `#[Name]`, `#[Uri]`, `#[Title]`, `#[Description]` on `extends Resource` | `pub fn resource() -> Resource { Resource { name, title, description, uri, mime_type: "text/plain", handle: \|args, context\| Box::pin(handle(args, context)) } }` |
| `handle(Request $request): Response` returning `Response::text(json_encode($p, JSON_PRETTY_PRINT \| JSON_UNESCAPED_UNICODE \| JSON_UNESCAPED_SLASHES))` | `async fn handle(args: Args, context: Option<AgentContext>) -> laravel::Result<String>` returning `php::json_encode(&payload, JsonFlags::PRETTY_PRINT \| JsonFlags::UNESCAPED_UNICODE \| JsonFlags::UNESCAPED_SLASHES)` (4-space indent) |
| `$request->get('limit')` in a resource | `args.get("limit")`: `params.arguments` of `resources/read` |
| `app(AgentContext::class)` | `context.unwrap_or_else(AgentContext::anonymous)` |
| `$prompts = []` | nothing: `prompts/list` answers `[]`, `prompts/get` errors (server.rs) |

## 7. Servers

| PHP | Rust |
|---|---|
| `#[Name]`, `#[Version]`, `#[Instructions(<<<'MARKDOWN' ... MARKDOWN)]` | `Server { name, version, instructions: INSTRUCTIONS, .. }`. The nowdoc has no final newline. Write it as a normal string with `\n`, or a raw string that ends on the last text line |
| `$tools = [A::class, ...]` | `tools: vec![Entry::Tool(a_tool::tool()), ...]` in the same order |
| `ToolSearch::class => [B::class, ...]` | one entry `tool_search::catalog(vec![b_tool::tool(), ...])` at the same place |
| `$resources = [...]` | `resources: vec![x_resource::resource(), ...]` |
| `runMethodHandle` override (AdminServer) | `audits_refused_calls: true` (PublicServer: `false`) |

## 8. `app/Support/Agents` port plan

None of these files is about `llms.txt` or discovery files: `/llms.txt` is a web route (`routes/web.php:74`, `LlmsTxtController`), owned by `core.md`.

| PHP | Rust | Notes |
|---|---|---|
| `AgentContext.php` | `rust/src/support/agents/agent_context.rs`: `#[derive(Clone)] pub struct AgentContext { pub user: Option<User>, pub token: Option<PersonalAccessToken> }` | The authorizer has no state, so it is not a field. Methods: `r#for(user, token)`, `anonymous()`, `id()`, `token_id()`, `token_name()`, `can(&str)`, `can_any(&[&str])`, `can_all(&[&str])`, `can_in_city(&str, Option<&str>)`, `allowed_transit_cities() -> Option<Vec<String>>`, `abilities() -> Vec<String>`, `authorize(&[&str]) -> laravel::Result<()>` (PHP variadic), `authorize_any(&[&str]) -> laravel::Result<()>`. Denials are `AuthorizationException` with the PHP text |
| `AgentAuthorizer.php` | `agent_authorizer.rs`, module functions `allows`, `allows_in_city`, `effective_abilities`, `can`, `missing`; `mixed $token` is `Option<&PersonalAccessToken>` | token abilities from `token.abilities_list()` (auth.md section 3) |
| `AgentAudit.php` | `agent_audit.rs`: `OUTCOME_OK/DENIED/INVALID/ERROR` consts and `pub async fn record(context: &AgentContext, http: &HttpInfo, tool: &str, outcome: &str, error: Option<&str>, duration_ms: Option<i64>, arguments: &Args)`. Returns `()`: log `mcp.audit.write_failed` and swallow | `mb_substr($e, 0, 2000)`: `php::mb_substr`. Skip when `Mcp::audit_enabled` is false |
| `TokenAbilities.php` | `token_abilities.rs` | already specified in auth.md section 5.4 |
| `TokenIssuer.php`, `ApiTokenIssuer.php`, `InvalidTokenAbilities.php` | services for the token admin page: `token_issuer.rs`, `api_token_issuer.rs`, `#[derive(Debug, thiserror::Error)] #[error("{0}")] pub struct InvalidTokenAbilities(pub String);` | follow auth.md section 5.4 and validation.md 7 |
| `Actor::fromAgent($context)` (`app/Support/Auth/Actor.php:50`, 107 calls) | `pub fn from_agent(context: &AgentContext) -> Actor`: user cloned, channel `agent`, `token_id()`, the context kept | auth.md section 3 delegates it here |
| `app()->instance(AgentContext::class, ...)` in `RequireApiToken` | `request.extensions_mut().insert(AgentContext::r#for(user, token))`; the handler reads `request.extension::<AgentContext>()` (http/http/request.rs:697, 702) | DECISION NEEDED D-M5 (auth.md owns the middleware) |
| `config('mcp.*')` | `#[derive(Clone, Section)] pub struct Mcp { #[env("MCP_ENABLED", default = false)] pub enabled: bool, #[env("MCP_AUDIT_ENABLED", default = true)] pub audit_enabled: bool }`; the redact list and `tool_search` limits are constants | docs/configuration.md#your-own-config-sections, core/config/app.rs:26 |

## 9. Tests

| Pest | Rust (`rust/tests/support/mcp.rs`, owned by `testing.md`) |
|---|---|
| `agentToken($user, $abilities)` binds the context | issue the token, then `AgentContext::r#for(user, token)` for direct calls |
| `callTool(X::class, [...])` (311) | `server::invoke(&x_tool::tool(), args, &call).await.unwrap_or_else(server::to_error_response)` with `Call { context: Some(cx), http: HttpInfo { ip: "127.0.0.1".into(), user_agent: None } }` |
| `toolPayload($r)` / `toolText($r)` / `$r->isError()` | `r.structured()` / `r.text()` / `r.is_error()` |
| `mcpCall($plain, $payload)` | `app.post("/mcp/admin").token(&plain).json(json!({ "jsonrpc": "2.0", "id": 1, .. })).await` (fw/testing/request.rs:218, 293) |
| `mcpSearchToolNames` / `mcpExecuteTool` | decode `result.content[0].text` / split `response.text()` on `\n`, keep the last `data:` line (fw/testing/response.rs:283) |
| `McpToolContractTest` (schema equals rules) | NO EQUIVALENT (validation.md 11). Replace with goldens: `tools/list` (`per_page` 50, every page) for a superadmin token holding every capability, compared byte for byte. Keep its other checks on the registry: every admin tool is `Audited` with a gate, has `IsReadOnly` or `IsDestructive`, and every `delete-*` with `IsDestructive(true)` has `deletion_warning` |
| Wire goldens | DECISION NEEDED D-M2: a PHP test, run with `UPDATE_MCP_FIXTURES=1`, writes `rust/tests/fixtures/mcp/<case>.txt` (status, content type, body) for the cases of 3.2 and 3.3; Rust compares `response.text()` byte for byte |

## 10. API docs (`app/Support/ApiDocs`, Scramble)

| PHP | Port |
|---|---|
| Scramble 0.13.55 (dev dependency) builds OpenAPI 3.1.2 from named `api/v1/*` routes, rules and return types; 15 `ApiDocs` classes are Scramble extensions and PHPDoc markers (`FreeFormJson`) | NO EQUIVALENT, not ported. `PORT NOTE` in the coordinator's log |
| `docs/reference/openapi.json` (3.9 MB, 252 paths, 304 operations), regenerated by `OpenApiSpecTest` with `UPDATE_OPENAPI=1` | stays checked in, unchanged. It is the contract both backends answer to. While PHP lives, PHP regenerates it. After cutover: DECISION NEEDED D-M3 |
| `/docs/api` (UI) and `/docs/api.json`, not registered in production; open in `local`, superadmins elsewhere | `/docs/api.json` serves the checked-in file, read at request time from `concat!(env!("CARGO_MANIFEST_DIR"), "/../docs/reference/openapi.json")` with `tokio::fs::read_to_string`, registered only when not production, 403 unless local or superadmin. UI: DECISION NEEDED D-M4 |
| `tests/Support/Contract.php` (`assertMatchesContract`, 75 calls) | `rust/tests/support/contract.rs`: a line-for-line port of `contractViolations` over `serde_json::Value` (keywords `$ref`, `type`, `enum`, `properties`, `additionalProperties`, `required`, `items`, `anyOf`, `oneOf`, `allOf`; an integral float counts as integer). Do not use a JSON Schema crate: it would also enforce formats and lengths the PHP validator ignores |
| `OpenApiSpecTest`: spec paths start `/v1/`, security markers | new Rust test: every `(method, "/api" + path)` of the spec is in `app.routes().iter()` (`RouteInfo { methods, uri, .. }`, fw/foundation/mod.rs:276, http/routing/table.rs:148; a GET route lists `GET\|HEAD`). The reverse direction needs an allowlist of legacy aliases: Rust has no route names to tell them apart |
| `RouteMapTest` (`docs/reference/routes-api-map.md`) | out of scope; owned by `core.md` |

## 11. Gotchas that break silently

1. Never encode an MCP reply with `serde_json`: PHP writes `\/` and integral floats as integers. `php::json_encode` with `UNESCAPED_UNICODE` for envelopes, `UNESCAPED_SLASHES | UNESCAPED_UNICODE` for `Response::structured` text, no flags for the header-mismatch body.
2. 22 tool descriptions and the admin instructions contain U+2014. The wire needs the character and PORTING.md bans it in source: write `\u{2014}` inside the string literal.
3. `Request` and `Valid<T>` parse a JSON body before the handler and answer bad JSON with their own 400 (http/http/request.rs:819). `mcp_transport` must stay the first route middleware.
4. Tool arguments come from the raw body, so `TrimStrings` and `ConvertEmptyStringsToNull` never touch them: `"  "` stays `"  "`, `""` stays `""`. Never read tool input with `request.parse()`.
5. `json!` keeps key order (`preserve_order`), but `result["k"] = v` on a missing key appends at the end. Build in PHP order.
6. A PHP empty array that is a map prints `[]`, not `{}`. Write `json!([])` where PHP had `[]`.
7. `async { ... ? ... }` blocks for `attempt` need `Ok::<ToolResponse, laravel::Error>(..)` at the end, or inference fails.
8. The closure forms `\|args, context\| Box::pin(run(args, context))` rely on closure-to-`fn` coercion with the return type from the field. UNVERIFIED by a compiler: if it fails, write `fn run_boxed(args: Args, context: AgentContext) -> BoxFut<laravel::Result<ToolResponse>> { Box::pin(run(args, context)) }`.
9. Every awaited future inside `run` must be `Send` (`BoxFut` is `+ Send`). Do not hold a `std::sync::MutexGuard` or `Rc` across an `.await`.
10. `ModelNotFound.model` is the Rust struct name (`GovApp`), from which `describe_missing` makes `gov app` (model-macros/src/model.rs:199). Keep struct names equal to PHP class names.
11. Validation inside tools: a wrong JSON type fails in `serde_json::from_value` and is answered as an internal error, not as a field message, until D4 of validation.md is settled.
12. `confirm` passes only for `true`, `1` and `"1"`; `1.0` and `"true"` do not.
13. `execute_tools` answers JSON (not a stream) when its own arguments fail validation.

## 12. Worked example

`app/Mcp/Tools/Crossings/CrossingsTool.php` (46 lines) and `DeleteCrossingTool.php` (71 lines). `CivicRules::recordId()` is `['id' => 'required|integer|min:1']`; its `RecordIdInput` struct belongs to the civic Rules port (validation.md section 2). Formatted with rustfmt.

```rust
// rust/src/mcp/tools/crossings/crossings_tool.rs

use crate::mcp::json_schema::{JsonSchema, Props};
use crate::mcp::tool::Gate;
use crate::support::permissions::permission_catalogue;

// Shared gate and output schema for Crossings admin tools.
//
// Superadmin-only, like the `superadmin` route middleware on
// the civic routes in `routes/admin.php`, and the token must carry the dataset's
// own capability: a superadmin's token is still a ceiling.

/// `$permissions` and `$superadminOnly` of `CrossingsTool`.
pub fn gate() -> Gate {
  Gate {
    permissions: vec![permission_catalogue::CIVIC_CROSSINGS],
    superadmin_only: true,
    ..Gate::default()
  }
}

pub fn crossing_output_properties(schema: &JsonSchema) -> Props {
  vec![
    ("id".into(), schema.integer()),
    ("slug".into(), schema.string()),
    ("name_ar".into(), schema.string()),
    ("name_en".into(), schema.string().nullable()),
    ("country".into(), schema.string().nullable()),
    ("governorate".into(), schema.string().nullable()),
    ("type".into(), schema.string()),
    ("status".into(), schema.string()),
    ("hours_ar".into(), schema.string().nullable()),
    ("notes_ar".into(), schema.string().nullable()),
    ("phone".into(), schema.string().nullable()),
    ("lat".into(), schema.number().nullable()),
    ("lng".into(), schema.number().nullable()),
    ("sort_order".into(), schema.integer()),
    ("is_active".into(), schema.boolean()),
    ("meta".into(), schema.object(Vec::new()).nullable()),
  ]
}

// PORT STATUS
//   source:     app/Mcp/Tools/Crossings/CrossingsTool.php (46 lines)
//   confidence: high
//   todos:      0
//   notes:      abstract class becomes gate() plus a shared schema helper

// rust/src/mcp/tools/crossings/delete_crossing_tool.rs

use laravel::model::ModelNotFound;
use serde_json::json;

use crate::mcp::json_schema::{self, JsonSchema, Props};
use crate::mcp::tool::{Annotation, Args, Handler, Tool, ToolResponse};
use crate::mcp::tools::audited_tool::{self, confirm_field};
use crate::mcp::tools::concerns::validates_tool_input::validated;
use crate::mcp::tools::crossings::crossings_tool;
use crate::services::civic::civic_rules::RecordIdInput;
use crate::services::civic::{civic_directory, civic_editor};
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
      // $confirmsDeletion = true, with the default deletionWarning().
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
    ("confirm".into(), confirm_field(schema)),
  ]
}

/// `inputRules()` is `CivicRules::recordId()`, which is `RecordIdInput`.
async fn run(args: Args, context: AgentContext) -> laravel::Result<ToolResponse> {
  let validated: RecordIdInput = validated(&args).await?;

  // TODO(port): civic_directory and civic_editor signatures come from the services port.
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
  civic_editor::delete_crossing(&Actor::from_agent(&context), crossing).await?;

  Ok(ToolResponse::Structured(json!({
    "deleted": true,
    "id": id,
    "slug": slug,
  })))
}

// PORT STATUS
//   source:     app/Mcp/Tools/Crossings/DeleteCrossingTool.php (71 lines)
//   confidence: medium
//   todos:      1
//   notes:      needs RecordIdInput (validation.md) and the civic service functions; core in mcp.md
```

## Appendix A: core code (coordinator)

Formatted with rustfmt (parse check only; no compiler ran). Requires `support::php::{json_encode, to_int, JsonFlags}` with `JsonFlags::{NONE, UNESCAPED_UNICODE, UNESCAPED_SLASHES, PRETTY_PRINT}` combinable with `|` (D-M6), crates `base64` and `regex`.

### A.1 `rust/src/mcp/tool.rs`

```rust
// rust/src/mcp/tool.rs: the tool contract of laravel/mcp v1.0.1 (Server\Tool, Response, ResponseFactory)
// with the gate fields of app/Mcp/Tools/AuditedTool.php, as plain data. A tool file returns one `Tool` from `pub fn tool()`.

use std::future::Future;
use std::pin::Pin;

use laravel::errors::Status;
use serde_json::{Map, Value, json};

use crate::mcp::json_schema::{JsonSchema, Props};
use crate::support::agents::agent_context::AgentContext;
use crate::support::php::{self, JsonFlags};

pub type Args = Map<String, Value>;
pub type BoxFut<T> = Pin<Box<dyn Future<Output = T> + Send>>;
/// `AuditedTool::run(Request, AgentContext)`.
pub type Run = fn(Args, AgentContext) -> BoxFut<laravel::Result<ToolResponse>>;
/// `PublicTool::run(Request)`.
pub type PublicRun = fn(Args) -> BoxFut<laravel::Result<ToolResponse>>;
/// `deletionWarning(validatedWithout($request, 'confirm'))`. The function validates, then returns the text.
pub type DeletionWarning = fn(Args) -> BoxFut<laravel::Result<String>>;

/// `Illuminate\Auth\Access\AuthorizationException`.
#[derive(Debug, thiserror::Error, Status)]
#[error("{0}")]
#[status(403)]
pub struct AuthorizationException(pub String);

/// The `#[IsReadOnly]`, `#[IsIdempotent]`, `#[IsDestructive]`, `#[IsOpenWorld]` attributes. The bool is the attribute argument (default true).
#[derive(Clone, Copy)]
pub enum Annotation {
  IsReadOnly(bool),
  IsIdempotent(bool),
  IsDestructive(bool),
  IsOpenWorld(bool),
}

impl Annotation {
  fn entry(self) -> (String, Value) {
    let (key, value) = match self {
      Self::IsReadOnly(value) => ("readOnlyHint", value),
      Self::IsIdempotent(value) => ("idempotentHint", value),
      Self::IsDestructive(value) => ("destructiveHint", value),
      Self::IsOpenWorld(value) => ("openWorldHint", value),
    };
    (key.to_owned(), Value::Bool(value))
  }
}

/// `Response::text()`, `Response::error()`, `Response::structured()`.
#[derive(Debug, Clone)]
pub enum ToolResponse {
  Text(String),
  Error(String),
  Structured(Value),
}

impl ToolResponse {
  pub fn is_error(&self) -> bool {
    matches!(self, Self::Error(_))
  }

  /// `(string) $response->content()`, the Pest helper `toolText`.
  pub fn text(&self) -> String {
    match self {
      Self::Text(text) | Self::Error(text) => text.clone(),
      Self::Structured(value) => php::json_encode(value, JsonFlags::UNESCAPED_SLASHES | JsonFlags::UNESCAPED_UNICODE),
    }
  }

  /// `$factory->getStructuredContent()`, the Pest helper `toolPayload`.
  pub fn structured(&self) -> Option<&Value> {
    match self {
      Self::Structured(value) => Some(value),
      _ => None,
    }
  }

  /// `ToolInvoker::serializable()`: `content`, `isError`, then `structuredContent`.
  pub fn to_result(&self) -> Value {
    let mut result = json!({ "content": [{ "type": "text", "text": self.text() }], "isError": self.is_error() });
    if let Self::Structured(value) = self {
      result["structuredContent"] = value.clone();
    }
    result
  }
}

/// `$permissions`, `$anyPermissions`, `$superadminOnly`. A group base class becomes `pub fn gate() -> Gate`.
#[derive(Clone, Default)]
pub struct Gate {
  pub permissions: Vec<&'static str>,
  pub any_permissions: Vec<&'static str>,
  pub superadmin_only: bool,
}

pub enum Handler {
  /// `extends AuditedTool`. `deletion_warning` is `Some` exactly when PHP sets `$confirmsDeletion = true`.
  Audited {
    gate: Gate,
    deletion_warning: Option<DeletionWarning>,
    run: Run,
  },
  /// `extends PublicTool`.
  Public(PublicRun),
  /// The package tools `search_tools` and `execute_tools` (tool_search.rs).
  SearchTools,
  ExecuteTools,
}

pub struct Tool {
  /// `#[Name]`.
  pub name: &'static str,
  /// `#[Title]`.
  pub title: &'static str,
  /// `#[Description]`. PHP `'a'.'b'` becomes `concat!("a", "b")`.
  pub description: &'static str,
  /// The `#[Is*]` attributes, in PHP order.
  pub annotations: &'static [Annotation],
  pub schema: fn(&JsonSchema) -> Props,
  /// `outputSchema()`, or `json_schema::none`.
  pub output_schema: fn(&JsonSchema) -> Props,
  pub handler: Handler,
}

impl Tool {
  /// `Tool::toArray()`: the `tools/list` entry.
  pub fn to_array(&self) -> Value {
    let schema = JsonSchema;
    let mut input = schema.object((self.schema)(&schema)).to_value();
    if input.get("properties").is_none() {
      input["properties"] = json!({});
    }
    let annotations: Map<String, Value> = self.annotations.iter().map(|annotation| annotation.entry()).collect();
    let mut result = json!({
      "name": self.name,
      "title": self.title,
      "description": self.description,
      "inputSchema": input,
      "annotations": annotations,
    });
    let output = schema.object((self.output_schema)(&schema)).to_value();
    if output.get("properties").is_some() {
      result["outputSchema"] = output;
    }
    result
  }
}
```

### A.2 `rust/src/mcp/json_schema.rs`

```rust
// rust/src/mcp/json_schema.rs: port of Illuminate\JsonSchema (laravel/framework 13), the builder of tool schemas.
// PORT NOTE: to_value writes keys in the order of Serializer::serialize (PHP property order): title, description,
// default, enum, the type's own keys, `type`, then `required`. Unset keys are left out, as PHP drops nulls.

use serde_json::{Map, Value, json};

/// The `array<string, Type>` that `schema()` and `outputSchema()` return.
pub type Props = Vec<(String, Type)>;

/// The `$schema` argument of `schema()` and `outputSchema()`.
pub struct JsonSchema;

/// The serialized keys in PHP order. `min` and `max` are renamed by type in `to_value`.
const ORDER: [&str; 11] = [
  "title",
  "description",
  "default",
  "enum",
  "min",
  "max",
  "pattern",
  "format",
  "items",
  "uniqueItems",
  "additionalProperties",
];

#[derive(Clone)]
pub struct Type {
  kind: &'static str,
  required: bool,
  nullable: bool,
  keys: Map<String, Value>,
  properties: Props,
}

/// The `outputSchema()` of a tool that does not override it.
pub fn none(_schema: &JsonSchema) -> Props {
  Vec::new()
}

impl JsonSchema {
  fn make(&self, kind: &'static str) -> Type {
    Type {
      kind,
      required: false,
      nullable: false,
      keys: Map::new(),
      properties: Vec::new(),
    }
  }

  pub fn string(&self) -> Type {
    self.make("string")
  }

  pub fn integer(&self) -> Type {
    self.make("integer")
  }

  pub fn number(&self) -> Type {
    self.make("number")
  }

  pub fn boolean(&self) -> Type {
    self.make("boolean")
  }

  pub fn array(&self) -> Type {
    self.make("array")
  }

  /// `$schema->object([...])`. `$schema->object()` is `schema.object(Vec::new())`.
  pub fn object(&self, properties: Props) -> Type {
    Type {
      properties,
      ..self.make("object")
    }
  }
}

impl Type {
  fn set(mut self, key: &str, value: impl Into<Value>) -> Self {
    self.keys.insert(key.to_owned(), value.into());
    self
  }

  pub fn required(mut self) -> Self {
    self.required = true;
    self
  }

  pub fn nullable(mut self) -> Self {
    self.nullable = true;
    self
  }

  pub fn title(self, value: impl Into<String>) -> Self {
    self.set("title", value.into())
  }

  pub fn description(self, value: impl Into<String>) -> Self {
    self.set("description", value.into())
  }

  pub fn default(self, value: impl Into<Value>) -> Self {
    self.set("default", value)
  }

  pub fn r#enum<V: Into<Value>>(self, values: impl IntoIterator<Item = V>) -> Self {
    self.set("enum", values.into_iter().map(Into::into).collect::<Vec<Value>>())
  }

  /// `minLength` on a string, `minItems` on an array, `minimum` on a number.
  pub fn min(self, value: impl Into<Value>) -> Self {
    self.set("min", value)
  }

  /// `maxLength` on a string, `maxItems` on an array, `maximum` on a number.
  pub fn max(self, value: impl Into<Value>) -> Self {
    self.set("max", value)
  }

  pub fn pattern(self, value: impl Into<String>) -> Self {
    self.set("pattern", value.into())
  }

  pub fn format(self, value: impl Into<String>) -> Self {
    self.set("format", value.into())
  }

  pub fn items(self, item: Type) -> Self {
    self.set("items", item.to_value())
  }

  pub fn unique(self) -> Self {
    self.set("uniqueItems", true)
  }

  pub fn without_additional_properties(self) -> Self {
    self.set("additionalProperties", false)
  }

  pub fn to_value(&self) -> Value {
    let (min, max) = match self.kind {
      "string" => ("minLength", "maxLength"),
      "array" => ("minItems", "maxItems"),
      _ => ("minimum", "maximum"),
    };
    let mut out = Map::new();
    for key in ORDER {
      if let Some(value) = self.keys.get(key) {
        let name = match key {
          "min" => min,
          "max" => max,
          other => other,
        };
        out.insert(name.to_owned(), value.clone());
      }
    }
    if !self.properties.is_empty() {
      let properties: Map<String, Value> = self.properties.iter().map(|(key, kind)| (key.clone(), kind.to_value())).collect();
      out.insert("properties".into(), Value::Object(properties));
    }
    out.insert("type".into(), if self.nullable { json!([self.kind, "null"]) } else { self.kind.into() });
    let required: Vec<Value> = self
      .properties
      .iter()
      .filter(|(_, kind)| kind.required)
      .map(|(key, _)| key.clone().into())
      .collect();
    if !required.is_empty() {
      out.insert("required".into(), Value::Array(required));
    }
    Value::Object(out)
  }
}
```

### A.3 `rust/src/mcp/server.rs`

```rust
// rust/src/mcp/server.rs: port of laravel/mcp v1.0.1 as this app uses it: Server::handle and send,
// Server\Transport\HttpTransport, Server\Methods\*, ToolInvoker, ServerContext::tools, CursorPaginator,
// and Middleware\ValidateMcpHeaders. The PHP goldens in rust/tests/fixtures/mcp pin every byte.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use laravel::http::{IntoResponse, Response};
use laravel::validation::InvalidInput;
use serde_json::{Map, Value, json};

use crate::mcp::tool::{Args, AuthorizationException, BoxFut, Handler, Tool, ToolResponse};
use crate::mcp::tools::{audited_tool, public_tool};
use crate::mcp::{servers::admin_server, tool_search};
use crate::support::agents::agent_context::AgentContext;
use crate::support::php::{self, JsonFlags};

/// `ProtocolVersion::serverSupported()`.
pub const PROTOCOL_VERSION: &str = "2026-07-28";
/// `ProtocolVersion::initializeSupported()`.
const INITIALIZE_VERSIONS: [&str; 2] = ["2025-11-25", "2025-06-18"];
const META_PROTOCOL_VERSION: &str = "io.modelcontextprotocol/protocolVersion";
const META_CLIENT_CAPABILITIES: &str = "io.modelcontextprotocol/clientCapabilities";
const METHODS: [&str; 12] = [
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/read",
  "resources/templates/list",
  "prompts/list",
  "prompts/get",
  "completion/complete",
  "server/discover",
  "initialize",
  "ping",
  "subscriptions/listen",
];
const CACHEABLE: [&str; 6] = [
  "server/discover",
  "tools/list",
  "prompts/list",
  "resources/list",
  "resources/templates/list",
  "resources/read",
];

pub struct HttpInfo {
  pub ip: String,
  pub user_agent: Option<String>,
}

/// One entry of `$tools`. `ToolSearch::class => [...]` is `tool_search::catalog(vec![...])`.
pub enum Entry {
  Tool(Tool),
  Catalog { search: Tool, execute: Tool, tools: Vec<Tool> },
}

/// A `Server\Resource`. `handle` returns the text of `Response::text()`.
pub struct Resource {
  pub name: &'static str,
  pub title: &'static str,
  pub description: &'static str,
  pub uri: &'static str,
  pub mime_type: &'static str,
  pub handle: fn(Args, Option<AgentContext>) -> BoxFut<laravel::Result<String>>,
}

pub struct Server {
  pub name: &'static str,
  pub version: &'static str,
  pub instructions: &'static str,
  pub tools: Vec<Entry>,
  pub resources: Vec<Resource>,
  /// AdminServer overrides runMethodHandle to audit refused tools/call.
  pub audits_refused_calls: bool,
}

pub struct Call {
  pub context: Option<AgentContext>,
  pub http: HttpInfo,
}

/// `JsonRpcException`. The id is kept only when it is a string or an integer.
pub struct Failure {
  id: Option<Value>,
  code: i64,
  message: String,
  data: Option<Value>,
}

enum Reply {
  Accepted,
  One(Value),
  Stream(Vec<Value>),
}

impl Failure {
  fn new(id: &Option<Value>, code: i64, message: impl Into<String>) -> Self {
    Self {
      id: id.clone(),
      code,
      message: message.into(),
      data: None,
    }
  }

  fn to_value(&self) -> Value {
    let mut message = json!({ "jsonrpc": "2.0" });
    if let Some(id) = &self.id {
      message["id"] = id.clone();
    }
    message["error"] = json!({ "code": self.code, "message": self.message });
    if let Some(data) = &self.data {
      message["error"]["data"] = data.clone();
    }
    message
  }
}

impl Resource {
  fn to_array(&self) -> Value {
    json!({ "name": self.name, "title": self.title, "description": self.description, "mimeType": self.mime_type, "uri": self.uri })
  }
}

impl Server {
  fn info(&self) -> Value {
    json!({ "name": self.name, "version": self.version })
  }

  /// `ServerContext::tools()`: the direct tools and, at the catalogue's place, search_tools and execute_tools, then `shouldRegister`.
  pub fn tools(&self, context: Option<&AgentContext>) -> Vec<&Tool> {
    let mut tools = Vec::new();
    for entry in &self.tools {
      match entry {
        Entry::Tool(tool) => tools.push(tool),
        Entry::Catalog { search, execute, .. } => tools.extend([search, execute]),
      }
    }
    tools.retain(|tool| eligible(tool, context));
    tools
  }

  /// `collect($this->tools)->flatten()`: every tool, the catalogue's too, without search_tools and execute_tools.
  pub fn all_tools(&self) -> impl Iterator<Item = &Tool> {
    self.tools.iter().flat_map(|entry| match entry {
      Entry::Tool(tool) => std::slice::from_ref(tool),
      Entry::Catalog { tools, .. } => tools.as_slice(),
    })
  }

  /// The `ToolSearch` catalogue, unfiltered.
  pub fn catalog(&self) -> &[Tool] {
    self
      .tools
      .iter()
      .find_map(|entry| {
        if let Entry::Catalog { tools, .. } = entry {
          Some(tools.as_slice())
        } else {
          None
        }
      })
      .unwrap_or(&[])
  }
}

/// `Primitive::eligibleForRegistration()`.
pub fn eligible(tool: &Tool, context: Option<&AgentContext>) -> bool {
  match &tool.handler {
    Handler::Audited { gate, .. } => audited_tool::should_register(gate, context),
    _ => true,
  }
}

/// `Server::handle()` plus `HttpTransport::run()`: status 202 for a notification, 404 for -32601, 500 for -32603, 400 for other errors.
pub async fn handle(server: &Server, raw: &[u8], call: &Call) -> Response {
  let reply = dispatch(server, raw, call).await.unwrap_or_else(|failure| Reply::One(failure.to_value()));
  match reply {
    Reply::Accepted => "".with_status(202).with_header("content-type", "application/json"),
    Reply::One(message) => {
      let status: u16 = match message.get("error").map(|error| error.get("code").and_then(Value::as_i64)) {
        None => 200,
        Some(Some(-32601)) => 404,
        Some(Some(-32603)) => 500,
        Some(_) => 400,
      };
      encode(&message).with_status(status).with_header("content-type", "application/json")
    }
    Reply::Stream(messages) => messages
      .iter()
      .map(|message| format!("data: {}\n\n", encode(message)))
      .collect::<String>()
      .with_headers([("content-type", "text/event-stream; charset=utf-8"), ("x-accel-buffering", "no")]),
  }
}

/// `JsonRpcResponse::toJson()`: `json_encode($message, JSON_UNESCAPED_UNICODE)`, so `/` is written as `\/`.
fn encode(message: &Value) -> String {
  php::json_encode(message, JsonFlags::UNESCAPED_UNICODE)
}

/// PHP `is_array($v) && ($v === [] || ! array_is_list($v))`: a JSON object, or `[]`.
fn is_object(value: &Value) -> bool {
  value.is_object() || value.as_array().is_some_and(Vec::is_empty)
}

fn object_of(value: Option<&Value>) -> Map<String, Value> {
  value.and_then(Value::as_object).cloned().unwrap_or_default()
}

/// The Throwable branch of `Server::handle()`. PORT NOTE: with APP_DEBUG PHP rethrows to the error page.
fn internal(id: &Option<Value>) -> Failure {
  Failure::new(id, -32603, "Something went wrong while processing the request.")
}

async fn dispatch(server: &Server, raw: &[u8], call: &Call) -> Result<Reply, Failure> {
  let message: Value =
    serde_json::from_slice(raw).map_err(|_| Failure::new(&None, -32700, "Parse error: Invalid JSON was received by the server."))?;
  let object = match message {
    Value::Object(object) => object,
    // A JSON list has no `id`, so PHP reads it as a notification and rejects it there.
    Value::Array(_) => Map::new(),
    // PHP passes the scalar to a typed parameter and answers the TypeError.
    _ => return Err(internal(&None)),
  };
  let Some(id) = object.get("id").filter(|id| !id.is_null()).cloned() else {
    notification(&object)?;
    return Ok(Reply::Accepted);
  };
  if !(id.is_i64() || id.is_string()) {
    return Err(Failure::new(&None, -32600, "Invalid Request: The [id] member must be a string, number."));
  }
  let id = Some(id);
  if object.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
    return Err(Failure::new(&id, -32600, "Invalid Request: The [jsonrpc] member must be exactly [2.0]."));
  }
  let Some(method) = object.get("method").and_then(Value::as_str).map(str::to_owned) else {
    return Err(Failure::new(
      &id,
      -32600,
      "Invalid Request: The [method] member is required and must be a string.",
    ));
  };
  if object.get("params").is_some_and(|params| !is_object(params)) {
    return Err(Failure::new(&id, -32602, "Invalid params: The [params] member must be an object."));
  }
  let params = object_of(object.get("params"));
  let meta = object_of(params.get("_meta").filter(|meta| is_object(meta)));
  if meta.contains_key(META_PROTOCOL_VERSION) || meta.contains_key(META_CLIENT_CAPABILITIES) {
    validate_protocol_meta(&id, &meta)?;
  }
  if !METHODS.contains(&method.as_str()) {
    return Err(Failure::new(&id, -32601, format!("The method [{method}] was not found.")));
  }
  if method == "tools/call" && server.audits_refused_calls {
    admin_server::audit_refused_calls(server, &params, call).await;
  }
  // Server::runMethodHandle() builds the tool Request before any method runs.
  if params.get("arguments").is_some_and(|arguments| !is_object(arguments)) {
    return Err(Failure::new(&id, -32602, "Invalid params: The [arguments] member must be an object."));
  }
  let args = object_of(params.get("arguments"));
  let context = call.context.as_ref();
  let result = match method.as_str() {
    "initialize" => {
      let requested = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .filter(|version| INITIALIZE_VERSIONS.contains(version));
      json!({
        "protocolVersion": requested.unwrap_or(INITIALIZE_VERSIONS[0]),
        "capabilities": capabilities(),
        "serverInfo": server.info(),
        "instructions": server.instructions,
      })
    }
    "server/discover" => json!({ "supportedVersions": [PROTOCOL_VERSION], "capabilities": capabilities(), "instructions": server.instructions }),
    "ping" => json!({}),
    "tools/list" => paginate(server.tools(context).iter().map(|tool| tool.to_array()).collect(), &params, "tools", &id)?,
    "resources/list" => paginate(server.resources.iter().map(Resource::to_array).collect(), &params, "resources", &id)?,
    "resources/templates/list" => paginate(Vec::new(), &params, "resourceTemplates", &id)?,
    "prompts/list" => paginate(Vec::new(), &params, "prompts", &id)?,
    "prompts/get" => return Err(Failure::new(&id, -32602, missing_or_unknown(params.get("name"), "name", "Prompt"))),
    "completion/complete" => return Err(Failure::new(&id, -32601, "Server does not support completions capability.")),
    "resources/read" => read_resource(server, &params, args, call, &id).await?,
    "subscriptions/listen" => {
      let ack = json!({
        "jsonrpc": "2.0",
        "method": "notifications/subscriptions/acknowledged",
        "params": { "_meta": { "io.modelcontextprotocol/subscriptionId": id }, "notifications": {} },
      });
      let result = json!({ "_meta": { "io.modelcontextprotocol/subscriptionId": id } });
      return Ok(Reply::Stream(vec![ack, result_message(server, &method, &params, &id, result)]));
    }
    _ => return call_tool(server, &params, args, call, &id).await,
  };
  Ok(Reply::One(result_message(server, &method, &params, &id, result)))
}

/// `JsonRpcNotification::from()`. A valid notification gets 202 and no body.
fn notification(object: &Map<String, Value>) -> Result<(), Failure> {
  if object.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
    return Err(Failure::new(&None, -32600, "Invalid Request: Invalid JSON-RPC version. Must be \"2.0\"."));
  }
  if object.get("method").and_then(Value::as_str).is_none() {
    return Err(Failure::new(
      &None,
      -32600,
      "Invalid Request: Invalid or missing \"method\". Must be a string.",
    ));
  }
  if object.get("params").is_some_and(|params| !is_object(params)) {
    return Err(Failure::new(&None, -32602, "Invalid params: The [params] member must be an object."));
  }
  Ok(())
}

/// `Server::validateProtocolMeta()`.
fn validate_protocol_meta(id: &Option<Value>, meta: &Map<String, Value>) -> Result<(), Failure> {
  let missing = |key: &str| {
    Failure::new(
      id,
      -32602,
      format!("Invalid params: The request [_meta] is missing the required [{key}] member."),
    )
  };
  let Some(requested) = meta.get(META_PROTOCOL_VERSION).and_then(Value::as_str) else {
    return Err(missing(META_PROTOCOL_VERSION));
  };
  if !meta.get(META_CLIENT_CAPABILITIES).is_some_and(is_object) {
    return Err(missing(META_CLIENT_CAPABILITIES));
  }
  if requested != PROTOCOL_VERSION {
    let data = json!({ "supported": [PROTOCOL_VERSION], "requested": requested });
    return Err(Failure {
      data: Some(data),
      ..Failure::new(id, -32022, "Unsupported protocol version")
    });
  }
  Ok(())
}

fn capabilities() -> Value {
  json!({ "tools": { "listChanged": false }, "resources": { "listChanged": false }, "prompts": { "listChanged": false } })
}

/// `Server::send()`: `resultType` first, the cache hints of a cacheable method, the result, then `_meta.serverInfo`.
fn result_message(server: &Server, method: &str, params: &Map<String, Value>, id: &Option<Value>, result: Value) -> Value {
  let mut result = result.as_object().cloned().unwrap_or_default();
  let meta = result.entry("_meta").or_insert_with(|| json!({}));
  meta["io.modelcontextprotocol/serverInfo"] = server.info();
  let mut wrapped = Map::new();
  wrapped.insert("resultType".into(), "complete".into());
  let set = |key: &str| params.get(key).is_some_and(|value| !value.is_null());
  if CACHEABLE.contains(&method) && !set("inputResponses") && !set("requestState") {
    wrapped.insert("ttlMs".into(), 0.into());
    wrapped.insert("cacheScope".into(), "private".into());
  }
  wrapped.extend(result);
  json!({ "jsonrpc": "2.0", "id": id, "result": wrapped })
}

/// `CursorPaginator::paginate()` with `ServerContext::perPage()` (15 by default, at most 50).
fn paginate(items: Vec<Value>, params: &Map<String, Value>, key: &str, id: &Option<Value>) -> Result<Value, Failure> {
  let per_page = match params.get("per_page") {
    None | Some(Value::Null) => 15,
    // PORT NOTE: PHP's `?int` parameter (strict_types) turns any other type into a TypeError.
    Some(value) => value.as_i64().ok_or_else(|| internal(id))?,
  }
  .min(50);
  let offset = cursor_offset(params.get("cursor"));
  let count = items.len() as i64;
  let start = offset.min(count);
  // Collection::slice() follows array_slice(): a negative length stops that far from the end.
  let end = if per_page >= 0 {
    (start + per_page).min(count)
  } else {
    (count + per_page).max(start)
  };
  let mut result = Map::new();
  result.insert(key.into(), Value::Array(items[start as usize..end as usize].to_vec()));
  if count > offset + per_page {
    result.insert(
      "nextCursor".into(),
      STANDARD.encode(format!("{{\"offset\":{}}}", offset + per_page)).into(),
    );
  }
  Ok(Value::Object(result))
}

/// `getStartOffsetFromCursor()`: base64 of `{"offset":N}`; anything else starts at 0.
fn cursor_offset(cursor: Option<&Value>) -> i64 {
  let Some(Value::String(cursor)) = cursor else { return 0 };
  let Ok(bytes) = STANDARD.decode(cursor) else { return 0 };
  let Ok(Value::Object(data)) = serde_json::from_slice::<Value>(&bytes) else {
    return 0;
  };
  let offset = match data.get("offset") {
    Some(Value::Number(number)) => number.as_i64().or_else(|| number.as_f64().map(|float| float as i64)).unwrap_or(0),
    Some(Value::String(text)) => php::to_int(text),
    Some(Value::Bool(flag)) => i64::from(*flag),
    _ => 0,
  };
  offset.max(0)
}

/// `ResolvesPrompts` and `ResolvesResources` messages. PORT NOTE: a non-string name prints as JSON.
fn missing_or_unknown(value: Option<&Value>, key: &str, kind: &str) -> String {
  match value.map(|value| value.as_str().map_or_else(|| value.to_string(), str::to_owned)) {
    Some(name) if !name.is_empty() && name != "0" => format!("{kind} [{name}] not found."),
    _ => format!("Missing [{key}] parameter."),
  }
}

/// `Methods\ReadResource`. It is not Errable, so failures become JSON-RPC errors.
async fn read_resource(server: &Server, params: &Map<String, Value>, args: Args, call: &Call, id: &Option<Value>) -> Result<Value, Failure> {
  let uri = params.get("uri").and_then(Value::as_str).unwrap_or_default();
  let Some(resource) = server.resources.iter().find(|resource| !uri.is_empty() && resource.uri == uri) else {
    return Err(Failure::new(id, -32602, missing_or_unknown(params.get("uri"), "uri", "Resource")));
  };
  match (resource.handle)(args, call.context.clone()).await {
    Ok(text) => Ok(json!({ "contents": [{ "text": text, "uri": uri, "mimeType": resource.mime_type }] })),
    Err(error) => match error.downcast_ref::<InvalidInput>() {
      Some(invalid) => Err(Failure::new(id, -32602, validation_messages(invalid))),
      None => Err(Failure::new(id, -32603, error_message(error))),
    },
  }
}

/// `Methods\CallTool` and `ToolInvoker`. execute_tools returns a list in PHP, so its answer is an event stream.
async fn call_tool(server: &Server, params: &Map<String, Value>, args: Args, call: &Call, id: &Option<Value>) -> Result<Reply, Failure> {
  let name = params.get("name").filter(|name| !name.is_null());
  let Some(tool) = name.and_then(|name| {
    server
      .tools(call.context.as_ref())
      .into_iter()
      .find(|tool| name.as_str() == Some(tool.name))
  }) else {
    let message = match name {
      None => "Missing [name] parameter.".to_owned(),
      Some(name) => format!("Tool [{}] not found.", name.as_str().map_or_else(|| name.to_string(), str::to_owned)),
    };
    return Err(Failure::new(id, -32602, message));
  };
  let response = match tool.handler {
    Handler::SearchTools => tool_search::search(server, args, call).await,
    Handler::ExecuteTools => tool_search::execute(server, args, call).await,
    _ => invoke(tool, args, call).await,
  };
  let stream = matches!(tool.handler, Handler::ExecuteTools) && response.is_ok();
  let message = result_message(server, "tools/call", params, id, response.unwrap_or_else(to_error_response).to_result());
  Ok(if stream { Reply::Stream(vec![message]) } else { Reply::One(message) })
}

/// A catalogue or direct tool's `handle()`. Also the Rust form of the Pest helper `callTool`.
pub async fn invoke(tool: &Tool, args: Args, call: &Call) -> laravel::Result<ToolResponse> {
  match &tool.handler {
    Handler::Audited { gate, deletion_warning, run } => {
      let context = call.context.clone().unwrap_or_else(AgentContext::anonymous);
      Ok(audited_tool::handle(tool.name, gate, *deletion_warning, *run, args, context, &call.http).await)
    }
    Handler::Public(run) => public_tool::handle(*run, args).await,
    Handler::SearchTools | Handler::ExecuteTools => Err(laravel::Error::msg("catalogue tools are not catalogued")),
  }
}

/// `InteractsWithResponses::toErrorResponse()`.
pub fn to_error_response(error: laravel::Error) -> ToolResponse {
  if let Some(invalid) = error.downcast_ref::<InvalidInput>() {
    return ToolResponse::Error(validation_messages(invalid));
  }
  if let Some(denied) = error.downcast_ref::<AuthorizationException>() {
    return ToolResponse::Error(denied.0.clone());
  }
  ToolResponse::Error(error_message(error))
}

/// `ValidationMessages::from()`: every message, joined by one space.
pub fn validation_messages(invalid: &InvalidInput) -> String {
  let messages: Vec<&str> = invalid.errors().values().flatten().map(String::as_str).collect();
  if messages.is_empty() {
    "The given data was invalid.".to_owned()
  } else {
    messages.join(" ")
  }
}

/// `toErrorMessage()`: the message in debug mode, else report it and hide it.
fn error_message(error: laravel::Error) -> String {
  if laravel::config().app.debug {
    return error.to_string();
  }
  laravel::report(error);
  "An internal server error occurred.".to_owned()
}

/// `Middleware\ValidateMcpHeaders`: the 400 body when a 2026-07-28 request's headers disagree with its body.
pub fn validate_mcp_headers(raw: &[u8], header: impl Fn(&str) -> Option<String>) -> Option<String> {
  let Ok(Value::Object(body)) = serde_json::from_slice::<Value>(raw) else {
    return None;
  };
  let id = body.get("id").filter(|id| !id.is_null())?;
  let method = body.get("method").and_then(Value::as_str)?;
  let params = body.get("params").and_then(Value::as_object);
  let meta = object_of(params.and_then(|params| params.get("_meta")).filter(|meta| is_object(meta)));
  if !meta.contains_key(META_PROTOCOL_VERSION) && !meta.contains_key(META_CLIENT_CAPABILITIES) {
    return None;
  }
  let name_key = match method {
    "tools/call" | "prompts/get" => Some("name"),
    "resources/read" => Some("uri"),
    _ => None,
  };
  let name = name_key.and_then(|key| params?.get(key)).and_then(Value::as_str);
  let version = meta.get(META_PROTOCOL_VERSION).and_then(Value::as_str);
  let mismatch = header_mismatch(&header, "MCP-Protocol-Version", version, true)
    .or_else(|| header_mismatch(&header, "Mcp-Method", Some(method), true))
    .or_else(|| header_mismatch(&header, "Mcp-Name", name, name_key.is_some()))?;
  let message = json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32020, "message": mismatch } });
  // response()->json() encodes with no flags.
  Some(php::json_encode(&message, JsonFlags::NONE))
}

fn header_mismatch(header: &impl Fn(&str) -> Option<String>, name: &str, expected: Option<&str>, required: bool) -> Option<String> {
  let Some(value) = header(name).filter(|value| !value.is_empty()) else {
    return required.then(|| format!("Header mismatch: The [{name}] header is required."));
  };
  // HeaderValue::fromHeader(): only Mcp-Name may arrive as `=?base64?...?=`.
  let decoded = (name == "Mcp-Name")
    .then(|| value.strip_prefix("=?base64?")?.strip_suffix("?="))
    .flatten()
    .and_then(|encoded| STANDARD.decode(encoded).ok())
    .and_then(|bytes| String::from_utf8(bytes).ok());
  let value = decoded.unwrap_or(value);
  match expected {
    Some(expected) if expected != value => Some(format!(
      "Header mismatch: The [{name}] header value [{value}] does not match the request body value [{expected}]."
    )),
    _ => None,
  }
}
```

### A.4 `rust/src/mcp/tools/audited_tool.rs`

```rust
// rust/src/mcp/tools/audited_tool.rs: port of app/Mcp/Tools/AuditedTool.php (handle, shouldRegister, authorize,
// classify, audit, describeMissing, describeValidation). PORT NOTE: cityIdFor, isCityScoped and authorizeCity are
// not ported: authorizeCity is empty in every class, so the three never change an answer.

use std::time::Instant;

use laravel::model::ModelNotFound;
use laravel::validation::InvalidInput;
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::exceptions::domain_action_exception::DomainActionException;
use crate::mcp::json_schema::{JsonSchema, Type};
use crate::mcp::server::HttpInfo;
use crate::mcp::tool::{Args, AuthorizationException, DeletionWarning, Gate, Run, ToolResponse};
use crate::mcp::tools::concerns::validates_tool_input::validated;
use crate::support::agents::agent_audit;
use crate::support::agents::agent_context::AgentContext;

pub const DELETION_WARNING: &str = concat!(
  "Refusing to delete: nothing was deleted. This delete is permanent and cannot be undone. ",
  "Verify the id with the matching list or get tool, then call again with confirm=true."
);

pub async fn handle(
  name: &'static str,
  gate: &Gate,
  deletion_warning: Option<DeletionWarning>,
  run: Run,
  args: Args,
  context: AgentContext,
  http: &HttpInfo,
) -> ToolResponse {
  let started = Instant::now();
  let (response, outcome, error) = match attempt(gate, deletion_warning, run, args.clone(), context.clone()).await {
    Ok(response) => {
      let (outcome, reason) = classify(&response);
      (response, outcome, reason)
    }
    Err(error) => translate(error),
  };
  let duration_ms = (started.elapsed().as_secs_f64() * 1000.0).round() as i64;
  agent_audit::record(&context, http, name, outcome, error.as_deref(), Some(duration_ms), &args).await;
  response
}

async fn attempt(
  gate: &Gate,
  deletion_warning: Option<DeletionWarning>,
  run: Run,
  args: Args,
  context: AgentContext,
) -> laravel::Result<ToolResponse> {
  authorize(&context, gate)?;
  // unconfirmedDeletion(): only true, 1 and "1" confirm.
  if let Some(warning) = deletion_warning
    && !matches!(args.get("confirm"), Some(Value::Bool(true)))
    && args.get("confirm").and_then(Value::as_i64) != Some(1)
    && args.get("confirm").and_then(Value::as_str) != Some("1")
  {
    return Ok(ToolResponse::Error(warning(args).await?));
  }
  run(args, context).await
}

/// `confirmField()`: the `confirm` property of a tool that sets `$confirmsDeletion`.
pub fn confirm_field(schema: &JsonSchema) -> Type {
  schema
    .boolean()
    .description(
      "Must be true: this delete is permanent and cannot be undone. Any other value is answered with what would be deleted, and deletes nothing.",
    )
    .required()
}

/// The default `deletionWarning()`: validate without `confirm`, then refuse.
pub async fn default_deletion_warning<T: laravel::validation::Validate + DeserializeOwned>(args: Args) -> laravel::Result<String> {
  let _input: T = validated(&args).await?;
  Ok(DELETION_WARNING.to_owned())
}

pub fn should_register(gate: &Gate, context: Option<&AgentContext>) -> bool {
  if gate.any_permissions.is_empty() && gate.permissions.is_empty() && !gate.superadmin_only {
    return true;
  }
  let Some(context) = context else { return true };
  if gate.superadmin_only && !owner_is_super_admin(context) {
    return false;
  }
  if gate.any_permissions.is_empty() {
    context.can_all(&gate.permissions)
  } else {
    context.can_any(&gate.any_permissions)
  }
}

fn authorize(context: &AgentContext, gate: &Gate) -> laravel::Result<()> {
  if gate.superadmin_only && !owner_is_super_admin(context) {
    return Err(AuthorizationException("Permission denied: this tool requires an authenticated superadmin API token.".into()).into());
  }
  if !gate.any_permissions.is_empty() {
    if !context.can_any(&gate.any_permissions) {
      context.authorize_any(&gate.any_permissions)?;
    }
  } else if !gate.permissions.is_empty() {
    context.authorize(&gate.permissions)?;
  }
  Ok(())
}

fn owner_is_super_admin(context: &AgentContext) -> bool {
  context.token.is_some() && context.user.as_ref().is_some_and(|user| user.is_super_admin() && !user.is_banned)
}

fn classify(response: &ToolResponse) -> (&'static str, Option<String>) {
  match response {
    ToolResponse::Error(text) => (agent_audit::OUTCOME_ERROR, (!text.is_empty()).then(|| text.clone())),
    _ => (agent_audit::OUTCOME_OK, None),
  }
}

/// The catch blocks of `handle()`, in PHP order.
fn translate(error: laravel::Error) -> (ToolResponse, &'static str, Option<String>) {
  if let Some(denied) = error.downcast_ref::<AuthorizationException>() {
    return (ToolResponse::Error(denied.0.clone()), agent_audit::OUTCOME_DENIED, Some(denied.0.clone()));
  }
  if let Some(invalid) = error.downcast_ref::<InvalidInput>() {
    return (
      ToolResponse::Error(describe_validation(invalid)),
      agent_audit::OUTCOME_INVALID,
      Some(invalid.to_string()),
    );
  }
  // TODO(port): D2 (php-to-rust.md). Option A: one struct whose `class` names the PHP subclass.
  if let Some(refused) = error.downcast_ref::<DomainActionException>() {
    let outcome = if refused.class == "ActionNotAllowed" {
      agent_audit::OUTCOME_DENIED
    } else {
      agent_audit::OUTCOME_ERROR
    };
    return (ToolResponse::Error(refused.message.clone()), outcome, Some(refused.message.clone()));
  }
  if let Some(missing) = error.downcast_ref::<ModelNotFound>() {
    let message = describe_missing(missing);
    return (ToolResponse::Error(message.clone()), agent_audit::OUTCOME_ERROR, Some(message));
  }
  let message = error.to_string();
  laravel::report(error);
  (
    ToolResponse::Error("The action could not be completed due to an internal error.".into()),
    agent_audit::OUTCOME_ERROR,
    Some(message),
  )
}

/// `Str::of(class_basename($model))->snake(' ')`: `GovApp` gives `gov app`.
fn describe_missing(missing: &ModelNotFound) -> String {
  let mut model = String::new();
  for (index, letter) in missing.model.chars().enumerate() {
    if index > 0 && letter.is_uppercase() {
      model.push(' ');
    }
    model.extend(letter.to_lowercase());
  }
  let ids = missing.key.as_ref().map_or_else(|| "that id".to_owned(), |key| format!("id {key}"));
  format!("Not found: no {model} exists with {ids}. Re-read the matching list tool for valid ids.")
}

fn describe_validation(invalid: &InvalidInput) -> String {
  let messages: Vec<&str> = invalid.errors().values().flatten().map(String::as_str).collect();
  if messages.is_empty() {
    "The arguments were rejected as invalid.".to_owned()
  } else {
    format!("The arguments were rejected as invalid: {}", messages.join(" "))
  }
}
```

### A.5 `validates_tool_input.rs`, `public_tool.rs`, `transport.rs`

```rust
// rust/src/mcp/tools/concerns/validates_tool_input.rs: port of ValidatesToolInput::validated().
use laravel::validation::{Rules, Validate};
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::mcp::tool::Args;

/// `$this->validated($request)` when the Rules method has no dynamic part.
pub async fn validated<T: Validate + DeserializeOwned>(args: &Args) -> laravel::Result<T> {
  validated_with(T::declared_rules(), args).await
}

/// `$this->validated($request)` when the Rules method has a `rules` hook (validation.md section 11).
pub async fn validated_with<T: DeserializeOwned>(rules: Rules, args: &Args) -> laravel::Result<T> {
  rules.validate(args).await?;
  // TODO(port): D4 (validation.md): a value of the wrong type fails here as a serde error, not as a field message.
  Ok(serde_json::from_value(Value::Object(args.clone()))?)
}

// rust/src/mcp/tools/public_tool.rs: port of app/Mcp/Tools/PublicTool.php.
use laravel::validation::InvalidInput;

use crate::mcp::tool::{PublicRun, ToolResponse};

pub async fn handle(run: PublicRun, args: Args) -> laravel::Result<ToolResponse> {
  let error = match run(args).await {
    Ok(response) => return Ok(response),
    Err(error) => error,
  };
  if let Some(invalid) = error.downcast_ref::<InvalidInput>() {
    return Ok(ToolResponse::Error(
      invalid.errors().values().flatten().map(String::as_str).collect::<Vec<_>>().join(" "),
    ));
  }
  Err(error)
}

// rust/src/mcp/transport.rs: port of Registrar::web() and its route middleware.
use laravel::http::{HeaderValue, IntoResponse, Next, Request, Response, StatusCode, header, middleware};

use crate::mcp::server::{self, Call, HttpInfo};
use crate::mcp::servers::{admin_server, public_server};
use crate::support::agents::agent_context::AgentContext;

/// GET and DELETE: `response('', 405)->header('Allow', 'POST')`, outside the route middleware.
pub async fn method_not_allowed() -> Response {
  "".with_status(405)
    .with_headers([("allow", "POST"), ("content-type", "text/html; charset=utf-8")])
}

pub async fn admin(request: Request) -> Response {
  // PORT NOTE: require_api_token inserts the AgentContext as a request extension (PHP bound it in the container).
  let context = request.extension::<AgentContext>().cloned().unwrap_or_else(AgentContext::anonymous);
  serve(&admin_server::server(), &request, Some(context)).await
}

pub async fn public(request: Request) -> Response {
  serve(&public_server::server(), &request, None).await
}

async fn serve(server: &server::Server, request: &Request, context: Option<AgentContext>) -> Response {
  let http = HttpInfo {
    ip: request.ip().to_string(),
    user_agent: request.header(header::USER_AGENT).map(str::to_owned),
  };
  let raw = request.content().map(|bytes| bytes.to_vec()).unwrap_or_default();
  server::handle(server, &raw, &Call { context, http }).await
}

/// ReorderJsonAccept, ValidateMcpHeaders and AddWwwAuthenticateHeader, in that order, before the auth middleware.
#[middleware]
pub async fn mcp_transport(mut request: Request, next: Next) -> laravel::Result<Response> {
  if let Some(accept) = request.header(header::ACCEPT).filter(|accept| accept.contains(',')).map(str::to_owned) {
    let mut types: Vec<&str> = accept.split(',').map(str::trim).collect();
    types.sort_by_key(|media| !media.contains("application/json"));
    request.headers_mut().insert(header::ACCEPT, HeaderValue::from_str(&types.join(", "))?);
  }
  // PORT NOTE: PHP reads the raw body whatever its type. An opaque type keeps the framework from parsing
  // the JSON (it answers bad JSON with its own 400 before the handler; PHP answers -32700).
  request
    .headers_mut()
    .insert(header::CONTENT_TYPE, HeaderValue::from_static("application/octet-stream"));
  request.load_input().await?;
  let raw = request.content().map(|bytes| bytes.to_vec()).unwrap_or_default();
  if let Some(body) = server::validate_mcp_headers(&raw, |name| request.header(name).map(str::to_owned)) {
    return Ok(body.with_status(400).with_header("content-type", "application/json"));
  }
  let response = next.run(request).await;
  if response.status() == StatusCode::UNAUTHORIZED {
    return Ok(response.with_header("www-authenticate", r#"Bearer realm="mcp", error="invalid_token""#));
  }
  Ok(response)
}
```

### A.6 `rust/src/mcp/tool_search.rs`

```rust
// rust/src/mcp/tool_search.rs: port of laravel/mcp v1.0.1 Server\Tools\ToolSearch, SearchTools and ExecuteTools,
// with config/mcp.php `tool_search` (max_tool_calls 10, max_output_bytes 65536).

use std::sync::LazyLock;

use regex::Regex;
use serde_json::{Map, Value, json};

use crate::mcp::json_schema::{self, JsonSchema, Props};
use crate::mcp::server::{self, Call, Entry, Server, eligible};
use crate::mcp::tool::{Annotation, Args, Handler, Tool, ToolResponse};
use crate::support::php::{self, JsonFlags};

const MAX_TOOL_CALLS: i64 = 10;
const MAX_OUTPUT_BYTES: usize = 65_536;
static NOT_A_WORD: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[^\p{L}\p{N}]+").expect("valid pattern"));

/// `ToolSearch::class => [...]` in a server's `$tools`.
pub fn catalog(tools: Vec<Tool>) -> Entry {
  let search = Tool {
    name: "search_tools",
    title: "Search Tools",
    description: "Search the tools available through execute_tools. Returns exact tool names, descriptions, and complete input schemas. An empty query browses the catalog.",
    annotations: &[Annotation::IsReadOnly(true)],
    schema: |schema| {
      vec![
        (
          "query".into(),
          schema.string().max(4096).description("Search terms. An empty query browses the catalog."),
        ),
        (
          "limit".into(),
          schema.integer().min(1).max(50).description("Maximum results to return. Defaults to 10."),
        ),
      ]
    },
    output_schema: json_schema::none,
    handler: Handler::SearchTools,
  };
  let execute = Tool {
    name: "execute_tools",
    title: "Execute Tools",
    description: "Execute one or more independent catalog tools synchronously in order. Pass {\"calls\":[{\"name\":\"tool_name\",\"arguments\":{\"key\":\"value\"}}]} using exact names and arguments returned by search_tools. Execution stops on the first error. If a call depends on a previous result, invoke execute_tools again with a new calls array.",
    annotations: &[Annotation::IsOpenWorld(true)],
    schema: execute_schema,
    output_schema: json_schema::none,
    handler: Handler::ExecuteTools,
  };
  Entry::Catalog { search, execute, tools }
}

fn execute_schema(schema: &JsonSchema) -> Props {
  let call = schema
    .object(vec![
      (
        "name".into(),
        schema
          .string()
          .max(255)
          .description("The exact tool name returned by search_tools.")
          .required(),
      ),
      (
        "arguments".into(),
        schema.object(Vec::new()).description("Arguments matching the tool input schema."),
      ),
    ])
    .without_additional_properties();
  let calls = schema
    .array()
    .items(call)
    .min(1)
    .max(MAX_TOOL_CALLS)
    .description("Independent tool calls to execute synchronously in order.");
  vec![("calls".into(), calls.required())]
}

fn terms(text: &str) -> Vec<String> {
  NOT_A_WORD
    .split(&text.to_lowercase())
    .filter(|term| !term.is_empty())
    .map(str::to_owned)
    .collect()
}

/// `outputSize()`: bytes of the slash- and unicode-unescaped JSON.
fn size(value: &Value) -> usize {
  php::json_encode(value, JsonFlags::UNESCAPED_SLASHES | JsonFlags::UNESCAPED_UNICODE).len()
}

/// `ToolSearch::response()`.
fn response(content: Value, is_error: bool) -> ToolResponse {
  let text = php::json_encode(&content, JsonFlags::UNESCAPED_SLASHES | JsonFlags::UNESCAPED_UNICODE);
  if is_error { ToolResponse::Error(text) } else { ToolResponse::Text(text) }
}

fn output_limit_exceeded(completed: usize, attempted: usize) -> Value {
  json!({
    "ok": false,
    "error": { "kind": "OutputLimitExceeded", "message": format!("The tool output exceeded {MAX_OUTPUT_BYTES} bytes.") },
    "completedToolCalls": completed,
    "attemptedToolCalls": attempted,
  })
}

/// `SearchTools::handle()`. TODO(port): validate `query` (nullable, string, max 4096) and `limit` (nullable, integer,
/// between 1 and 50) with an input struct and the Arabic messages of validation.md section 6.
pub async fn search(server: &Server, args: Args, call: &Call) -> laravel::Result<ToolResponse> {
  let query = args.get("query").and_then(Value::as_str).unwrap_or_default();
  // `(int) $request->get('limit', 10)`: a null limit is 0.
  let limit = args.get("limit").map_or(10, |limit| limit.as_i64().unwrap_or(0)).max(0) as usize;
  let wanted = terms(query);
  let mut candidates: Vec<(usize, i64, Value)> = Vec::new();
  for (index, tool) in server.catalog().iter().filter(|tool| eligible(tool, call.context.as_ref())).enumerate() {
    let definition = tool.to_array();
    let schema = definition["inputSchema"].clone();
    let (name, description) = (tool.name.to_lowercase(), tool.description.to_lowercase());
    // Slashes stay escaped here: PHP encodes the schema with JSON_UNESCAPED_UNICODE only.
    let schema_text = php::json_encode(&schema, JsonFlags::UNESCAPED_UNICODE).to_lowercase();
    let mut score = if !wanted.is_empty() && wanted == terms(&name) { 8 } else { 0 };
    for term in &wanted {
      score += [(&name, 4), (&description, 2), (&schema_text, 1)]
        .iter()
        .filter(|(text, _)| text.contains(term.as_str()))
        .map(|(_, points)| points)
        .sum::<i64>();
    }
    let mut entry = json!({ "name": tool.name, "description": tool.description, "inputSchema": schema });
    if definition["annotations"].as_object().is_some_and(|annotations| !annotations.is_empty()) {
      entry["annotations"] = definition["annotations"].clone();
    }
    if wanted.is_empty() || score > 0 {
      candidates.push((index, score, entry));
    }
  }
  candidates.sort_by(|left, right| right.1.cmp(&left.1).then(left.0.cmp(&right.0)));
  let mut has_more = candidates.len() > limit;
  let mut total = size(&json!({ "ok": true, "tools": [], "hasMore": false }));
  let mut tools = Vec::new();
  for (_, _, entry) in candidates.into_iter().take(limit) {
    total += size(&entry) + 1;
    if total > MAX_OUTPUT_BYTES {
      if tools.is_empty() {
        return Ok(response(output_limit_exceeded(0, 0), true));
      }
      has_more = true;
      break;
    }
    tools.push(entry);
  }
  Ok(response(json!({ "ok": true, "tools": tools, "hasMore": has_more }), false))
}

/// `ExecuteTools::handle()` and `ToolSearch::execute()`. An `Err` (validation) is answered as plain JSON, an `Ok` as an event stream.
/// TODO(port): validate `calls` (required, array, min 1, max 10), each call `array:name,arguments`, `calls.*.name`
/// (required, string, max 255), `calls.*.arguments` (array) with an input struct and the Arabic messages; then
/// the two English checks below (validation.md section 7, `invalid!`).
pub async fn execute(server: &Server, args: Args, call: &Call) -> laravel::Result<ToolResponse> {
  let calls = args.get("calls").and_then(Value::as_array).cloned().unwrap_or_default();
  let mut results: Vec<Value> = Vec::new();
  let mut total = size(&json!({ "ok": true, "results": [] }));
  for (index, item) in calls.iter().enumerate() {
    let name = item["name"].as_str().unwrap_or_default().to_owned();
    let arguments: Map<String, Value> = item.get("arguments").and_then(Value::as_object).cloned().unwrap_or_default();
    let tool = server.catalog().iter().find(|tool| tool.name == name);
    let result = match tool {
      None => failed(format!("Tool [{name}] was not found in the catalog.")),
      Some(tool) if !eligible(tool, call.context.as_ref()) => failed(format!("Tool [{name}] is not available.")),
      Some(tool) => server::invoke(tool, arguments, call)
        .await
        .unwrap_or_else(server::to_error_response)
        .to_result(),
    };
    let is_error = result["isError"].as_bool().unwrap_or(false);
    let mut entry = json!({ "name": name });
    entry
      .as_object_mut()
      .expect("an object")
      .extend(result.as_object().cloned().unwrap_or_default());
    total += size(&entry) + 1;
    results.push(entry);
    if total > MAX_OUTPUT_BYTES {
      return Ok(response(output_limit_exceeded(results.len(), index + 1), true));
    }
    if is_error {
      return Ok(response(json!({ "ok": false, "results": results }), true));
    }
  }
  Ok(response(json!({ "ok": true, "results": results }), false))
}

fn failed(message: String) -> Value {
  json!({ "content": [{ "type": "text", "text": message }], "isError": true })
}
```

### A.7 `rust/src/mcp/servers/admin_server.rs` (refused-call audit)

```rust
// rust/src/mcp/servers/admin_server.rs (part): AdminServer::runMethodHandle, auditRefusedCalls, requestedToolNames.
use serde_json::{Map, Value};

use crate::mcp::server::{Call, Server, eligible};
use crate::mcp::tool::Args;
use crate::support::agents::agent_audit;

pub async fn audit_refused_calls(server: &Server, params: &Map<String, Value>, call: &Call) {
  let Some(context) = &call.context else { return };
  for name in requested_tool_names(params) {
    let Some(tool) = server.all_tools().find(|tool| tool.name == name) else {
      continue;
    };
    if eligible(tool, Some(context)) {
      continue;
    }
    // The name only: the arguments of a call that never ran are unvalidated.
    let error = "Refused before execution: this tool is not available to the token.";
    agent_audit::record(context, &call.http, &name, agent_audit::OUTCOME_DENIED, Some(error), None, &Args::new()).await;
  }
}

fn requested_tool_names(params: &Map<String, Value>) -> Vec<String> {
  let Some(name) = params.get("name").and_then(Value::as_str) else {
    return Vec::new();
  };
  if name != "execute_tools" {
    return vec![name.to_owned()];
  }
  let calls: Vec<&Value> = match params.get("arguments").and_then(|arguments| arguments.get("calls")) {
    Some(Value::Array(calls)) => calls.iter().collect(),
    Some(Value::Object(calls)) => calls.values().collect(),
    _ => return Vec::new(),
  };
  let mut names: Vec<String> = Vec::new();
  for call in calls.into_iter().take(10) {
    if let Some(name) = call.get("name").and_then(Value::as_str)
      && !names.iter().any(|known| known == name)
    {
      names.push(name.to_owned());
    }
  }
  names
}
```

The rest of `admin_server.rs` is `const INSTRUCTIONS` and `pub fn server() -> Server` per section 7.
