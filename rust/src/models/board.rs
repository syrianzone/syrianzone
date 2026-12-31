use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;
use serde_json::{Value, json};

use crate::models::user::User;
use crate::support::{eloquent, json_map, php};

#[model(table = "boards")]
pub struct Board {
  pub id: i64,
  pub user_id: i64,
  #[default]
  pub version: i64,
  #[serde(serialize_with = "eloquent::array")]
  pub document: Value,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,

  // PORT NOTE: PHP hides a trashed parent here. `user_id` is NOT NULL, so the relation takes no filter: with one, a
  // load fails on a trashed user (models.md section 7). A PHP null check on `$board->user` is `board.user.trashed()`.
  #[belongs_to]
  pub user: BelongsTo<User>,
}

impl Board {
  /// The stored document as the API answers it. Every write is validated
  /// against this shape (BoardController::update, since the table exists), so
  /// it is answered as stored rather than rebuilt: re-shaping a user's board on
  /// read could only lose data. The one exception is a widget's `c` (its own
  /// settings, opaque to the server): PHP stores an empty `{}` as `[]`, so it
  /// goes out through JsonMap to stay a JSON object.
  pub fn api_document(&self) -> Value {
    let mut document = self.document.clone();
    for dashboard in values_mut(document.get_mut("dashboards")) {
      for widget in values_mut(dashboard.get_mut("widgets")) {
        // PORT NOTE: a widget that is not an object stays as stored. The `widgets.*.i` rule keeps one out.
        if let Some(widget) = widget.as_object_mut() {
          // `is_array` is true for a JSON list and for a JSON object.
          let c = match widget.get("c") {
            Some(c) if c.is_array() || c.is_object() => c.clone(),
            _ => json!([]),
          };
          widget.insert("c".to_owned(), json_map::of(c));
        }
      }
    }

    // PORT NOTE: PHP printed a float without a fraction as an integer when it encoded the answer (`1` for 1.0).
    php::whole_floats_as_integers(document)
  }
}

/// The items of a PHP `foreach`: the items of a JSON list or the values of a JSON object, and nothing for the rest.
fn values_mut(value: Option<&mut Value>) -> Vec<&mut Value> {
  match value {
    Some(Value::Array(list)) => list.iter_mut().collect(),
    Some(Value::Object(map)) => map.values_mut().collect(),
    _ => Vec::new(),
  }
}

#[factory(Board)]
pub struct BoardFactory;

impl BoardFactory {
  fn definition(_fake: &mut Faker) -> impl IntoCreate<Board> {
    // PORT NOTE: PHP `User::factory()->create(['role' => 'user'])->id` created a user even when the caller set
    // `user_id`, and set only the key. The framework creates the parent only when the row uses it, and
    // `user: User::factory()` leaves `user` loaded on the created board (verified.md trap 11): a test that prints a
    // factory board calls `.without_relations()` first. `role` is "user" by the default of `UserFactory`.
    create!(Board {
      user: User::factory(),
      version: 1_i64,
      document: json!({
        "v": 1,
        "activeId": "d_main",
        "updatedAt": php::to_iso8601_string(&laravel::now()),
        "dashboards": [
          {"id": "d_main", "name": "الرئيسية", "widgets": [
            {"i": "w_seed", "d": "clock", "w": 4, "h": 1, "c": {"format": "24"}},
          ]},
        ],
      }),
    })
  }
}

// PORT STATUS
//   source:     app/Models/Board.php (40 lines), database/factories/BoardFactory.php (30 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; version is i64 on an unsigned small integer with a database default; document is NOT NULL json: serde_json::Value with eloquent::array; api_document returns a serde_json::Value, walks `dashboards` and `widgets` as a list or as a map (values_mut, the PHP foreach), skips a widget that is not an object and prints whole floats as integers (two PORT NOTEs); user has no SoftDeletes filter because user_id is NOT NULL (a PHP null check reads board.user.trashed()); the factory takes user: User::factory() (the form of models/place.rs), which is lazy where PHP always created the user, and leaves user loaded (PORT NOTE); _fake is unused, rename it if clippy objects to the underscore.
//   review:     4 fixed, 0 rejected
