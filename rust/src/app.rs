use laravel::foundation::ApplicationBuilder;
use laravel::{Application, inertia, model};

use crate::http::middleware::handle_inertia_requests::HandleInertiaRequests;
use crate::models::user::User;
use crate::{probe, routes};

pub fn configure() -> ApplicationBuilder {
  Application::configure()
    .with_migrations(laravel::db::migrations!("database/migrations"))
    .with_schema(laravel::db::schema!("database/schema"))
    .with_auth(|auth, _| {
      auth.session::<model::Users<User>>();
    })
    .with_routing(|routing, _| {
      routing
        .web(routes::web::routes)
        .api(routes::api::routes)
        .channels(routes::channels::routes)
        .health("/up");
    })
    .with_errors(|errors, _| {
      probe::errors::configure(errors);
    })
    .with_middleware(|middleware, _| {
      middleware.append(probe::middleware::stamp_global);
      middleware.web(|web| {
        web.append(inertia::middleware(HandleInertiaRequests));
      });
    })
}

pub fn create() -> Application {
  configure().create()
}
