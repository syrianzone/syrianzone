use laravel::config::Section;

// Mishwar Hub Thresholds
//
// Minimum approved places required for a governorate hub to be indexable
// (1..min-1 renders with noindex, follow; 0 returns 404) and for a category
// hub to render rather than temporarily redirecting (302) to its
// governorate hub.
#[derive(Debug, Clone, Section)]
pub struct Places {
  // PORT NOTE: PHP cast `(int) env(..)`, and both fields parse an i64. The inputs that differ: an empty value is
  // unset here and gives the default 3 or 5 (PHP: 0, which PlaceHubService raises to 1), and a value that is not a
  // whole integer stops the start (PHP took the leading digits: `5 hubs` is 5, `abc` is 0).
  #[env("MISHWAR_HUB_MIN_GOVERNORATE_PLACES", default = 3)]
  pub min_governorate_places: i64,

  #[env("MISHWAR_HUB_MIN_CATEGORY_PLACES", default = 5)]
  pub min_category_places: i64,
}

// PORT STATUS
//   source:     config/places.php (21 lines)
//   confidence: high
//   todos:      0
//   notes:      section Places; an empty value gives the default and a non-integer value stops the start, where PHP cast both with (int)
//   review:     2 fixed, 0 rejected
