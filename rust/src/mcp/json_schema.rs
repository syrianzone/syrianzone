//! The JSON Schema builder of `Illuminate\JsonSchema`, for the `schema()` and `outputSchema()` of an MCP tool.
//!
//! PORT NOTE: shared file with no manifest row (DECISIONS, shared files). It ports `JsonSchemaTypeFactory`, the six
//! classes of `Types/` that the app uses and `Serializer` into one `Type` struct with a kind. The keys print in the
//! order of the PHP properties (parent class first, then the type's own, then `type`, then `required`), which is the
//! order of `tools/list` on the wire. Not ported, because no tool calls them: `union`, `anyOf`, `multipleOf`,
//! `fromArray`, `toString`, and the `false` argument of `required`, `nullable` and `unique`.
//!
//! Golden values: `tests/fixtures/golden/json_schema.json`, written by `porting/golden/json_schema.php`.

use indexmap::IndexMap;
use serde_json::{Map, Value};

/// The properties of an object schema, in the order of the PHP array.
pub type Props = Vec<(String, Type)>;

/// PHP `JsonSchema $schema`: the factory that a tool's `schema` function gets.
pub struct JsonSchema;

/// The `schema` or `output_schema` of a tool that has none.
pub fn none(_schema: &JsonSchema) -> Props {
  Vec::new()
}

impl JsonSchema {
  /// PHP `$schema->object([..])`. `object(Vec::new())` is `$schema->object()`.
  pub fn object(&self, properties: Props) -> Type {
    Type::new(Kind::Object, properties)
  }

  /// PHP `$schema->array()`.
  pub fn array(&self) -> Type {
    Type::new(Kind::Array, Vec::new())
  }

  /// PHP `$schema->string()`.
  pub fn string(&self) -> Type {
    Type::new(Kind::String, Vec::new())
  }

  /// PHP `$schema->integer()`.
  pub fn integer(&self) -> Type {
    Type::new(Kind::Integer, Vec::new())
  }

  /// PHP `$schema->number()`.
  pub fn number(&self) -> Type {
    Type::new(Kind::Number, Vec::new())
  }

  /// PHP `$schema->boolean()`.
  pub fn boolean(&self) -> Type {
    Type::new(Kind::Boolean, Vec::new())
  }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
  Array,
  Boolean,
  Integer,
  Number,
  Object,
  String,
}

impl Kind {
  fn name(self) -> &'static str {
    match self {
      Kind::Array => "array",
      Kind::Boolean => "boolean",
      Kind::Integer => "integer",
      Kind::Number => "number",
      Kind::Object => "object",
      Kind::String => "string",
    }
  }
}

/// The nullable properties of the PHP type classes. `min` and `max` are `minLength`, `minimum` or `minItems` by kind.
#[derive(Clone, Default)]
struct Keys {
  title: Option<String>,
  description: Option<String>,
  default: Option<Value>,
  r#enum: Option<Vec<Value>>,
  min: Option<Value>,
  max: Option<Value>,
  pattern: Option<String>,
  format: Option<String>,
  items: Option<Box<Type>>,
  unique_items: Option<bool>,
  additional_properties: Option<bool>,
}

/// One schema type: PHP `Illuminate\JsonSchema\Types\Type` and its six subclasses.
#[derive(Clone)]
pub struct Type {
  kind: Kind,
  required: bool,
  nullable: bool,
  keys: Keys,
  properties: Props,
}

impl Type {
  fn new(kind: Kind, properties: Props) -> Self {
    Self {
      kind,
      required: false,
      nullable: false,
      keys: Keys::default(),
      properties,
    }
  }

  /// PHP `->required()`: the parent object lists this property in `required`.
  pub fn required(mut self) -> Self {
    self.required = true;

    self
  }

  /// PHP `->nullable()`: `type` becomes a pair with `"null"`.
  pub fn nullable(mut self) -> Self {
    self.nullable = true;

    self
  }

  /// PHP `->title(..)`.
  pub fn title(mut self, value: impl Into<String>) -> Self {
    self.keys.title = Some(value.into());

    self
  }

  /// PHP `->description(..)`.
  pub fn description(mut self, value: impl Into<String>) -> Self {
    self.keys.description = Some(value.into());

    self
  }

  /// PHP `->enum([..])`. A constant list: `.r#enum(CONST.iter().copied())`.
  pub fn r#enum(mut self, values: impl IntoIterator<Item: Into<Value>>) -> Self {
    self.keys.r#enum = Some(values.into_iter().map(Into::into).collect());

