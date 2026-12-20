// Agente de clima: pronóstico por hora × faenas del día. Los riesgos (franjas sobre umbral) salen de aquí; Claude decide qué cambiar.
// La demo corre en 2027, así que no hay pronóstico real: se usa un escenario sintético y la herramienta lo dice.
import { fmtDate, horarioText, loadSite } from './noise.ts';

export type HourForecast = { hora: number; temp_c: number; uv: number; viento_kmh: number; lluvia_pct: number; pm10: number };
export type Risk = 'calor' | 'uv' | 'viento' | 'lluvia' | 'pm10';

/** Umbrales indicativos y configurables (docs/fuentes.md, por verificar): no son norma de la obra. */
export const CLIMATE_LIMITS: Record<Risk, number> = { calor: 30, uv: 8, viento: 30, lluvia: 60, pm10: 130 };

const VALUE: Record<Risk, (h: HourForecast) => number> = {
  calor: (h) => h.temp_c,
  uv: (h) => h.uv,
  viento: (h) => h.viento_kmh,
  lluvia: (h) => h.lluvia_pct,
  pm10: (h) => h.pm10,
};

/** Escenario sintético de otoño en Santiago para el jue 25-mar-2027: PM10 alto en la mañana, UV al mediodía, viento en la tarde. */
export const DEMO_FORECAST: HourForecast[] = [
  { hora: 8, temp_c: 12, uv: 0, viento_kmh: 4, lluvia_pct: 0, pm10: 152 },
  { hora: 9, temp_c: 14, uv: 1, viento_kmh: 5, lluvia_pct: 0, pm10: 146 },
  { hora: 10, temp_c: 17, uv: 3, viento_kmh: 6, lluvia_pct: 0, pm10: 121 },
  { hora: 11, temp_c: 20, uv: 5, viento_kmh: 8, lluvia_pct: 0, pm10: 98 },
  { hora: 12, temp_c: 23, uv: 7, viento_kmh: 11, lluvia_pct: 0, pm10: 80 },
  { hora: 13, temp_c: 25, uv: 8, viento_kmh: 14, lluvia_pct: 0, pm10: 72 },
  { hora: 14, temp_c: 27, uv: 8, viento_kmh: 19, lluvia_pct: 0, pm10: 68 },
  { hora: 15, temp_c: 28, uv: 6, viento_kmh: 31, lluvia_pct: 0, pm10: 75 },
  { hora: 16, temp_c: 27, uv: 4, viento_kmh: 34, lluvia_pct: 0, pm10: 82 },
];

/** Franjas contiguas en que cada variable alcanza su umbral (≥), con el máximo de la franja. */
export function climateRisks(hours: HourForecast[], limits = CLIMATE_LIMITS) {
  const out: { riesgo: Risk; franja: string; desde: number; hasta: number; max: number; umbral: number }[] = [];
  for (const riesgo of Object.keys(limits) as Risk[]) {
    let cur: (typeof out)[number] | null = null;
    for (const h of [...hours].sort((a, b) => a.hora - b.hora)) {
      const v = VALUE[riesgo](h);
      if (v >= limits[riesgo]) {
        if (cur && cur.hasta === h.hora) {
          cur.hasta = h.hora + 1;
          cur.max = Math.max(cur.max, v);
        } else {
          cur = { riesgo, franja: '', desde: h.hora, hasta: h.hora + 1, max: v, umbral: limits[riesgo] };
          out.push(cur);
        }
      } else cur = null;
    }
  }
  return out.map((r) => ({ ...r, franja: `${r.desde}:00–${r.hasta}:00` }));
}

/** pronostico_clima: escenario del día, riesgos por franja y faenas en curso con su capataz. */
export async function climateReview(db: D1Database) {
  const site = await loadSite(db);
  return {
    hoy: fmtDate(site.today),
    fuente: 'escenario sintético de demo (en producción: pronóstico por hora de una API meteorológica)',
    horario_faenas: horarioText(site.cfg),
    umbrales: CLIMATE_LIMITS,
    riesgos: climateRisks(DEMO_FORECAST).map(({ riesgo, franja, max, umbral }) => ({ riesgo, franja, max, umbral })),
    pronostico: DEMO_FORECAST.map((h) => ({ ...h, hora: `${h.hora}:00` })),
    faenas_hoy: site.acts
      .filter((a) => a.dur > 0 && a.inicio <= site.today && a.fin >= site.today && a.responsable_role)
      .map((a) => ({ activity_id: a.id, faena: a.nombre, nivel_ruido: a.nivel, ruta_critica: !!a.critica, holgura_dias_habiles: a.holgura, capataz: { rol: a.responsable_role, ...site.people.get(a.responsable_role) } })),
  };
}

/** Para la tarjeta del panel. */
export const climateSummary = () => ({
  fuente: 'Escenario sintético',
  max: { temp_c: Math.max(...DEMO_FORECAST.map((h) => h.temp_c)), uv: Math.max(...DEMO_FORECAST.map((h) => h.uv)), viento_kmh: Math.max(...DEMO_FORECAST.map((h) => h.viento_kmh)), pm10: Math.max(...DEMO_FORECAST.map((h) => h.pm10)) },
  riesgos: climateRisks(DEMO_FORECAST).map(({ riesgo, franja, max }) => ({ riesgo, franja, max })),
});
