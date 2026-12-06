#!/usr/bin/env python3
"""
Reproducible geographic data & precomputed graph builder for Jisr (جسر).

Reads:
  - Natural Earth 50m/10m vectors (downloaded to scripts/jisr/raw/ if absent, public domain)
  - scripts/jisr/overrides/countries_meta.json (names, aliases, territories, obscurity)
  - scripts/jisr/overrides/edges.json (bridges, land overrides, exceptional sea bridges)

Outputs:
  - public/data/jisr/world.<hash>.geojson (countries, disputed overlays, sea bridges, microstate points)
  - resources/js/Pages/Games/_data/jisr-graph.json (graph + precomputed classifications from SY)
"""

from __future__ import annotations

import hashlib
import heapq
import json
import math
import time
import urllib.request
from collections import deque
from pathlib import Path
from typing import Any

from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon, mapping, shape
from shapely.ops import nearest_points, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
NE_REVISION = "ca96624a56bd078437bca8184e78163e5039ad19"
RAW_DIR = ROOT / "scripts" / "jisr" / "raw" / NE_REVISION
OVERRIDES_DIR = ROOT / "scripts" / "jisr" / "overrides"
OUT_GEOJSON = ROOT / "public" / "data" / "jisr" / "world.geojson"
OUT_GRAPH = ROOT / "resources" / "js" / "Pages" / "Games" / "_data" / "jisr-graph.json"

NE_BASE = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{NE_REVISION}/geojson/"
NE_FILES = [
    "ne_50m_admin_0_map_units.geojson",
    "ne_50m_admin_0_boundary_lines_disputed_areas.geojson",
    "ne_50m_admin_0_breakaway_disputed_areas.geojson",
    "ne_10m_admin_0_map_units.geojson",
]

# Use 10m geometry for small islands and Gibraltar. Keep other land borders
# on the 50m dataset so neighboring polygons share vertices.
USE_10M_ISLAND_CODES = {
    "MT", "SG", "BH", "MV", "NR", "TV", "MH", "KI", "PW", "FM", "TO", "WS",
    "AG", "KN", "LC", "VC", "GD", "BB", "DM", "SC", "KM", "MU", "ST", "CV",
    "GI", "JE", "GG", "IM", "BM", "KY", "TC", "VI", "VG", "AW", "CW", "SX",
    "MQ", "GP", "RE", "YT", "FO", "PM", "GU", "MP", "AS", "CK", "NU", "AX",
}


def ensure_raw_files() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    for fname in NE_FILES:
        dst = RAW_DIR / fname
        if not dst.exists():
            print(f"Downloading {fname}...")
            with urllib.request.urlopen(NE_BASE + fname, timeout=60) as response:
                data = response.read()
            temporary = dst.with_suffix(".tmp")
            temporary.write_bytes(data)
            temporary.replace(dst)


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def round_coords(obj: Any, decimals: int = 3) -> Any:
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(x), decimals) for x in obj]
        return [round_coords(x, decimals) for x in obj]
    return obj


def drop_sliver_holes(geom: Any, min_hole_area: float = 0.001) -> Any:
    """Remove microscopic polygon union sliver holes while preserving real enclaves (e.g. Lesotho, San Marino)."""
    if isinstance(geom, Polygon):
        kept = [ring for ring in geom.interiors if Polygon(ring).area >= min_hole_area]
        return Polygon(geom.exterior, kept)
    if isinstance(geom, MultiPolygon):
        return MultiPolygon([drop_sliver_holes(p, min_hole_area) for p in geom.geoms])
    return geom


def clean_geometry(geom: Any, simplify_tol: float = 0.0, decimals: int = 4) -> dict[str, Any]:
    """
    Serialize geometry preserving exact shared vertices (no per-polygon simplify
    by default, which would tear shared international borders apart).
    Deterministic coordinate rounding maps identical shared border points on
    neighboring countries to the exact same coordinates.
    """
    g = drop_sliver_holes(geom.buffer(0))
    if simplify_tol > 0:
        g = g.simplify(simplify_tol, preserve_topology=True)
    if g.is_empty:
        g = geom.buffer(0)
    m = mapping(g)
    m["coordinates"] = round_coords(m["coordinates"], decimals)
    return m


def representative_anchor(geom: Any) -> tuple[float, float]:
    """Return a visually centered point inside the largest polygon of a geometry."""
    if isinstance(geom, MultiPolygon):
        largest = max(geom.geoms, key=lambda p: p.area)
    else:
        largest = geom
    pt = largest.representative_point()
    return (round(pt.x, 3), round(pt.y, 3))


