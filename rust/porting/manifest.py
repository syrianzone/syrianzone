#!/usr/bin/env python3
# manifest.py: the port work queue. The files decide what is left, never memory.
#
# usage:
#   manifest.py build            walk the PHP source, write manifest.tsv, tests-manifest.tsv, skipped.tsv, deps.tsv
#   manifest.py status           per wave: units, targets, done, pending (reads manifest.tsv, checks the disk now)
#   manifest.py pending <wave>   the pending units of one wave, with every file
#
# manifest.tsv: unit, wave, source, loc, target.  tests-manifest.tsv: unit, source, loc, target (testing.md section 2;
# "-" means the file ports to nothing). skipped.tsv: source, loc, reason (config files the framework's own sections
# cover, non-PHP data). modgen.py reads manifest.tsv only.
#
# design:
# - target = the File placement table in PORTING.md, applied mechanically (snake() below). Odd names are printed.
# - atoms: sources that share one target (a model and its factory, the providers and bootstrap/app.php) are one node.
# - dependencies: top-level `use` lines, fully qualified App\ and Database\ names, bare names of classes in the
#   same namespace, and config('<name>. reads of a ported config file. Comments are stripped first. Migrations and
#   views are in the graph too: data migrations call models and services, and app.blade.php calls Support classes.
#   Each cycle group is ordered dependencies-first (Eades, Lin, Smyth) and every edge against that order is cut and
#   printed.
# - wave = max(layer floor, 1 + max wave of dependencies). Floors: support, config, migrations, views 0, models 1,
#   services and observers 2, http, mcp, console, jobs, providers 3. Seeders: one after the last model. Routes: one
#   after everything else except migrations.
# - units: atoms of one wave and one layer in path order, cut at 600..1400 lines or 12 files. A directory change
#   cuts once the unit has 600 lines. A file over 1400 lines is alone.
# - done = the target file exists. Skeleton files that ship with the app only count once they hold "PORT STATUS".
import collections
import csv
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
HERE = ROOT / "rust" / "porting"
LO, HI, CAP = 600, 1400, 12
TEST_LO, TEST_HI = 800, 1500
SKELETON = {  # files the app skeleton already holds, so existence alone says nothing
  "rust/src/app.rs", "rust/src/models/user.rs", "rust/src/routes/api.rs", "rust/src/routes/channels.rs", "rust/src/routes/web.rs",
  "rust/src/http/middleware/handle_inertia_requests.rs", "rust/src/config/cors.rs", "rust/src/config/services.rs",
  "rust/src/console/mod.rs", "rust/resources/views/app.html",
  "rust/database/migrations/0001_01_01_000000_create_users_table.rs", "rust/database/migrations/0001_01_01_000001_create_cache_table.rs",
  "rust/database/migrations/0001_01_01_000002_create_jobs_table.rs",
}
# Skipped config files: the framework section (laravel-rust-core/src/config/<name>.rs) reads the same env vars.
# Each reason names every value that differs from the stock vendor/laravel/framework/config file. config/broadcasting.php
# is ported, not skipped: app.blade.php reads its non-stock connections.reverb.client block (VITE_REVERB_* fallbacks).
CONFIG_SKIP = {
  "auth": "stock guard, provider and password broker; AUTH_MODEL defaults to User",
  "cache": "stock stores; differs: prefix default is slug(APP_NAME, '_') . '_cache_' (stock 'syrian-zone-cache-'), framework"
           " default store is memory, so CACHE_STORE=database must stay in env (rust/.env.example has it)",
  "database": "stock connections chosen by env (MySQL in production, SQLite in tests); the skeleton has src/config/database.rs",
  "inertia": "differs: SSR url is fixed to http://127.0.0.1:13714, pages path is resources/js/Pages; see the inertia appendix",
  "logging": "stock channels plus a sentry_logs channel; see the services appendix",
  "mail": "stock mailers; the log mailer is the default",
  "queue": "stock connections; differs: database retry_after is 330 (stock 90). NO EQUIVALENT in the framework section"
           " (laravel-rust-core src/config/queue.rs:282 DatabaseQueue has connection, table, queue only); the jobs unit handles it",
  "scout": "stock; the collection driver is the default",
  "session": "stock; differs: secure defaults to APP_ENV == production (framework: APP_URL starts with https), framework"
             " default driver is cookie, so SESSION_DRIVER=database must stay in env (rust/.env.example has it)",
}
# Views that port to nothing, with the reason. Empty: tests/Feature/SiteModuleCatalogueTest.php renders components/project-icon.
VIEW_SKIP = {}
# (path prefix, top slug, cycle rank, floor). floor is a wave number, or the name of a computed floor.
LAYERS = [
  ("app/Support/", "support", 0, 0), ("app/Exceptions/", "exceptions", 0, 0), ("app/Casts/", "casts", 0, 0),
  ("app/Events/", "events", 0, 0), ("app/Http/Responses/", "responses", 0, 0), ("config/", "config", 0, 0),
  ("database/migrations/", "migrations", 0, 0), ("resources/views/", "views", 0, 0),
  ("app/Models/", "models", 1, 1), ("database/factories/", "models", 1, 1),
  ("app/Services/", "services", 2, 2), ("app/Observers/", "observers", 2, 2),
  ("app/Http/Controllers/", "handlers", 3, 3), ("app/Http/Middleware/", "middleware", 3, 3), ("app/Mcp/", "mcp", 3, 3),
  ("app/Console/", "console", 3, 3), ("app/Jobs/", "jobs", 3, 3), ("app/Providers/", "providers", 4, 3), ("bootstrap/", "providers", 4, 3),
  ("database/seeders/", "seeders", 4, "seeders"), ("routes/", "routes", 5, "routes"),
]
SHARED_OK = {"rust/src/app.rs"}  # shared targets besides model plus factory; PORTING.md maps every provider and bootstrap/app.php here
sys.setrecursionlimit(10000)


