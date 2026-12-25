use app::mcp::json_schema::{self, JsonSchema, Props, Type};
use app::mcp::tool::{Annotation, Args, AuthorizationException, BoxFut, Gate, Handler, Tool, ToolResponse};
use app::support::php::{JsonFlags, json_encode};
use serde_json::{Value, json};

const GOLDEN: &str = include_str!("../fixtures/golden/json_schema.json");

/// The records of one function of the golden file.
fn cases(name: &str) -> Vec<Value> {
  let cases: Vec<Value> = serde_json::from_str(GOLDEN).expect("the golden file is JSON");

  cases.into_iter().filter(|case| case["fn"] == name).collect()
}

/// The type that `golden_type()` of the PHP script builds from the same spec.
fn golden_type(spec: &Value) -> Type {
  let schema = JsonSchema;
  let mut r#type = match spec["type"].as_str().expect("a type name") {
    "string" => schema.string(),
    "integer" => schema.integer(),
    "number" => schema.number(),
    "boolean" => schema.boolean(),
    "array" => schema.array(),
    "object" => schema.object(
      spec["properties"]
        .as_array()
        .map(|pairs| {
          pairs
            .iter()
            .map(|pair| (pair[0].as_str().expect("a property name").to_owned(), golden_type(&pair[1])))
            .collect()
        })
        .unwrap_or_default(),
    ),
    other => panic!("no type {other}"),
  };

  for op in spec["ops"].as_array().expect("a list of ops") {
    let argument = &op[1];
    let text = || argument.as_str().expect("a text argument");
    r#type = match op[0].as_str().expect("a method name") {
      "required" => r#type.required(),
      "nullable" => r#type.nullable(),
      "title" => r#type.title(text()),
      "description" => r#type.description(text()),
      "default" => r#type.default(argument.clone()),
      "enum" => r#type.r#enum(argument.as_array().expect("a list of values").clone()),
      "min" => r#type.min(argument.clone()),
      "max" => r#type.max(argument.clone()),
      "pattern" => r#type.pattern(text()),
      "format" => r#type.format(text()),
      "items" => r#type.items(golden_type(argument)),
      "unique" => r#type.unique(),
      "without_additional_properties" => r#type.without_additional_properties(),
      other => panic!("no method {other}"),
    };
  }

  r#type
}

#[laravel::test]
fn each_type_and_each_modifier_prints_what_laravel_php_prints() {
  let cases = cases("to_array");
  assert!(cases.len() >= 80, "the golden file lost its schema cases");

  for case in &cases {
    let spec = &case["args"][0];
    let printed = json_encode(&golden_type(spec).to_value(), JsonFlags::UNESCAPED_SLASHES | JsonFlags::UNESCAPED_UNICODE);

    assert_eq!(Value::from(printed), case["out"], "spec {spec}");
  }
}

/// The property that mcp.md section 3.3 quotes from the PHP server, written the way a tool writes it.
#[laravel::test]
fn a_property_prints_its_keys_in_the_php_order() {
  let schema = JsonSchema;
  let limit = schema
    .integer()
    .max(200)
    .min(1)
    .default(50)
    .description("Maximum number of rows to return.");

  assert_eq!(
    json_encode(&limit.to_value(), JsonFlags::UNESCAPED_UNICODE),
    r#"{"description":"Maximum number of rows to return.","default":50,"minimum":1,"maximum":200,"type":"integer"}"#
  );

  let status = schema.string().r#enum(["draft", "published"]).nullable().required();
  assert_eq!(
    json_encode(&status.to_value(), JsonFlags::UNESCAPED_UNICODE),
    r#"{"enum":["draft","published"],"type":["string","null"]}"#
  );
}