def geodesic_arc_split(
    lon1: float, lat1: float, lon2: float, lat2: float, steps: int = 24, bow: float = 0.08
) -> list[list[list[float]]]:
    """
    Generate a smooth curved maritime bridge arch between two coastal points
    (spherical interpolation with a gentle architectural arch offset), cleanly
    split at the antimeridian (+-180 deg) so both 2D and 3D Globe render crisply.
    """
    def to_xyz(lon: float, lat: float) -> tuple[float, float, float]:
        rlon, rlat = math.radians(lon), math.radians(lat)
        return (
            math.cos(rlat) * math.cos(rlon),
            math.cos(rlat) * math.sin(rlon),
            math.sin(rlat),
        )

    x1, y1, z1 = to_xyz(lon1, lat1)
    x2, y2, z2 = to_xyz(lon2, lat2)
    dot = max(-1.0, min(1.0, x1 * x2 + y1 * y2 + z1 * z2))
    omega = math.acos(dot)

    # The normal to the great-circle plane sets the direction of the bend.
    nx = y1 * z2 - z1 * y2
    ny = z1 * x2 - x1 * z2
    nz = x1 * y2 - y1 * x2
    nlen = math.sqrt(nx * nx + ny * ny + nz * nz)
    if nlen > 1e-6:
        nx, ny, nz = nx / nlen, ny / nlen, nz / nlen
        if nz < 0:
            nx, ny, nz = -nx, -ny, -nz
    else:
        nx = ny = nz = 0.0

    # Keep short crossings nearly straight.
    arch_amp = min(0.11, omega * bow)

    pts: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        if omega < 1e-6:
            x, y, z = x1, y1, z1
        else:
            s = math.sin(omega)
            a = math.sin((1 - t) * omega) / s
            b = math.sin(t * omega) / s
            x = a * x1 + b * x2
            y = a * y1 + b * y2
            z = a * z1 + b * z2
            if arch_amp > 1e-5:
                lift = math.sin(math.pi * t) * arch_amp
                x += nx * lift
                y += ny * lift
                z += nz * lift
                rlen = math.sqrt(x * x + y * y + z * z)
                x, y, z = x / rlen, y / rlen, z / rlen
        lat = math.degrees(math.atan2(z, math.hypot(x, y)))
        lon = math.degrees(math.atan2(y, x))
        pts.append((lon, lat))

    # Split whenever longitude jumps by > 180 deg
    segments: list[list[list[float]]] = []
    current: list[list[float]] = [[round(pts[0][0], 3), round(pts[0][1], 3)]]
    for i in range(1, len(pts)):
        plon, plat = pts[i - 1]
        clon, clat = pts[i]
        diff = clon - plon
        if abs(diff) > 180.0:
            # Interpolate latitude at +-180
            if diff > 0:
                # wrapped from near -180 to +180
                d1 = plon + 180.0
                d2 = 180.0 - clon
                frac = d1 / (d1 + d2) if (d1 + d2) > 0 else 0.5
                lat_mid = plat + frac * (clat - plat)
                current.append([-180.0, round(lat_mid, 3)])
                segments.append(current)
                current = [[180.0, round(lat_mid, 3)], [round(clon, 3), round(clat, 3)]]
            else:
                # wrapped from near +180 to -180
                d1 = 180.0 - plon
                d2 = clon + 180.0
                frac = d1 / (d1 + d2) if (d1 + d2) > 0 else 0.5
                lat_mid = plat + frac * (clat - plat)
                current.append([180.0, round(lat_mid, 3)])
                segments.append(current)
                current = [[-180.0, round(lat_mid, 3)], [round(clon, 3), round(clat, 3)]]
        else:
            current.append([round(clon, 3), round(clat, 3)])
    if len(current) >= 2:
        segments.append(current)
    return segments


def code_from_ne_feature(props: dict[str, Any], allowed_codes: set[str]) -> str | None:
    adm = props.get("ADM0_A3")
    gu = props.get("GU_A3")
    iso = props.get("ISO_A2_EH") or props.get("ISO_A2")

    if adm in ("ATA", "ATF", "HMD", "SGS", "ATC", "KAS", "IOT", "PCN"):
        return None
    if adm == "SYR":
        return "SY"
    if adm in ("ISR", "PSX"):
        return "PS"
    if adm in ("CYP", "CYN", "CNM", "ESB", "WSB"):
        return "CY"
    if adm in ("SOM", "SOL"):
        return "SO"
    if adm in ("MAR", "SAH"):
        return "MA"
    if adm == "GIB":
        return "GI"
    if adm == "FRA":
        code = "FR" if gu == "FXX" else iso
        return code if code in allowed_codes else None
    if adm == "NOR":
        code = "SJ" if gu == "NSV" else "NO"
        return code if code in allowed_codes else None
    if adm == "NLD":
        code = "NL" if gu == "NLD" else iso
        return code if code in allowed_codes else None
    if adm == "NZL":
        code = "NZ" if gu == "NZL" else iso
        return code if code in allowed_codes else None
    if iso in allowed_codes:
        return iso
    return None