def snake(name):
  name = re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z0-9])(?=[A-Z])", "_", name)
  return name.replace("-", "_").lower()


def layer(rel):
  return next(entry for entry in LAYERS if rel.startswith(entry[0]))


def loc_of(path):
  return len(path.read_text(encoding="utf-8", errors="replace").splitlines())


def php_stem(rel):
  name = rel.rsplit("/", 1)[-1]
  return name[: -len(".blade.php")] if name.endswith(".blade.php") else name[:-4]


def target_of(rel, models, odd):
  parts = rel.split("/")
  stem, dirs = php_stem(rel), parts[:-1]
  if rel == "bootstrap/app.php" or parts[:2] == ["app", "Providers"]:
    return "rust/src/app.rs"
  for seg in dirs + [stem]:
    if re.search(r"[A-Z]{2}|\d", seg) and not rel.startswith("database/migrations/") or "-" in seg:
      odd.append((rel, seg, seg + " (views keep their names)" if parts[0] == "resources" else snake(seg)))
  if parts[0] == "app":
    sub = dirs[1:]
    if sub[:2] == ["Console", "Commands"]:
      sub = ["Console"] + sub[2:]
    if sub[:2] == ["Http", "Controllers"]:
      sub = ["Http", "handlers"] + sub[2:]
      if stem == "Controller":
        odd.append((rel, "Controller", "controller (base class keeps its name, the suffix rule would leave nothing)"))
      elif stem.endswith("Controller"):
        stem = stem[: -len("Controller")]
    return "rust/src/" + "/".join([snake(s) for s in sub] + [snake(stem)]) + ".rs"
  if parts[0] == "routes":
    return "rust/src/console/schedule.rs" if stem == "console" else f"rust/src/routes/{snake(stem)}.rs"  # modgen.py owns every mod.rs
  if parts[0] == "config":
    return f"rust/src/config/{snake(stem)}.rs"
  if rel.startswith("database/migrations/"):
    return f"rust/database/migrations/{stem}.rs"
  if rel.startswith("database/seeders/"):
    return "rust/database/seeders/" + "/".join([snake(s) for s in dirs[2:]] + [snake(stem)]) + ".rs"
  if rel.startswith("database/factories/"):
    model = models.get(stem[: -len("Factory")])
    if model is None:
      odd.append((rel, stem, "NO MODEL FOUND for this factory"))
    return model
  if rel.startswith("resources/views/"):  # PORTING.md names no hyphen rule for views, so they keep their names
    return "rust/resources/views/" + "/".join(dirs[2:] + [stem]) + ".html"
  raise ValueError(rel)


# ***** dependencies *****
def strip_comments(text):
  text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
  text = re.sub(r"(?m)(^|\s)//.*$", r"\1", text)
  return re.sub(r"(?m)^\s*#(?!\[).*$", "", text)


def imports_of(text):
  names = set()
  for match in re.finditer(r"(?m)^use\s+(?!function\b|const\b)([^;]+);", text):
    clause = re.sub(r"\s+as\s+\w+", "", match.group(1)).strip()
    grouped = re.match(r"([^{]+)\{([^}]*)\}", clause)
    if grouped:
      names |= {grouped.group(1).strip() + part.strip() for part in grouped.group(2).split(",") if part.strip()}
    else:
      names.add(clause.lstrip("\\"))
  return names


