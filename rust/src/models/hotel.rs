use laravel::model::model;
use laravel::numeric::Decimal;
use laravel::time::Timestamp;
use serde_json::Value;

use crate::support::{eloquent, php};

#[model(table = "hotels")]
pub struct Hotel {
  pub id: i64,
  pub hala_syria_id: String,
  pub name: String,
  pub name_ar: Option<String>,
  pub city: String,
  pub city_ar: Option<String>,
  pub city_slug: String,
  pub slug: String,
  #[serde(serialize_with = "eloquent::float")]
  pub lat: Decimal,
  #[serde(serialize_with = "eloquent::float")]
  pub lng: Decimal,
  pub star_rating: Option<i64>,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub rating: Option<Decimal>,
  #[default]
  pub review_count: i64,
  #[serde(serialize_with = "eloquent::float_opt")]
  pub now_show_rate: Option<Decimal>,
  #[default]
  pub currency: String,
  pub address: Option<String>,
  pub address_ar: Option<String>,
  pub phone: Option<String>,
  pub email: Option<String>,
  pub description: Option<String>,
  pub description_ar: Option<String>,
  pub images: Option<Value>,
  #[default]
  pub has_restaurant: bool,
  #[default]
  pub has_swimming_pool: bool,
  #[default]
  pub has_spa: bool,
  #[default]
  pub has_fitness_center: bool,
  #[default]
  pub has_parking: bool,
  #[default]
  pub has_airport_shuttle: bool,
  #[default]
  pub has_bar: bool,
  #[default]
  pub has_room_service: bool,
  pub source_url: String,
  #[serde(serialize_with = "eloquent::datetime_opt")]
  pub last_synced_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub created_at: Option<Timestamp>,
  #[serde(serialize_with = "eloquent::timestamp_opt")]
  pub updated_at: Option<Timestamp>,
}

impl Hotel {
  // PORT NOTE: `getThumbUrlAttribute` is a method. PHP has no `$appends`, so the key is in neither JSON of the model.
  // Hotel.php has no strict_types, so the `?string` return turned a number or a bool into its text, as
  // value_to_string does. A first item that is a list or a map is `None` here, where PHP threw a TypeError, and so is
  // a map without the key 0, where the undefined-key warning became an ErrorException.
  pub fn thumb_url(&self) -> Option<String> {
    let images = &self.images;
    let first = match images {
      Some(Value::Array(images)) if !images.is_empty() => Some(&images[0]),
      Some(Value::Object(images)) if !images.is_empty() => images.get("0"),
      _ => None,
    };

    match first? {
      Value::Null | Value::Array(_) | Value::Object(_) => None,
      first => Some(php::value_to_string(first)),
    }
  }
}

// PORT STATUS
//   source:     app/Models/Hotel.php (41 lines)
//   confidence: high
//   todos:      0
//   notes:      i64 key; lat, lng (NOT NULL) and rating, now_show_rate (nullable) are DECIMAL with the float cast: Decimal with eloquent::float and float_opt (as crossing.rs); star_rating (tinyInteger) and review_count are i64 (as postponed_count of promise.rs); currency is #[default] String (as crossing.rs); images is Option<Value>, stored from the remote API by HalaSyriaService without a shape check; getThumbUrlAttribute is the method thumb_url(), which coerces a scalar first item to text as PHP did and gives None where PHP threw (PORT NOTE); last_synced_at prints through eloquent::datetime_opt, so never cache this struct (HotelDirectory caches its map: cache a Value); HotelDirectory::map selects a column subset, so its port uses a db::table row struct or loads the full model with PERF(port); no factory in PHP.
//   review:     0 fixed, 0 rejected (earlier run: 1 fixed, 2 rejected)