def load_geometries(meta: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    allowed = set(meta.keys())

    with open(RAW_DIR / "ne_50m_admin_0_map_units.geojson", encoding="utf-8") as f:
        u50 = json.load(f)["features"]
    with open(RAW_DIR / "ne_10m_admin_0_map_units.geojson", encoding="utf-8") as f:
        u10 = json.load(f)["features"]
    with open(RAW_DIR / "ne_50m_admin_0_boundary_lines_disputed_areas.geojson", encoding="utf-8") as f:
        disp_lines_raw = json.load(f)["features"]
    with open(RAW_DIR / "ne_50m_admin_0_breakaway_disputed_areas.geojson", encoding="utf-8") as f:
        breakaway_50 = json.load(f)["features"]

    geoms_50: dict[str, list[Any]] = {}
    geoms_10: dict[str, list[Any]] = {}
    disputed_fills: list[dict[str, Any]] = []
    disputed_lines: list[dict[str, Any]] = []

    cyn_geom = None
    sol_geom = None
    sah_geom = None
    golan_geoms: list[Any] = []

    for ft in breakaway_50:
        name = str(ft["properties"].get("NAME") or "").lower()
        if "golan" in name:
            golan_geoms.append(shape(ft["geometry"]).buffer(0))

    for ft in u50:
        props = ft["properties"]
        adm = props.get("ADM0_A3")
        g = shape(ft["geometry"]).buffer(0)
        if adm == "CYN":
            cyn_geom = g
        elif adm == "SOL":
            sol_geom = g
        elif adm == "SAH":
            sah_geom = g
        code = code_from_ne_feature(props, allowed)
        if code:
            geoms_50.setdefault(code, []).append(g)

    for ft in u10:
        props = ft["properties"]
        code = code_from_ne_feature(props, allowed)
        if code and code in USE_10M_ISLAND_CODES:
            geoms_10.setdefault(code, []).append(shape(ft["geometry"]).buffer(0))

    # Merge geometries on unified 50m topology; only pure islands + GI use 10m
    entities: dict[str, Any] = {}
    for code in sorted(allowed):
        src_list = geoms_10.get(code) if code in USE_10M_ISLAND_CODES and code in geoms_10 else geoms_50.get(code)
        if not src_list:
            raise RuntimeError(f"Missing geometry for entity {code}")
        entities[code] = unary_union(src_list).buffer(0)

    # Merge Golan Heights (same 50m vertex topology!) into Syria and clip adjacent polygons cleanly
    if golan_geoms:
        entities["SY"] = unary_union([entities["SY"], *golan_geoms]).buffer(0)
    for nb in ("PS", "JO", "LB", "TR", "IQ"):
        entities[nb] = entities[nb].difference(entities["SY"]).buffer(0)

    # Clip Spain cleanly around 10m Gibraltar so zero overlap exists
    entities["ES"] = entities["ES"].difference(entities["GI"]).buffer(0)

    # Disputed overlays (unsimplified 50m vertices to match countries pixel-for-pixel)
    if sah_geom is not None:
        disputed_fills.append({
            "type": "Feature",
            "properties": {"id": "EH", "nameAr": "الصحراء الغربية", "kind": "disputed_area"},
            "geometry": clean_geometry(sah_geom, 0.0, 4),
        })
    if sol_geom is not None:
        disputed_fills.append({
            "type": "Feature",
            "properties": {"id": "SOL", "nameAr": "أرض الصومال", "kind": "disputed_region"},
            "geometry": clean_geometry(sol_geom, 0.0, 4),
        })
    if cyn_geom is not None:
        disputed_fills.append({
            "type": "Feature",
            "properties": {"id": "CYN", "nameAr": "شمال قبرص", "kind": "disputed_region"},
            "geometry": clean_geometry(cyn_geom, 0.0, 4),
        })

    # Disputed boundary lines (unsimplified 50m)
    for ft in disp_lines_raw:
        props = ft["properties"]
        name = (props.get("NAME") or "").lower()
        brk = (props.get("BRK_NAME") or "").lower()
        if any(k in name or k in brk for k in ("israel", "gaza", "west bank", "golan", "syria")):
            continue
        g = shape(ft["geometry"])
        if g.is_empty:
            continue
        disputed_lines.append({
            "type": "Feature",
            "properties": {"kind": "disputed_line"},
            "geometry": clean_geometry(g, 0.0, 4),
        })

    if cyn_geom is not None:
        cyn_inner = cyn_geom.boundary.intersection(entities["CY"].buffer(-0.005))
        if not cyn_inner.is_empty:
            disputed_lines.append({
                "type": "Feature",
                "properties": {"kind": "disputed_line", "region": "CY"},
                "geometry": clean_geometry(cyn_inner, 0.0, 4),
            })
    if sol_geom is not None:
        sol_inner = sol_geom.boundary.intersection(entities["SO"].buffer(-0.02))
        if not sol_inner.is_empty:
            disputed_lines.append({
                "type": "Feature",
                "properties": {"kind": "disputed_line", "region": "SO"},
                "geometry": clean_geometry(sol_inner, 0.0, 4),
            })

    return entities, disputed_fills, disputed_lines


def compute_edges(
    entities: dict[str, Any], meta: dict[str, Any], edges_cfg: dict[str, Any]
) -> list[dict[str, Any]]:
    from shapely.affinity import translate

    codes = sorted(entities.keys())
    geoms = [entities[c] for c in codes]

    land_override_set = {tuple(sorted(pair)) for pair in edges_cfg["landOverrides"]}
    blocked_set = {tuple(sorted(pair)) for pair in edges_cfg["blockedEdges"]}

    edges_map: dict[tuple[str, str], dict[str, Any]] = {}

    # 1. Exact touching land borders (d < 0.8 km)
    for i, a in enumerate(codes):
        ga = geoms[i]
        ba = ga.bounds
        for j in range(i + 1, len(codes)):
            b = codes[j]
            pair = (a, b)
            if pair in blocked_set:
                continue
            gb = geoms[j]
            bb = gb.bounds
            if ba[2] + 0.1 < bb[0] or bb[2] + 0.1 < ba[0] or ba[3] + 0.1 < bb[1] or bb[3] + 0.1 < ba[1]:
                continue
            p1, p2 = nearest_points(ga, gb)
            d = haversine_km(p1.x, p1.y, p2.x, p2.y)
            if d < 0.8:
                edges_map[pair] = {
                    "from": a,
                    "to": b,
                    "type": "land",
                    "distanceKm": round(d, 1),
                }

    # 2. Explicit land overrides (e.g., MA-MR across W. Sahara & microstate enclaves)
    for a, b in land_override_set:
        pair = (a, b)
        if pair not in edges_map and pair not in blocked_set:
            p1, p2 = nearest_points(entities[a], entities[b])
            edges_map[pair] = {
                "from": a,
                "to": b,
                "type": "land",
                "distanceKm": round(haversine_km(p1.x, p1.y, p2.x, p2.y), 1),
            }

    # 3. Purposeful sea crossings ONLY (isolated islands & intercontinental bridges;
    #    no redundant bridges between mainland countries already linked by land!)
    for item in edges_cfg["seaCrossings"]:
        a, b = sorted((item["from"], item["to"]))
        pair = (a, b)
        if pair in edges_map or pair in blocked_set:
            continue
        ga, gb = entities[a], entities[b]
        p1, p2 = nearest_points(ga, gb)
        best_d = haversine_km(p1.x, p1.y, p2.x, p2.y)
        best_p1, best_p2 = p1, p2

        # Check antimeridian-wrapped nearest coastal points
        for shift in (360.0, -360.0):
            cp1, cp2 = nearest_points(ga, translate(gb, xoff=shift))
            cd = haversine_km(cp1.x, cp1.y, cp2.x - shift, cp2.y)
            if cd < best_d - 0.5:
                best_d = cd
                best_p1 = cp1
                best_p2 = Point(cp2.x - shift, cp2.y)

        edges_map[pair] = {
            "from": a,
            "to": b,
            "type": item["type"],
            "distanceKm": round(best_d, 1),
            "fromCoord": [round(best_p1.x, 3), round(best_p1.y, 3)],
            "toCoord": [round(best_p2.x, 3), round(best_p2.y, 3)],
            "label": item.get("label", ""),
        }

    return sorted(edges_map.values(), key=lambda e: (e["from"], e["to"]))


def bfs_distances(adj: list[list[int]], start: int) -> list[int]:
    n = len(adj)
    dist = [-1] * n
    dist[start] = 0
    q = deque([start])
    while q:
        u = q.popleft()
        du = dist[u] + 1
        for v in adj[u]:
            if dist[v] == -1:
                dist[v] = du
                q.append(v)
    return dist


def shortest_simple_path_through(
    adj: list[list[int]], s: int, t: int, v: int
) -> int | None:
    """
    Exact shortest SIMPLE (vertex-disjoint) path length from s to t passing through v.
    Uses 2-unit successive shortest path (min-cost flow) on the vertex-split graph:
      - Node u (u != v) split into u_in = 2*u, u_out = 2*u + 1 with edge u_in -> u_out (cap 1, cost 0).
      - Undirected edge (a, b) becomes a_out -> b_in and b_out -> a_in (cap 1, cost 1).
      - Source = v_out, Sink = 2*n with s_out -> Sink (cap 1, cost 0) and t_out -> Sink (cap 1, cost 0).
      - v_in is blocked (no incoming edge to v_in) so neither path revisits v.
    Returns exact simple path edge count, or None if v is a dead-end (no simple path exists).
    """
    n = len(adj)
    sink = 2 * n
    total_nodes = 2 * n + 1
    src = 2 * v + 1

    # Residual graph: list of [to, cap, cost, rev_idx]
    g: list[list[list[int]]] = [[] for _ in range(total_nodes)]

    def add_edge(u: int, w: int, cap: int, cost: int) -> None:
        g[u].append([w, cap, cost, len(g[w])])
        g[w].append([u, 0, -cost, len(g[u]) - 1])

    for u in range(n):
        if u != v:
            add_edge(2 * u, 2 * u + 1, 1, 0)
        for w in adj[u]:
            if w != v:
                add_edge(2 * u + 1, 2 * w, 1, 1)

    add_edge(2 * s + 1, sink, 1, 0)
    add_edge(2 * t + 1, sink, 1, 0)

    INF = 10**9
    pot = [0] * total_nodes
    total_cost = 0

    for _ in range(2):
        dist = [INF] * total_nodes
        parent_node = [-1] * total_nodes
        parent_edge = [-1] * total_nodes
        dist[src] = 0
        pq = [(0, src)]
        while pq:
            d, u = heapq.heappop(pq)
            if d != dist[u]:
                continue
            for ei, e in enumerate(g[u]):
                w, cap, cost, _ = e
                if cap <= 0:
                    continue
                nd = d + cost + pot[u] - pot[w]
                if nd < dist[w]:
                    dist[w] = nd
                    parent_node[w] = u
                    parent_edge[w] = ei
                    heapq.heappush(pq, (nd, w))
        if dist[sink] >= INF:
            return None
        for i in range(total_nodes):
            if dist[i] < INF:
                pot[i] += dist[i]
        total_cost += pot[sink]
        # Augment 1 unit
        cur = sink
        while cur != src:
            pu = parent_node[cur]
            pe = parent_edge[cur]
            edge = g[pu][pe]
            edge[1] -= 1
            g[cur][edge[3]][1] += 1
            cur = pu

    return total_cost


def yellow_tolerance(opt_len: int) -> int:
    return max(1, min(3, round(opt_len * 0.35)))


def precompute_targets(
    codes: list[str],
    meta: dict[str, Any],
    edges: list[dict[str, Any]],
    anchors: dict[str, tuple[float, float]],
) -> dict[str, Any]:
    t0 = time.perf_counter()
    idx_of = {c: i for i, c in enumerate(codes)}
    n = len(codes)
    sy_idx = idx_of["SY"]

    adj_all: list[list[int]] = [[] for _ in range(n)]
    adj_sov: list[list[int]] = [[] for _ in range(n)]
    edge_types: dict[tuple[int, int], str] = {}

    for e in edges:
        u, v = idx_of[e["from"]], idx_of[e["to"]]
        adj_all[u].append(v)
        adj_all[v].append(u)
        edge_types[(u, v)] = e["type"]
        edge_types[(v, u)] = e["type"]
        if not meta[e["from"]].get("isTerritory") and not meta[e["to"]].get("isTerritory"):
            adj_sov[u].append(v)
            adj_sov[v].append(u)

    dist_sy_all = bfs_distances(adj_all, sy_idx)
    dist_sy_sov = bfs_distances(adj_sov, sy_idx)

    # Verify 100% reachability of every entity in G_all and every sovereign in G_sov
    unreachable_all = [codes[i] for i in range(n) if dist_sy_all[i] == -1]
    unreachable_sov = [
        codes[i] for i in range(n)
        if not meta[codes[i]].get("isTerritory") and dist_sy_sov[i] == -1
    ]
    if unreachable_all:
        raise RuntimeError(f"Unreachable entities in G_all: {unreachable_all}")
    if unreachable_sov:
        raise RuntimeError(f"Unreachable sovereign states in G_sov: {unreachable_sov}")

    # Precompute targets (sovereign states at distance >= 2 in G_all)
    targets: dict[str, Any] = {}
    hard_boost_examples = {"VA", "MC", "SM", "LI", "NR", "TV", "MH", "KI", "PW", "FM", "TO", "WS", "ST", "AD", "KN", "DM", "VC", "GD", "SC", "MU", "CV"}

    for ti, tcode in enumerate(codes):
        if tcode == "SY" or meta[tcode].get("isTerritory"):
            continue
        d_all = dist_sy_all[ti]
        d_sov = dist_sy_sov[ti]
        if d_all <= 1:
            # Distance 1 neighbor (land or sea, e.g. TR, IQ, JO, LB, PS, CY) — excluded as target
            continue

        dist_t_all = bfs_distances(adj_all, ti)
        dist_t_sov = bfs_distances(adj_sov, ti)
        tol = yellow_tolerance(d_sov)

        # Dual-graph optimal + exact simple-path alternative classification
        cls_chars: list[str] = ["r"] * n
        for vi in range(n):
            if vi == sy_idx or vi == ti:
                cls_chars[vi] = "g"
                continue
            # Optimal if on ANY shortest path in G_sov OR ANY shortest path in G_all
            on_opt_all = (dist_sy_all[vi] + dist_t_all[vi] == d_all)
            on_opt_sov = (
                not meta[codes[vi]].get("isTerritory")
                and dist_sy_sov[vi] != -1
                and dist_t_sov[vi] != -1
                and (dist_sy_sov[vi] + dist_t_sov[vi] == d_sov)
            )
            if on_opt_all or on_opt_sov:
                cls_chars[vi] = "g"
                continue

            # Quick lower-bound prune: simple path length >= dist_sy_all[vi] + dist_t_all[vi]
            lb = dist_sy_all[vi] + dist_t_all[vi]
            if lb > d_sov + tol:
                cls_chars[vi] = "r"
                continue

            # Exact shortest simple path through vi (eliminates all dead-ends & cul-de-sacs!)
            sp = shortest_simple_path_through(adj_all, sy_idx, ti, vi)
            if sp is not None and sp <= d_sov + tol:
                cls_chars[vi] = "y"
            else:
                cls_chars[vi] = "r"

        # Count sea crossings required on minimum-sea optimal path in G_sov (complexity signal)
        # Dijkstra on (hops, sea_count) from SY to T
        INF_TUP = (10**9, 10**9)
        best = [INF_TUP] * n
        best[sy_idx] = (0, 0)
        pq = [(0, 0, sy_idx)]
        while pq:
            h, sc, u = heapq.heappop(pq)
            if (h, sc) != best[u]:
                continue
            for w in adj_sov[u]:
                et = edge_types[(u, w)]
                nsc = sc + (1 if et in ("sea_short", "sea_virtual") else 0)
                cand = (h + 1, nsc)
                if cand < best[w]:
                    best[w] = cand
                    heapq.heappush(pq, (h + 1, nsc, w))
        min_sea_on_opt = best[ti][1]

        # Difficulty scoring & tiering (path length + sea complexity + geographic proximity + rarity)
        obs = int(meta[tcode].get("obscurity", 2))
        is_micro = bool(meta[tcode].get("microstate", False))
        sy_lon, sy_lat = anchors["SY"]
        t_lon, t_lat = anchors[tcode]
        geo_dist_km = haversine_km(sy_lon, sy_lat, t_lon, t_lat)
        diff_score = round(
            d_sov * 1.4
            + min_sea_on_opt * 1.6
            + obs * 2.2
            + (2.5 if is_micro else 0.0)
            + min(3.0, geo_dist_km / 4000.0),
            2,
        )

        tiers: list[str] = []
        # Easy: relatively close to Syria (both hops and real geography) & well-known
        if 2 <= d_sov <= 4 and geo_dist_km <= 3800 and obs == 1 and not (is_micro and d_sov >= 4):
            tiers.append("easy")
        elif d_sov <= 3 and geo_dist_km <= 3000 and obs == 2 and not is_micro:
            tiers.append("easy")

        if d_sov >= 3 and not (obs == 3 and is_micro and d_sov >= 7):
            tiers.append("medium")

        # Hard: distant OR small/rare/microstate (excludes nearby easy/famous countries)
        is_hard_eligible = (
            (d_sov >= 6)
            or (d_sov >= 5 and obs >= 2)
            or (is_micro and obs >= 2)
            or (obs == 3 and d_sov >= 3)
            or (tcode in hard_boost_examples)
        )
        if d_sov <= 5 and obs == 1 and not is_micro and geo_dist_km <= 4500:
            is_hard_eligible = False
        if is_hard_eligible:
            tiers.append("hard")

        # Selection weight in Hard mode (boost microstates, islands & rare countries!)
        hard_weight = 1.0
        if is_hard_eligible:
            if tcode in hard_boost_examples:
                hard_weight = 3.2
            elif is_micro or obs == 3:
                hard_weight = 2.4
            elif obs == 2:
                hard_weight = 1.4
            else:
                hard_weight = 0.85

        targets[tcode] = {
            "optimalSov": d_sov,
            "optimalAll": d_all,
            "seaSteps": min_sea_on_opt,
            "tolerance": tol,
            "difficultyScore": diff_score,
            "tiers": tiers,
            "hardWeight": hard_weight,
            "cls": "".join(cls_chars),
        }

    elapsed = time.perf_counter() - t0
    print(f"Precomputed {len(targets)} targets x {n} entities in {elapsed:.2f}s")
    return targets


def main() -> None:
    ensure_raw_files()
    with open(OVERRIDES_DIR / "countries_meta.json", encoding="utf-8") as f:
        meta = json.load(f)
    with open(OVERRIDES_DIR / "edges.json", encoding="utf-8") as f:
        edges_cfg = json.load(f)

    entities, disputed_fills, disputed_lines = load_geometries(meta)
    edges = compute_edges(entities, meta, edges_cfg)
    codes = sorted(entities.keys())
    anchors = {c: representative_anchor(entities[c]) for c in codes}
    targets = precompute_targets(codes, meta, edges, anchors)

    # Compute areas, anchors, bboxes and build compact world GeoJSON
    country_features: list[dict[str, Any]] = []
    microstate_features: list[dict[str, Any]] = []
    entity_records: list[dict[str, Any]] = []

    for i, code in enumerate(codes):
        g = entities[code]
        m = meta[code]
        area_deg2 = g.area
        anchor = representative_anchor(g)
        minx, miny, maxx, maxy = g.bounds
        is_micro = bool(m.get("microstate", False)) or area_deg2 < 0.12

        # Round shared vertices consistently and avoid simplifying each polygon separately.
        country_features.append({
            "type": "Feature",
            "id": i,
            "properties": {
                "code": code,
                "idx": i,
                "nameAr": m["nameAr"],
                "isTerritory": bool(m.get("isTerritory", False)),
                "isMicrostate": is_micro,
            },
            "geometry": clean_geometry(g, 0.0, 4),
        })

        if is_micro:
            microstate_features.append({
                "type": "Feature",
                "id": i,
                "properties": {
                    "code": code,
                    "idx": i,
                    "nameAr": m["nameAr"],
                    "isTerritory": bool(m.get("isTerritory", False)),
                },
                "geometry": {"type": "Point", "coordinates": [anchor[0], anchor[1]]},
            })

        entity_records.append({
            "id": code,
            "idx": i,
            "nameAr": m["nameAr"],
            "nameEn": m["nameEn"],
            "aliasesAr": m.get("aliasesAr", []),
            "aliasesEn": m.get("aliasesEn", []),
            "continent": m["continent"],
            "isTerritory": bool(m.get("isTerritory", False)),
            **({"sovereignAr": m["sovereignAr"]} if m.get("sovereignAr") else {}),
            "isMicrostate": is_micro,
            "anchor": [anchor[0], anchor[1]],
            "bbox": [round(minx, 2), round(miny, 2), round(maxx, 2), round(maxy, 2)],
        })

    # Build sea bridge features (curved geodesic arches + coastal pier anchor dots)
    sea_bridge_features: list[dict[str, Any]] = []
    bridge_anchor_features: list[dict[str, Any]] = []
    compact_edges: list[dict[str, Any]] = []
    for e_idx, e in enumerate(edges):
        compact_edges.append({
            "from": e["from"],
            "to": e["to"],
            "type": e["type"],
            "distanceKm": e["distanceKm"],
        })
        if e["type"] in ("sea_short", "sea_virtual", "bridge"):
            lon1, lat1 = e["fromCoord"]
            lon2, lat2 = e["toCoord"]
            steps = 32 if e["distanceKm"] > 400 else 16
            segs = geodesic_arc_split(lon1, lat1, lon2, lat2, steps=steps)
            geom = (
                {"type": "LineString", "coordinates": segs[0]}
                if len(segs) == 1
                else {"type": "MultiLineString", "coordinates": segs}
            )
            sea_bridge_features.append({
                "type": "Feature",
                "id": e_idx,
                "properties": {
                    "id": f"{e['from']}-{e['to']}",
                    "from": e["from"],
                    "to": e["to"],
                    "type": e["type"],
                    "distanceKm": e["distanceKm"],
                    "label": e.get("label", ""),
                    "isTerritoryBridge": bool(meta[e["from"]].get("isTerritory") or meta[e["to"]].get("isTerritory")),
                },
                "geometry": geom,
            })
            # Pier anchor endpoints so every bridge visibly docks onto real coastal bridgeheads
            for end_idx, (coord, end_code) in enumerate(((e["fromCoord"], e["from"]), (e["toCoord"], e["to"]))):
                bridge_anchor_features.append({
                    "type": "Feature",
                    "id": e_idx * 2 + end_idx,
                    "properties": {
                        "edgeId": e_idx,
                        "from": e["from"],
                        "to": e["to"],
                        "endCode": end_code,
                        "isTerritoryBridge": bool(meta[e["from"]].get("isTerritory") or meta[e["to"]].get("isTerritory")),
                    },
                    "geometry": {"type": "Point", "coordinates": coord},
                })

    # Write content-hashed world GeoJSON bundle so public/sw.js immutable `/data/` cache
    # never serves stale geometry after a rebuild.
    out_dir = OUT_GEOJSON.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    world_bundle = {
        "countries": {"type": "FeatureCollection", "features": country_features},
        "microstates": {"type": "FeatureCollection", "features": microstate_features},
        "disputedFills": {"type": "FeatureCollection", "features": disputed_fills},
        "disputedLines": {"type": "FeatureCollection", "features": disputed_lines},
        "seaBridges": {"type": "FeatureCollection", "features": sea_bridge_features},
        "bridgeAnchors": {"type": "FeatureCollection", "features": bridge_anchor_features},
    }
    world_bytes = json.dumps(world_bundle, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    world_hash = hashlib.sha256(world_bytes).hexdigest()[:8]
    hashed_path = out_dir / f"world.{world_hash}.geojson"
    for old_file in out_dir.glob("world*.geojson"):
        if old_file != hashed_path:
            old_file.unlink()
    hashed_path.write_bytes(world_bytes)
    world_url = f"/data/jisr/{hashed_path.name}"

    # Write graph + precomputed classification table
    OUT_GRAPH.parent.mkdir(parents=True, exist_ok=True)
    graph_bundle = {
        "version": 1,
        "worldUrl": world_url,
        "startId": "SY",
        "entities": entity_records,
        "edges": compact_edges,
        "targets": targets,
    }
    with open(OUT_GRAPH, "w", encoding="utf-8") as f:
        json.dump(graph_bundle, f, ensure_ascii=False, separators=(",", ":"))

    # Summary stats & sanity checks
    easy_n = sum(1 for t in targets.values() if "easy" in t["tiers"])
    med_n = sum(1 for t in targets.values() if "medium" in t["tiers"])
    hard_n = sum(1 for t in targets.values() if "hard" in t["tiers"])
    print(f"Wrote {hashed_path.relative_to(ROOT)}: {hashed_path.stat().st_size / 1024:.1f} KB")
    print(f"Wrote {OUT_GRAPH.relative_to(ROOT)}: {OUT_GRAPH.stat().st_size / 1024:.1f} KB")
    print(f"Entities: {len(entity_records)} (Sovereign: {sum(1 for e in entity_records if not e['isTerritory'])}, Territories: {sum(1 for e in entity_records if e['isTerritory'])})")
    print(f"Edges: {len(compact_edges)} (land={sum(1 for e in compact_edges if e['type']=='land')}, bridge={sum(1 for e in compact_edges if e['type']=='bridge')}, sea_short={sum(1 for e in compact_edges if e['type']=='sea_short')}, sea_virtual={sum(1 for e in compact_edges if e['type']=='sea_virtual')})")
    print(f"Targets: {len(targets)} (easy={easy_n}, medium={med_n}, hard={hard_n})")

    # Spot-check critical cases
    idx_of = {c: i for i, c in enumerate(codes)}
    def cls_of(target: str, node: str) -> str:
        return targets[target]["cls"][idx_of[node]]

    print("\nSanity spot checks:")
    for t in ("EG", "GR", "FR", "DE", "GB", "US", "BR", "AR", "JP", "AU", "VA", "MC", "SM", "LI", "NR", "TV", "MH"):
        td = targets[t]
        print(f"  SY -> {t}: L_sov={td['optimalSov']}, L_all={td['optimalAll']}, sea={td['seaSteps']}, tiers={td['tiers']}, hardW={td['hardWeight']}")
    print("  Dead-end checks for FR:", {x: cls_of("FR", x) for x in ("IT", "CH", "SM", "VA", "BH", "PT", "MC")})
    print("  Dead-end checks for EG:", {x: cls_of("EG", x) for x in ("PS", "JO", "SA", "BH", "QA", "YE", "CY")})
    print("  South Atlantic checks for BR:", {x: cls_of("BR", x) for x in ("CV", "SN", "MA", "ES", "GL", "CA", "US", "GF")})


if __name__ == "__main__":
    main()