def dependencies(rel, index, by_ns, configs):
  text = strip_comments((ROOT / rel).read_text(encoding="utf-8", errors="replace"))
  names = imports_of(text) | set(re.findall(r"\b((?:App|Database)(?:\\\w+)+)", text.replace("\\\\", "\\")))
  ns = re.search(r"(?m)^namespace\s+([^;]+);", text)
  for short in by_ns.get(ns.group(1) if ns else None, []):
    if re.search(r"(?<![\w$\\>'\"-])" + short + r"(?=\s*(?:::|\(|\$|[|&,;){?])|\s+\$)", text):
      names.add(f"{ns.group(1)}\\{short}")
  # a config read needs the section type from rust/src/config/<name>.rs
  read = set(re.findall(r"\b(?:config\(|Config::\w+\()\s*['\"]([\w-]+)[.'\"]", text))
  return ({index[name] for name in names if name in index} | {configs[c] for c in read if c in configs}) - {rel}


# ***** cycles and waves *****
def sccs(nodes, edges):
  order, low, stack, on, found, counter = {}, {}, [], set(), [], [0]

  def visit(node):
    order[node] = low[node] = counter[0]
    counter[0] += 1
    stack.append(node)
    on.add(node)
    for dep in sorted(edges[node]):
      if dep not in order:
        visit(dep)
        low[node] = min(low[node], low[dep])
      elif dep in on:
        low[node] = min(low[node], order[dep])
    if low[node] == order[node]:
      comp = []
      while True:
        comp.append(stack.pop())
        on.discard(comp[-1])
        if comp[-1] == node:
          break
      found.append(comp)

  for node in sorted(nodes):
    if node not in order:
      visit(node)
  return found


def break_cycles(nodes, edges, rank, label):
  """Order each cycle group dependencies-first (Eades, Lin, Smyth), then cut every edge that points forward in that order."""
  cuts = []
  for comp in sorted((sorted(c) for c in sccs(nodes, edges) if len(c) > 1), key=lambda c: c[0]):
    inside = set(comp)
    deps = {u: {v for v in edges[u] if v in inside} for u in comp}
    users = {u: {w for w in comp if u in deps[w]} for u in comp}
    left, front, back = set(comp), [], []
    while left:
      moved = True
      while moved:
        moved = False
        for u in sorted(left):
          if u in left and not deps[u] & left:
            front.append(u)
            left.discard(u)
            moved = True
        for u in sorted(left):
          if u in left and not users[u] & left:
            back.insert(0, u)
            left.discard(u)
            moved = True
      if left:
        pick = min(left, key=lambda u: (-(len(users[u] & left) - len(deps[u] & left)), rank[u], u))
        front.append(pick)
        left.discard(pick)
    pos = {u: i for i, u in enumerate(front + back)}
    for u in comp:
      for v in sorted(deps[u]):
        if pos[v] > pos[u]:
          edges[u].discard(v)
          cuts.append(f"{label[u]} -> {label[v]} ({'upward layer edge' if rank[v] > rank[u] else 'same or lower layer'})")
  return cuts


def compute_waves(nodes, edges, floors):
  memo = {}

  def wave(node):
    if node not in memo:
      memo[node] = max([floors[node]] + [wave(dep) + 1 for dep in edges[node]])
    return memo[node]

  return {node: wave(node) for node in nodes}


# ***** packing *****
def pack(items, lo, hi, cap):
  """items: dicts with dir, loc, n. Returns lists of items."""
  units, cur, loc, n = [], [], 0, 0
  for item in items:
    full = cur and (loc + item["loc"] > hi or n + item["n"] > cap)
    moved = cur and item["dir"] != cur[-1]["dir"] and loc >= lo
    if full or moved:
      units.append(cur)
      cur, loc, n = [], 0, 0
    cur.append(item)
    loc, n = loc + item["loc"], n + item["n"]
  return units + [cur] if cur else units


def slug(dirs):
  firsts = [snake(d.replace("/", "_")) or "root" for d in dirs]
  return firsts[0] if len(set(firsts)) == 1 else f"{firsts[0]}-to-{firsts[-1]}"


