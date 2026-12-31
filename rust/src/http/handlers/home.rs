use laravel::inertia::{self, Page};

pub async fn index() -> Page {
  inertia::render("Home", ())
}

// PORT STATUS
//   source:     app/Http/Controllers/HomeController.php (13 lines)
//   confidence: high
//   todos:      0
//   notes:      inertia::render("Home", ()) as inertia.md section 3 and verified.md 13.1; the page gets only the shared props, as in PHP
//   review:     0 fixed, 0 rejected
