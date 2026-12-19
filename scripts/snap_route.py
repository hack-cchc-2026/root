#!/usr/bin/env python3
"""Puts a synthetic replay route on real streets without changing its timing.

The ETA (api/src/lib/eta.ts) uses the straight-line distance to the site, so each point is moved to the
first spot along the road route whose straight-line distance to the site is the same as the original's.
Times and speeds stay as they are: the demo still turns at risk at 08:43 and arrives 37 min late.
The road geometry also goes into the JSON as `path`, for the map in the panel.

Uses the public OSRM demo server (router.project-osrm.org), only when regenerating, with fictitious coordinates.

  python3 scripts/snap_route.py data/routes/late-rebar.json --origin -33.218914,-70.65997 --site -33.41,-70.568
"""
import argparse
import json
import math
import urllib.request


def haversine_km(a, b):
    la, lo = math.radians(b[0] - a[0]), math.radians(b[1] - a[1])
    x = math.sin(la / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(lo / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(x))


def road_geometry(origin, site):
    url = (
        f"https://router.project-osrm.org/route/v1/driving/{origin[1]},{origin[0]};{site[1]},{site[0]}"
        "?overview=full&geometries=geojson"
    )
    with urllib.request.urlopen(url, timeout=30) as res:
        data = json.load(res)
    if data.get("code") != "Ok":
        raise SystemExit(f"OSRM: {data.get('code')} {data.get('message', '')}")
    return [(lat, lon) for lon, lat in data["routes"][0]["geometry"]["coordinates"]]


def densify(path, step_km=0.02):
    """Extra points every ~20 m so the match below lands close to the target distance."""
    out = [path[0]]
    for a, b in zip(path, path[1:]):
        n = max(1, int(haversine_km(a, b) / step_km))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    return out


def snap(points, path, site):
    """Walks forward along the road: each point goes to the first spot at its straight-line distance or closer."""
    i, out = 0, []
    for p in points:
        target = haversine_km((p["lat"], p["lon"]), site)
        while i < len(path) - 1 and haversine_km(path[i], site) > target:
            i += 1
        out.append({**p, "lat": round(path[i][0], 6), "lon": round(path[i][1], 6)})
    return out, i


def self_check(before, after, site, geofence_km=0.15):
    """Same straight-line distance outside the geofence (inside it the truck has arrived either way)."""
    worst = max(
        abs(haversine_km((a["lat"], a["lon"]), site) - haversine_km((b["lat"], b["lon"]), site))
        for a, b in zip(before, after)
        if haversine_km((a["lat"], a["lon"]), site) > geofence_km
    )
    assert haversine_km((after[-1]["lat"], after[-1]["lon"]), site) <= geofence_km, "last point outside the geofence"
    assert worst < 0.05, f"straight-line distance changed by {worst:.3f} km"
    assert [p["t"] for p in before] == [p["t"] for p in after]
    return worst


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("route")
    ap.add_argument("--origin", required=True, help="lat,lon on a road, farther from the site than the route start")
    ap.add_argument("--site", required=True, help="lat,lon of the site (sites table)")
    args = ap.parse_args()
    origin = tuple(map(float, args.origin.split(",")))
    site = tuple(map(float, args.site.split(",")))

    with open(args.route) as f:
        route = json.load(f)
    path = densify(road_geometry(origin, site))
    snapped, last = snap(route["points"], path, site)
    worst = self_check(route["points"], snapped, site)

    first = next(j for j, q in enumerate(path) if haversine_km(q, site) <= haversine_km((snapped[0]["lat"], snapped[0]["lon"]), site))
    shown = path[first : last + 1]
    route["points"] = snapped
    route["path"] = [[round(lat, 5), round(lon, 5)] for lat, lon in shown[:: max(1, len(shown) // 600)]] + [[site[0], site[1]]]
    route["note"] = (
        "Sintética sobre calles reales (OSRM): fierro OC-1001 sale de Colina por la Ruta 5, cae en un taco y llega "
        "~40 min tarde a la ventana de 09:00. Regenerar con scripts/snap_route.py si cambian las coordenadas de la obra."
    )
    with open(args.route, "w") as f:
        json.dump(route, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(snapped)} points snapped, {len(route['path'])} path points, max distance drift {worst * 1000:.0f} m")


if __name__ == "__main__":
    main()