# ***** build *****
def collect():
  rels = [p.relative_to(ROOT).as_posix() for base in ("app", "routes", "database/seeders", "database/factories", "database/migrations")
          for p in sorted((ROOT / base).rglob("*.php"))]
  skipped = []
  rels.append("bootstrap/app.php")
  for path in sorted((ROOT / "resources/views").rglob("*.blade.php")):
    rel = path.relative_to(ROOT).as_posix()
    if rel in VIEW_SKIP:
      skipped.append((rel, loc_of(path), VIEW_SKIP[rel]))
    else:
      rels.append(rel)
  for path in sorted((ROOT / "config").glob("*.php")):
    name = path.stem
    if name in CONFIG_SKIP:
      skipped.append((f"config/{name}.php", loc_of(path), CONFIG_SKIP[name]))
    else:
      rels.append(f"config/{name}.php")
  for path in sorted((ROOT / "database/seeders").rglob("*")):
    if path.is_file() and path.suffix != ".php":
      skipped.append((path.relative_to(ROOT).as_posix(), loc_of(path), "data file, the Rust seeder reads it in place from the shared database/seeders/data"))
  return rels, skipped


def build():
  rels, skipped = collect()
  models = {php_stem(r): target_of(r, {}, []) for r in rels if r.startswith("app/Models/")}
  odd = []
  atoms = collections.OrderedDict()  # target -> sources, the model first
  for rel in rels:
    atoms.setdefault(target_of(rel, models, odd), []).append(rel)
  ok_shared = lambda target, srcs: (target in SHARED_OK) or (len(srcs) == 2 and srcs[1].startswith("database/factories/"))
  errors = [f"ERROR shared target {t}: {s}" for t, s in atoms.items() if len(s) > 1 and not ok_shared(t, s)] + [
    f"ERROR no target: {s}" for t, s in atoms.items() if t is None]
  loc = {rel: loc_of(ROOT / rel) for rel in rels}
  by_target = {rel: t for t, srcs in atoms.items() for rel in srcs}

  # graph over atoms, every source included
  graph_rels = rels
  configs = {php_stem(r): r for r in rels if r.startswith("config/")}
  index, by_ns = {}, collections.defaultdict(list)
  for rel in graph_rels:
    if rel.startswith(("app/", "database/seeders/", "database/factories/")):
      ns = re.search(r"(?m)^namespace\s+([^;]+);", (ROOT / rel).read_text(encoding="utf-8", errors="replace"))
      if ns:
        index[f"{ns.group(1)}\\{php_stem(rel)}"] = rel
        by_ns[ns.group(1)].append(php_stem(rel))
  nodes = {by_target[r] for r in graph_rels}
  edges = {t: set() for t in nodes}
  for rel in graph_rels:
    for dep in dependencies(rel, index, by_ns, configs):
      if by_target[dep] != by_target[rel]:
        edges[by_target[rel]].add(by_target[dep])
  first = {t: atoms[t][0] for t in nodes}
  rank = {t: layer(first[t])[2] for t in nodes}
  # deps.tsv keeps every edge, also the ones the cycle breaker cuts: queue.py walks it for the closure of an entry point.
  with open(HERE / "deps.tsv", "w", encoding="utf-8", newline="") as f:
    out = csv.writer(f, delimiter="\t", lineterminator="\n")
    out.writerow(["target", "needs"])
    out.writerows((t, d) for t in sorted(nodes) for d in sorted(edges[t]))
  cuts = break_cycles(nodes, edges, rank, first)

  floors = {t: layer(first[t])[3] for t in nodes}
  kinds = {t: floors[t] for t in nodes}
  for t in nodes:
    floors[t] = 0 if isinstance(floors[t], str) else floors[t]
  waves = compute_waves(nodes, edges, floors)
  floors.update({t: max(waves[m] for m in nodes if layer(first[m])[1] == "models") + 1 for t in nodes if kinds[t] == "seeders"})
  waves = compute_waves(nodes, edges, floors)
  late = [w for m, w in waves.items() if kinds[m] != "routes" and not first[m].startswith("database/migrations/")]
  floors.update({t: max(late) + 1 for t in nodes if kinds[t] == "routes"})
  waves = compute_waves(nodes, edges, floors)

  # units
  rows = []
  groups = collections.defaultdict(list)
  for target, srcs in atoms.items():
    groups[(waves[target], layer(srcs[0])[1])].append(
      {"srcs": srcs, "target": target, "loc": sum(loc[s] for s in srcs), "n": len(srcs), "dir": srcs[0].rsplit("/", 1)[0]})
  for (wave, top), items in sorted(groups.items()):
    items.sort(key=lambda i: (i["dir"], i["srcs"][0]))  # a directory stays contiguous
    if top in ("migrations", "views"):
      units, cur, n, size = [], [], 0, 0
      for item in items:
        cur.append(item)
        n, size = n + 1, size + item["loc"]
        if n == 15 or (n >= 12 and size >= 900) or size >= HI:
          units.append(cur)
          cur, n, size = [], 0, 0
      units = units + [cur] if cur else units
      names = [f"{top}-{k}" for k in range(1, len(units) + 1)]
    else:
      units = pack(items, LO, HI, CAP)
      prefix = next(e[0] for e in LAYERS if e[1] == top and any(i["srcs"][0].startswith(e[0]) for i in items))
      seen = collections.Counter()
      names = []
      for unit in units:
        dom = slug([(u["dir"] + "/")[len(prefix):].strip("/") for u in unit])
        seen[dom] += 1
        names.append(f"{top}-{dom}-{seen[dom]}")
    for unit, name in zip(units, names):
      for item in unit:
        rows += [(f"w{wave}-{name}", wave, s, loc[s], item["target"]) for s in item["srcs"]]
  rows.sort(key=lambda r: (r[1], r[0], r[2]))

  with open(HERE / "manifest.tsv", "w", encoding="utf-8", newline="") as f:
    out = csv.writer(f, delimiter="\t", lineterminator="\n")
    out.writerow(["unit", "wave", "source", "loc", "target"])
    out.writerows(rows)
  with open(HERE / "skipped.tsv", "w", encoding="utf-8", newline="") as f:
    out = csv.writer(f, delimiter="\t", lineterminator="\n")
    out.writerow(["source", "loc", "reason"])
    out.writerows(skipped)
  build_tests()
  report(rows, rels, errors, odd, cuts, skipped)


