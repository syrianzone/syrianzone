# Ecosystem — Satellite Subdomain Projects

Projects in the syrian.zone ecosystem that live **outside this repository**, served from their own subdomains. Distilled from the planning notes previously kept in `syrianzonepp/external_subdomain_projects.md`.

| Project | URL | Purpose |
|---|---|---|
| Answers | answers.syrian.zone | Community Q&A (Apache Answer). This repo consumes it via the `/api/answers` widget endpoint on the Board, and posts new answers to X as rendered cards (`scripts/answers-card/`, `answers:post-card`). |
| Laqta | laqta.syrian.zone | Open photo archive of Syria. |

> **Merged into this repo:**
> - Wasfatna (`food.syrian.zone`, Syrian recipes) was merged directly into Syrian Zone at `/recipes` (see [modules/recipes.md](modules/recipes.md)). `food.syrian.zone` serves single-hop 301 redirects to `syrian.zone/recipes*`.
> - Codex (`codex.syrian.zone`, Syrian open-source community & projects directory) was merged into Syrian Zone at `/codex`, `/codex/projects`, and `/codex/explore` (with `/syrian-contributors` 301-redirecting to `/codex/explore`; see [modules/codex.md](modules/codex.md)).

Related external-data pages inside this repo that render third-party datasets: `/syid`, `/sites`, `/codex/explore` (GitHub contributors wall), `/house`, `/alignment` (`/party` was phased out and 301-redirects to `/`).
