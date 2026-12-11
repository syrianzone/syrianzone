//! The transit cache keys, and the invalidation that keeps them together.
//!
//! Every key is composed here so a writer and a forgetter cannot disagree: the
//! route and map keys are derived from `City::map_group()`, which is the only
//! definition of "these cities share one map". Adding a city to that group, or
//! reordering it, changes the composed key and the invalidation with it.
//!
//! PORT NOTE: a module of free functions. The PHP class has no constructor parameter and no property
//! (DECISIONS.md, Structure), so a class that took `TransitCache $cache` calls these functions by path.
//! PORT NOTE: `routes_key` takes `&[String]`, the type that `City::map_group` returns. A ported test that passed a
//! literal list (`routesKey(['homs'])`) writes `routes_key(&["homs".to_owned()])`.

use laravel::cache;

use crate::models::city::City;

/// The `/transit` page's city list.
pub const CITIES: &str = "transit:cities";

/// The same rows plus governorate icons (the public API's own copy).
pub const CITIES_API: &str = "transit:cities:api";

/// The published route list of a map group.
pub fn routes_key(city_ids: &[String]) -> String {
  format!("transit:routes:{}", city_ids.join("+"))
}

/// One city's map payload, as requested by its own page or the API.
pub fn map_data_key(city_id: &str) -> String {
  format!("transit:map-data:{city_id}")
}

/// Forget everything derived from one governorate's transit data.
///
/// A city is always drawn with the rest of its map group, so the group is
/// what gets forgotten: a change in either Damascus or Rif Dimashq has to
/// reach the combined map's keys, and a third shared city would be covered
/// without editing this method.
pub async fn forget_city(city_id: &str) -> laravel::Result<()> {
  for group_member in City::map_group(city_id) {
    cache::forget(&map_data_key(&group_member)).await?;
    cache::forget(&routes_key(&City::map_group(&group_member))).await?;
  }

  cache::forget(CITIES).await?;
  // Public API variant: same rows plus governorate icons, so a route
  // count change must not leave it stale for an hour.
  cache::forget(CITIES_API).await?;

  Ok(())
}

/// For both sides of a move, in that order, so neither governorate is left
/// holding a stale map.
pub async fn forget_cities(city_ids: &[&str]) -> laravel::Result<()> {
  let mut unique: Vec<&str> = Vec::new();
  for &city_id in city_ids {
    if !unique.contains(&city_id) {
      unique.push(city_id);
    }
  }

  for city_id in unique {
    forget_city(city_id).await?;
  }

  Ok(())
}

// PORT STATUS
//   source:     app/Services/Transit/TransitCache.php (71 lines)
//   confidence: high
//   todos:      0
//   notes:      module, not a singleton: callers use transit_cache::CITIES, routes_key(&[String]), map_data_key(&str), forget_city(&str).await? and forget_cities(&[&str]).await? (PHP variadic); cache::forget takes &str and its bool is dropped
//   review:     1 fixed, 2 rejected