def test_target(rel):
  """(binary, target) per the layout table in testing.md section 2. Binary "support" is shared code, not a binary."""
  parts = rel.split("/")[1:]
  name = snake(php_stem(rel).removesuffix("Test"))
  if parts == ["TestCase.php"]:
    return "support", "-"
  if parts == ["Pest.php"] or parts[0] == "Support":
    return "support", f"rust/tests/support/{name}.rs"
  if parts[0] == "Unit":
    return "unit", "/".join(["rust/tests/unit"] + [snake(d) for d in parts[1:-1]] + [name]) + ".rs"
  if len(parts) == 2:  # tests/Feature/<Name>Test.php splits by first letter
    binary = "feature_a_f" if parts[1][0] <= "F" else "feature_g_r" if parts[1][0] <= "R" else "feature_s_z"
  else:
    binary = "/".join(snake(d) for d in parts[1:-1])
  return binary, f"rust/tests/{binary}/{name}.rs"


def build_tests():
  files = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "tests").rglob("*.php"))
  items = sorted(({"rel": r, "loc": loc_of(ROOT / r), "n": 1, "dir": test_target(r)[0], "target": test_target(r)[1]} for r in files),
                 key=lambda i: (i["dir"], i["rel"]))
  rows = []
  top_groups = collections.defaultdict(list)  # feature binaries pack together in binary order, unit and support alone
  for it in items:
    top_groups["support" if it["dir"] == "support" else "unit" if it["dir"] == "unit" else "feature"].append(it)
  for top, its in sorted(top_groups.items()):
    seen = collections.Counter()
    for unit in pack(its, TEST_LO, TEST_HI, 10**6):
      dom = slug([u["dir"] for u in unit])
      seen[dom] += 1
      rows += [(f"t-{top}-{dom}-{seen[dom]}", u["rel"], u["loc"], u["target"]) for u in unit]
  with open(HERE / "tests-manifest.tsv", "w", encoding="utf-8", newline="") as f:
    out = csv.writer(f, delimiter="\t", lineterminator="\n")
    out.writerow(["unit", "source", "loc", "target"])
    out.writerows(rows)
  sizes = collections.defaultdict(int)
  for r in rows:
    sizes[r[0]] += r[2]
  dup = [t for t, k in collections.Counter(r[3] for r in rows).items() if k > 1 and t != "-"]
  print(f"tests-manifest.tsv: {len(rows)} files, {len(sizes)} units, {min(sizes.values())}..{max(sizes.values())} lines per unit")
  for t in dup:
    print(f"ERROR shared test target {t}")