#[laravel::test]
fn an_object_lists_its_required_properties_and_drops_empty_properties() {
  let schema = JsonSchema;
  let object = schema.object(vec![
    ("id".into(), schema.integer().required()),
    ("note".into(), schema.string()),
    ("slug".into(), schema.string().required()),
  ]);

  assert_eq!(
    json_encode(&object.to_value(), JsonFlags::UNESCAPED_UNICODE),
    r#"{"properties":{"id":{"type":"integer"},"note":{"type":"string"},"slug":{"type":"string"}},"type":"object","required":["id","slug"]}"#
  );
  assert_eq!(
    json_encode(&schema.object(Vec::new()).to_value(), JsonFlags::UNESCAPED_UNICODE),
    r#"{"type":"object"}"#
  );
  assert!(json_schema::none(&schema).is_empty());
}

fn response(kind: &str, payload: &Value) -> ToolResponse {
  match kind {
    "text" => ToolResponse::Text(payload.as_str().expect("a text").to_owned()),
    "error" => ToolResponse::Error(payload.as_str().expect("a text").to_owned()),
    "structured" => ToolResponse::Structured(payload.clone()),
    other => panic!("no response kind {other}"),
  }
}

#[laravel::test]
fn a_tool_response_prints_the_result_that_laravel_mcp_prints() {
  let cases = cases("to_result");
  let kinds: Vec<&str> = cases.iter().filter_map(|case| case["args"][0].as_str()).collect();
  for kind in ["text", "error", "structured"] {
    assert!(kinds.contains(&kind), "the golden file has no {kind} response");
  }

  for case in &cases {
    let response = response(case["args"][0].as_str().expect("a kind"), &case["args"][1]);

    assert_eq!(
      Value::from(json_encode(&response.to_result(), JsonFlags::UNESCAPED_UNICODE)),
      case["out"],
      "response {}",
      case["args"]
    );
  }
}