    self
  }

  /// PHP `->default(..)`.
  pub fn default(mut self, value: impl Into<Value>) -> Self {
    self.keys.default = Some(value.into());

    self
  }

  // PORT NOTE: in PHP each method below exists on some type classes only, and a call on another class is a fatal
  // error. Here every kind has the method. A call on a wrong kind fails a debug build (so a test), and a release
  // build prints no key for it.

  /// PHP `->min(n)`: `minLength` of a string, `minimum` of an integer or a number, `minItems` of an array.
  pub fn min(mut self, value: impl Into<Value>) -> Self {
    debug_assert!(self.has_range(), "min() on a {} schema", self.kind.name());
    self.keys.min = Some(value.into());

    self
  }

  /// PHP `->max(n)`: `maxLength` of a string, `maximum` of an integer or a number, `maxItems` of an array.
  pub fn max(mut self, value: impl Into<Value>) -> Self {
    debug_assert!(self.has_range(), "max() on a {} schema", self.kind.name());
    self.keys.max = Some(value.into());

    self
  }

  /// PHP `StringType::pattern(..)`.
  pub fn pattern(mut self, value: impl Into<String>) -> Self {
    debug_assert!(self.kind == Kind::String, "pattern() on a {} schema", self.kind.name());
    self.keys.pattern = Some(value.into());

    self
  }

  /// PHP `StringType::format(..)`.
  pub fn format(mut self, value: impl Into<String>) -> Self {
    debug_assert!(self.kind == Kind::String, "format() on a {} schema", self.kind.name());
    self.keys.format = Some(value.into());

    self
  }

  /// PHP `ArrayType::items($type)`.
  pub fn items(mut self, r#type: Type) -> Self {
    debug_assert!(self.kind == Kind::Array, "items() on a {} schema", self.kind.name());
    self.keys.items = Some(Box::new(r#type));

    self
  }

  /// PHP `ArrayType::unique()`.
  pub fn unique(mut self) -> Self {
    debug_assert!(self.kind == Kind::Array, "unique() on a {} schema", self.kind.name());
    self.keys.unique_items = Some(true);

    self
  }

  /// PHP `ObjectType::withoutAdditionalProperties()`.
  pub fn without_additional_properties(mut self) -> Self {
    debug_assert!(
      self.kind == Kind::Object,
      "without_additional_properties() on a {} schema",
      self.kind.name()
    );
    self.keys.additional_properties = Some(false);

    self
  }

  fn has_range(&self) -> bool {
    matches!(self.kind, Kind::String | Kind::Integer | Kind::Number | Kind::Array)
  }

  /// PHP `->toArray()`, which is `Serializer::serialize`: unset keys are left out, and an object lists its required
  /// properties in `required`.
  pub fn to_value(&self) -> Value {
    let keys = &self.keys;
    let mut attributes = Map::new();

    put(&mut attributes, "title", keys.title.clone().map(Value::String));
    put(&mut attributes, "description", keys.description.clone().map(Value::String));
    put(&mut attributes, "default", keys.default.clone());
    put(&mut attributes, "enum", keys.r#enum.clone().map(Value::Array));

    match self.kind {
      Kind::String => {
        put(&mut attributes, "minLength", keys.min.clone());
        put(&mut attributes, "maxLength", keys.max.clone());
        put(&mut attributes, "pattern", keys.pattern.clone().map(Value::String));
        put(&mut attributes, "format", keys.format.clone().map(Value::String));
      }
      Kind::Integer | Kind::Number => {
        put(&mut attributes, "minimum", keys.min.clone());
        put(&mut attributes, "maximum", keys.max.clone());
      }
      Kind::Array => {
        put(&mut attributes, "minItems", keys.min.clone());
        put(&mut attributes, "maxItems", keys.max.clone());
        put(&mut attributes, "items", keys.items.as_ref().map(|items| items.to_value()));
        put(&mut attributes, "uniqueItems", keys.unique_items.map(Value::Bool));
      }
      Kind::Object => {
        put(&mut attributes, "additionalProperties", keys.additional_properties.map(Value::Bool));
      }
      Kind::Boolean => {}
    }

    // A PHP array holds a key once: a second value for a name replaces the first one in its place.
    let properties: IndexMap<&str, &Type> = self.properties.iter().map(|(name, property)| (name.as_str(), property)).collect();
    if !properties.is_empty() {
      let serialized: Map<String, Value> = properties
        .iter()
        .map(|(name, property)| ((*name).to_owned(), property.to_value()))
        .collect();
      attributes.insert("properties".to_owned(), Value::Object(serialized));
    }

    let r#type = Value::String(self.kind.name().to_owned());
    attributes.insert(
      "type".to_owned(),
      if self.nullable {
        Value::Array(vec![r#type, Value::String("null".to_owned())])
      } else {
        r#type
      },
    );

    let required: Vec<Value> = properties
      .iter()
      .filter(|(_, property)| property.required)
      .map(|(name, _)| Value::String((*name).to_owned()))
      .collect();
    if !required.is_empty() {
      attributes.insert("required".to_owned(), Value::Array(required));
    }

    Value::Object(attributes)
  }
}

/// `array_filter` of the serializer: a key whose value is null is left out.
fn put(attributes: &mut Map<String, Value>, key: &str, value: Option<Value>) {
  if let Some(value) = value.filter(|value| !value.is_null()) {
    attributes.insert(key.to_owned(), value);
  }
}

// PORT STATUS
//   source:     vendor/laravel/framework/src/Illuminate/JsonSchema (Serializer.php, JsonSchemaTypeFactory.php, Types/*.php; shared file, no manifest row)
//   confidence: high
//   todos:      0
//   notes:      only std, serde_json and indexmap; the key order is pinned by tests/foundation/mcp.rs against PHP goldens; a modifier on a wrong kind fails only a debug build, so the tool units need one test that calls to_array on every ported tool
//   review:     0 fixed, 1 rejected