def report(rows, rels, errors, odd, cuts, skipped):
  sources = [r[2] for r in rows]
  app_php = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "app").rglob("*.php"))
  missing = [p for p in app_php if sources.count(p) != 1]
  errors += [f"ERROR app file not listed exactly once: {p}" for p in missing]
  print(f"manifest.tsv: {len(rows)} source files, {len({r[0] for r in rows})} units, {len({r[4] for r in rows})} targets; app PHP files listed once: {len(app_php) - len(missing)}/{len(app_php)}")
  print(f"skipped.tsv: {len(skipped)} entries")
  print("\nper wave (units, files, lines)")
  for wave in sorted({r[1] for r in rows}):
    mine = [r for r in rows if r[1] == wave]
    print(f"  wave {wave}: {len({r[0] for r in mine})} units, {len(mine)} files, {sum(r[3] for r in mine)} lines")
  print("\nper top-level directory (files, lines)")
  tops = collections.defaultdict(lambda: [0, 0])
  for r in rows:
    p = r[2].split("/")
    key = "/".join(p[:2]) if p[0] in ("app", "database") else p[0]
    tops[key][0] += 1
    tops[key][1] += r[3]
  for key, (n, size) in sorted(tops.items()):
    print(f"  {key}: {n} files, {size} lines")
  sizes = collections.defaultdict(lambda: [0, 0])
  for r in rows:
    sizes[r[0]][0] += r[3]
    sizes[r[0]][1] += 1
  big = {u: v for u, v in sizes.items() if (v[0] > HI or v[1] > CAP) and u.split("-")[1] not in ("migrations", "views")}
  print(f"\nunits over {HI} lines or {CAP} files: {len(big)} {sorted(big)}")
  print(f"units under 150 lines: {sum(1 for v in sizes.values() if v[0] < 150)} of {len(sizes)}")
  print(f"\nambiguous or odd mappings: {len(odd)}")
  for rel, seg, result in sorted(set(odd)):
    print(f"  {rel}: {seg} -> {result}")
  print(f"\ncycle edges dropped: {len(cuts)}")
  for cut in cuts:
    print(f"  {cut}")
  for e in errors:
    print(e)
  if errors:
    sys.exit(1)


# ***** status and pending *****
def done(target):
  path = ROOT / target
  if not path.is_file():
    return False
  return target not in SKELETON or "PORT STATUS" in path.read_text(encoding="utf-8", errors="replace")


def read_manifest():
  with open(HERE / "manifest.tsv", encoding="utf-8", newline="") as f:
    return list(csv.DictReader(f, delimiter="\t"))


def status():
  rows = read_manifest()
  state = {t: done(t) for t in {r["target"] for r in rows}}
  print(f"{'wave':>4} {'units':>6} {'u_done':>6} {'targets':>8} {'done':>6} {'pending':>8} {'loc_pending':>12}")
  total = [0] * 6
  for wave in sorted({int(r["wave"]) for r in rows}):
    mine = [r for r in rows if int(r["wave"]) == wave]
    units = {r["unit"] for r in mine}
    udone = {u for u in units if all(state[r["target"]] for r in mine if r["unit"] == u)}
    targets = {r["target"] for r in mine}
    ndone = sum(state[t] for t in targets)
    pend_loc = sum(int(r["loc"]) for r in mine if not state[r["target"]])
    line = [len(units), len(udone), len(targets), ndone, len(targets) - ndone, pend_loc]
    total = [a + b for a, b in zip(total, line)]
    print(f"{wave:>4} " + " ".join(f"{v:>{w}}" for v, w in zip(line, (6, 6, 8, 6, 8, 12))))
  print(f"{'all':>4} " + " ".join(f"{v:>{w}}" for v, w in zip(total, (6, 6, 8, 6, 8, 12))))


def pending(wave):
  rows = [r for r in read_manifest() if int(r["wave"]) == wave]
  units = collections.OrderedDict()
  for r in rows:
    units.setdefault(r["unit"], []).append(r)
  for unit, files in units.items():
    todo = [r for r in files if not done(r["target"])]
    if todo:
      print(f"{unit}  ({len(todo)}/{len(files)} files pending, {sum(int(r['loc']) for r in todo)} lines)")
      for r in files:
        print(f"  {'todo' if not done(r['target']) else 'done'}  {r['source']}  {r['loc']}  ->  {r['target']}")


if __name__ == "__main__":
  args = sys.argv[1:]
  if args == ["build"]:
    build()
  elif args == ["status"]:
    status()
  elif len(args) == 2 and args[0] == "pending":
    pending(int(args[1]))
  else:
    sys.exit("usage: manifest.py build | status | pending <wave>")
