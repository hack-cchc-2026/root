// Clasificación determinista de faenas por ruido: palabras clave del nombre de la actividad -> nivel y dB esperado.
// Los perfiles por defecto se cargan en noise_profiles al reiniciar; el jefe de obra los edita. El agente solo
// propone reclasificar casos dudosos (sin regla), y el jefe confirma.

export type NoiseLevel = 'alto' | 'medio' | 'bajo';
export type NoiseProfile = { patron: string; nivel: NoiseLevel; db_esperado: number; medidas: string };
export type Classification = { nivel: NoiseLevel; db_esperado: number; medidas: string; patron: string | null };

/** Orden = prioridad: gana el primer patrón que calza (regex, sin distinguir mayúsculas ni tildes). */
export const DEFAULT_PROFILES: NoiseProfile[] = [
  { patron: 'excavaci|pilas|socalzado|picado|demolici|relleno compactado', nivel: 'alto', db_esperado: 88, medidas: 'Biombo acústico hacia el vecino, maquinaria lejos del deslinde, pausas de 10 min cada hora, nada antes de las 08:00' },
  { patron: 'hormig|obra gruesa|muros|losa|fundaci|emplantillado|moldaje|grúa', nivel: 'alto', db_esperado: 82, medidas: 'Bomba y camiones lejos del deslinde, vibrado en tramos cortos, moldaje sin golpes contra el piso, motores apagados en espera' },
  { patron: 'pintur|cielos|revestimiento|pisos|aseo|quincaller|ventanas|recepción|certificad|hito|trazado', nivel: 'bajo', db_esperado: 60, medidas: 'Sin medidas especiales' },
  { patron: 'tabiquer|instalaci|empalme|fachada|ascensor|bombas|tableros|exteriores|pavimento|terminaciones|espacios comunes', nivel: 'medio', db_esperado: 72, medidas: 'Cortes de perfiles y esmeril en recinto cerrado, herramientas a batería, ventanas cerradas al cortar' },
];

const FALLBACK: Classification = { nivel: 'medio', db_esperado: 70, medidas: 'Revisar: faena sin regla de ruido', patron: null };

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function classify(nombre: string, profiles: NoiseProfile[] = DEFAULT_PROFILES): Classification {
  const n = fold(nombre);
  for (const p of profiles) if (new RegExp(fold(p.patron)).test(n)) return { nivel: p.nivel, db_esperado: p.db_esperado, medidas: p.medidas, patron: p.patron };
  return FALLBACK;
}

/** Ruidosa = lo que hay que avisar y vigilar. */
export const isNoisy = (nivel: NoiseLevel) => nivel === 'alto';