#[laravel::test]
fn a_tool_response_answers_its_text_its_value_and_its_error_flag() {
  let text = ToolResponse::Text("نص a/b".to_owned());
  assert!(!text.is_error());
  assert_eq!(text.text(), "نص a/b");
  assert!(text.structured().is_none());
  assert_eq!(
    text.to_result(),
    json!({ "content": [{ "type": "text", "text": "نص a/b" }], "isError": false })
  );

  let error = ToolResponse::Error("Tool [x] failed.".to_owned());
  assert!(error.is_error());
  assert_eq!(error.text(), "Tool [x] failed.");
  assert!(error.structured().is_none());
  assert_eq!(
    json_encode(&error.to_result(), JsonFlags::UNESCAPED_UNICODE),
    r#"{"content":[{"type":"text","text":"Tool [x] failed."}],"isError":true}"#
  );

  // The text of a structured response keeps `/` and Arabic text, and prints the float 1.0 as PHP does.
  let value = json!({ "url": "https://syrian.zone/a", "name": "دمشق", "ratio": 1.0 });
  let structured = ToolResponse::Structured(value.clone());
  assert!(!structured.is_error());
  assert_eq!(structured.text(), r#"{"url":"https://syrian.zone/a","name":"دمشق","ratio":1}"#);
  assert_eq!(structured.structured(), Some(&value));
  assert_eq!(
    json_encode(&structured.to_result(), JsonFlags::UNESCAPED_UNICODE),
    concat!(
      r#"{"content":[{"type":"text","text":"{\"url\":\"https:\/\/syrian.zone\/a\",\"name\":\"دمشق\",\"ratio\":1}"}],"isError":false,"#,
      r#""structuredContent":{"url":"https:\/\/syrian.zone\/a","name":"دمشق","ratio":1}}"#
    )
  );
}

// ***** the three tools of porting/golden/json_schema.php *****

fn annotated_schema(schema: &JsonSchema) -> Props {
  vec![
    (
      "query".into(),
      schema.string().description("Free text, for example a/b.").max(4096).required(),
    ),
    (
      "limit".into(),
      schema
        .integer()
        .description("Maximum number of rows to return.")
        .default(50)
        .min(1)
        .max(200),
    ),
    ("status".into(), schema.string().r#enum(["draft", "published"]).nullable()),
  ]
}

fn annotated_output_schema(schema: &JsonSchema) -> Props {
  vec![
    (
      "items".into(),
      schema
        .array()
        .items(schema.object(vec![
          ("id".into(), schema.integer().required()),
          ("name".into(), schema.string().required()),
        ]))
        .required(),
    ),
    ("total".into(), schema.integer().required()),
  ]
}

fn destructive_schema(schema: &JsonSchema) -> Props {
  vec![
    ("id".into(), schema.integer().description("Numeric id.").min(1).required()),
    ("confirm".into(), schema.boolean().description("Pass true to delete.")),
  ]
}

fn run(_args: Args) -> BoxFut<laravel::Result<ToolResponse>> {
  Box::pin(async { Ok(ToolResponse::Text("ok".to_owned())) })
}

fn golden_tools() -> Vec<Tool> {
  vec![
    Tool {
      name: "golden-annotated",
      title: "Golden Annotated",
      description: concat!("Reads the records of دمشق/حلب. ", "Never writes."),
      annotations: &[
        Annotation::IsReadOnly(true),
        Annotation::IsIdempotent(true),
        Annotation::IsDestructive(false),
      ],
      schema: annotated_schema,
      output_schema: annotated_output_schema,
      handler: Handler::Public(run),
    },
    Tool {
      name: "golden-plain",
      title: "Golden Plain",
      description: "No annotation, no argument, no output schema.",
      annotations: &[],
      schema: json_schema::none,
      output_schema: json_schema::none,
      handler: Handler::Public(run),
    },
    Tool {
      name: "golden-destructive",
      title: "Golden Destructive",
      description: "Deletes one record.",
      annotations: &[Annotation::IsDestructive(true), Annotation::IsOpenWorld(true)],
      schema: destructive_schema,
      output_schema: json_schema::none,
      handler: Handler::Public(run),
    },
  ]
}

#[laravel::test]
fn a_tool_prints_the_tools_list_entry_that_laravel_mcp_prints() {
  let cases = cases("tool_to_array");
  let tools = golden_tools();
  assert_eq!(cases.len(), tools.len());

  for (case, tool) in cases.iter().zip(&tools) {
    assert_eq!(case["args"][0], tool.name);
    assert_eq!(
      Value::from(json_encode(&tool.to_array(), JsonFlags::UNESCAPED_UNICODE)),
      case["out"],
      "tool {}",
      tool.name
    );
  }
}

#[laravel::test]
fn a_tool_without_a_schema_prints_empty_properties_and_empty_annotations() {
  let tools = golden_tools();

  assert_eq!(
    json_encode(&tools[1].to_array(), JsonFlags::UNESCAPED_UNICODE),
    concat!(
      r#"{"name":"golden-plain","title":"Golden Plain","description":"No annotation, no argument, no output schema.","#,
      r#""inputSchema":{"type":"object","properties":{}},"annotations":{}}"#
    )
  );
}

#[laravel::test]
async fn a_handler_runs_through_its_fn_pointer() -> laravel::Result<()> {
  let tools = golden_tools();
  let Handler::Public(run) = &tools[0].handler else {
    panic!("the golden tool is public");
  };

  assert_eq!(run(Args::new()).await?.text(), "ok");

  Ok(())
}

#[laravel::test]
fn an_authorization_exception_prints_its_text_and_a_gate_starts_empty() {
  let error: laravel::Error = AuthorizationException("You may not edit crossings.".to_owned()).into();
  assert_eq!(error.to_string(), "You may not edit crossings.");
  assert!(error.is::<AuthorizationException>());
  assert_eq!(error.status().as_u16(), 403);

  let gate = Gate::default();
  assert!(gate.permissions.is_empty() && gate.any_permissions.is_empty() && !gate.superadmin_only);
}

// PORT STATUS
//   source:     none (tests of src/mcp/tool.rs and json_schema.rs; the PHP output is porting/golden/json_schema.php run on vendor/laravel/mcp and Illuminate/JsonSchema)
//   confidence: high
//   todos:      0
//   notes:      the tests are backend-independent: none takes the application or a database. rust.yml runs `cargo test` once on SQLite and once with TEST_DATABASE_URL on MySQL 8.4, so this target runs in both steps with the same result; one test is async without an app argument (framework tests/testing_attribute.rs:64)
//   review:     2 fixed, 0 rejected
