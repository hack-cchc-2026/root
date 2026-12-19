<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';

  type Props = {
    site: { name: string; lat: number; lon: number; geofence_m: number };
    /** Planned road geometry [lat, lon] (the replay route's `path`). */
    path: [number, number][];
    truck: { lat: number; lon: number; label: string; atRisk: boolean } | null;
  };
  let { site, path, truck }: Props = $props();

  // $state.raw: the update effect must re-run once the map exists.
  let map = $state.raw<L.Map | null>(null);
  let marker: L.CircleMarker | null = null;
  let traveled: L.Polyline | null = null;

  // untrack: `site` is a fresh object on every poll; the map is built once and only the truck layers update.
  const createMap: Attachment<HTMLDivElement> = (el) => untrack(() => {
    const m = L.map(el, { zoomControl: false, attributionControl: true });
    // OSM standard tiles (light use, attribution required); shown in grayscale so the truck and route stand out.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(m);
    L.polyline(path, { color: '#94a3b8', weight: 4, dashArray: '6 6' }).addTo(m);
    L.circle([site.lat, site.lon], { radius: site.geofence_m, color: '#2563eb', weight: 1, fillOpacity: 0.15 }).addTo(m);
    L.circleMarker([site.lat, site.lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 })
      .bindTooltip(site.name, { permanent: true, direction: 'right', offset: [8, 0] })
      .addTo(m);
    traveled = L.polyline([], { color: '#0f172a', weight: 4 }).addTo(m);
    m.fitBounds(L.latLngBounds(path).extend([site.lat, site.lon]), { padding: [24, 24] });
    map = m;
    return () => {
      m.remove();
      map = marker = traveled = null;
    };
  });

  /** Index of the path point closest to the truck (squared degrees are enough at city scale). */
  function nearest(lat: number, lon: number) {
    let best = 0;
    let bestD = Infinity;
    path.forEach(([a, b], i) => {
      const d = (a - lat) ** 2 + (b - lon) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  const traveledPath = $derived(truck ? path.slice(0, nearest(truck.lat, truck.lon) + 1) : []);

  $effect(() => {
    if (!map) return;
    if (!truck) {
      marker?.remove();
      marker = null;
      traveled?.setLatLngs(traveledPath);
      return;
    }
    const color = truck.atRisk ? '#dc2626' : '#0f172a';
    if (!marker) {
      marker = L.circleMarker([truck.lat, truck.lon], { radius: 10, color: '#fff', weight: 3, fillOpacity: 1 })
        .bindTooltip('', { permanent: true, direction: 'top', offset: [0, -10] })
        .addTo(map);
    }
    marker.setLatLng([truck.lat, truck.lon]).setStyle({ fillColor: color }).setTooltipContent(truck.label);
    traveled?.setLatLngs(traveledPath).setStyle({ color });
  });
</script>

<div {@attach createMap} class="h-80 w-full rounded-md [&_.leaflet-tile-pane]:grayscale" role="img" aria-label="Mapa con la ruta del camión y la obra"></div>
