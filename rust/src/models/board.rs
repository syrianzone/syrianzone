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
    // PORT NOTE: PHP walked any array here, a list or a map. The validated shape has lists of objects, and this walks
    // only those: a `dashboards` or `widgets` that is a map, or a widget that is not an object, stays as stored.
    if let Some(dashboards) = document.get_mut("dashboards").and_then(Value::as_array_mut) {
      for dashboard in dashboards {
        if let Some(widgets) = dashboard.get_mut("widgets").and_then(Value::as_array_mut) {
          for widget in widgets {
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
      }
    }

    // PORT NOTE: PHP printed a float without a fraction as an integer when it encoded the answer (`1` for 1.0).
    php::whole_floats_as_integers(document)
  }
}

#[factory(Board)]
pub struct BoardFactory;

impl BoardFactory {
  fn definition(_fake: &mut Faker) -> impl IntoCreate<Board> {
    create!(Board {
      // TODO(port): a nested `create!` of a factory as the parent is from models.md section 9 (model-macros
      // model.rs:1226), not from verified.md. It leaves `user` loaded on the board (verified.md trap 11).
      user: create!(User::factory() { role: "user" }),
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
//   confidence: medium
//   todos:      1
//   notes:      i64 key; version is i64 on an unsigned small integer with a database default; document is NOT NULL json: serde_json::Value with eloquent::array; api_document returns a serde_json::Value, walks lists of objects only and prints whole floats as integers (two PORT NOTEs); user has no SoftDeletes filter because user_id is NOT NULL (a PHP null check reads board.user.trashed()); the factory creates its user with a nested create!(User::factory() { role: "user" }) (models.md section 9, not verified.md) and leaves user loaded; _fake is unused, rename it if clippy objects to the underscore.
