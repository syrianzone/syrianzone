# Production server files

Source of the files the production VPS runs. Changes under `deploy/production/`
trigger the full Docker deploy path in `.github/workflows/deploy.yml`, which
validates and syncs the `/opt/syrianzone/` files automatically (without slowing
down the Fast Hybrid Release path for code-only commits). `Caddyfile.*` remains
manual because `/opt/caddy/Caddyfile` is shared with other sites on the host.

| File | Installed at | Synced by CI |
|---|---|---|
| `docker-compose.yml` | `/opt/syrianzone/docker-compose.yml` | Yes (validated before swap) |
| `deploy.sh` | `/opt/syrianzone/deploy.sh` (executable) | Yes |
| `deploy-fast.sh` | `/opt/syrianzone/deploy-fast.sh` (executable) | Yes |
| `render-override.sh` | `/opt/syrianzone/render-override.sh` (executable) | Yes |
| `Caddyfile.syrian.zone` | the `syrian.zone { … }` block of `/opt/caddy/Caddyfile` | Manual (shared Caddyfile) |

How the blue/green switch works and how to operate it:
[docs/getting-started/deployment.md](../../docs/getting-started/deployment.md).
Why: [docs/adr/0003-zero-downtime-deploys.md](../../docs/adr/0003-zero-downtime-deploys.md).

## Rollback after the dedicated media switch

Once the dedicated writer admits traffic, roll back only to a release that supports
the dedicated media endpoint and the retained-copy deletion settings. Before routing
to the rollback release, verify its effective media bucket and endpoint, confirm the
private backup bucket stays on its original endpoint, and read a private test object
present only in the dedicated bucket. Keep the dedicated writer settings during the
rollback. A release that only uses the source writer requires a separately approved
reverse reconciliation of destination writes and erasures before it can serve traffic.
