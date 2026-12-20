<script lang="ts">
  import { untrack } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';

  type Point = { lat: number; lng: number };
  type Props = {
    site: Point;
    sensors: (Point & { id: string; nombre: string })[];
    receptors: (Point & { id: number; nombre: string; tipo: string })[];
    /** The sensor is over the limit right now: paint it red. */
    over: boolean;
  };
  let { site, sensors, receptors, over }: Props = $props();

  let map = $state.raw<L.Map | null>(null);
  let sensorMarkers: L.CircleMarker[] = [];

  // untrack: the props are fresh objects on every poll; the map is built once and only the sensor color updates.
  const createMap: Attachment<HTMLDivElement> = (el) =>
    untrack(() => {
      const m = L.map(el, { zoomControl: false, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(m);
      L.circleMarker([site.lat, site.lng], { radius: 9, color: '#fff', weight: 2, fillColor: '#005eb8', fillOpacity: 1 })
        .bindTooltip('Obra', { permanent: true, direction: 'right', offset: [8, 0] })
        .addTo(m);
      for (const r of receptors)
        L.circleMarker([r.lat, r.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#1d252c', fillOpacity: 1 })
          .bindTooltip(r.nombre, { direction: 'top', offset: [0, -6] })
          .addTo(m);
      sensorMarkers = sensors.map((s) =>
        L.circleMarker([s.lat, s.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#00843d', fillOpacity: 1 })
          .bindTooltip(`Sensor: ${s.nombre}`, { permanent: true, direction: 'left', offset: [-8, 0] })
          .addTo(m),
      );
      const all: L.LatLngExpression[] = [[site.lat, site.lng], ...sensors.map((s): L.LatLngExpression => [s.lat, s.lng]), ...receptors.map((r): L.LatLngExpression => [r.lat, r.lng])];
      m.fitBounds(L.latLngBounds(all), { padding: [28, 28] });
      map = m;
      return () => {
        m.remove();
        map = null;
        sensorMarkers = [];
      };
    });

  $effect(() => {
    if (!map) return;
    for (const mk of sensorMarkers) mk.setStyle({ fillColor: over ? '#c8102e' : '#00843d' });
  });
</script>

<div {@attach createMap} class="isolate z-0 h-72 w-full rounded-md [&_.leaflet-tile-pane]:grayscale" role="img" aria-label="Mapa de la obra, el sensor y los vecinos"></div>
