# Datos

Propósito: de dónde salen los datos de la demo. Todo es ficticio.

## Gantt
- Fuente: Carta Gantt de la **obra A, Edificio Mirador Los Aromos (Ñuñoa)**, del paquete de documentación tipo de la CChC para la Hack 2026. El paquete no se sube al repo (`data/obra-tipo/`, ignorado).
- `scripts/import_gantt.py` lee el Excel y genera `data/gantt_a.json`, `data/seed_ruido.sql` y `data/demo_config.json`: 113 actividades, 133 dependencias y 38 feriados.
- `api/src/lib/schedule.ts` recalcula fechas y holguras con días hábiles y reproduce el Excel.
- Responsable por capítulo: 1 y 2 (movimiento de tierras, fundaciones) → capataz de tierras; 3 (obra gruesa) → capataz de obra gruesa; 4 (terminaciones) → jefe de terminaciones; el resto → jefe de obra.

## Equipo (inventado)
| Rol | Nombre |
|---|---|
| Jefe de obra | Patricio Lagos |
| Capataz de tierras | Luis Morales |
| Capataz de obra gruesa | Juan Carrasco |
| Jefa de terminaciones | Marcela Rojas |

Los correos vienen de `DEMO_EMAIL_JEFE_OBRA`, `DEMO_EMAIL_CAPATAZ`, `DEMO_EMAIL_VECINOS` y `DEMO_EMAIL_MUNICIPIO`, nunca del código ni del seed.

## Receptores y sensor
- Comunidad Edificio Los Aromos 1180 (vecinos colindantes), Colegio Los Aromos, Junta de Vecinos N° 12 y la Dirección de Medio Ambiente de la municipalidad. Todos ficticios; el token de cada enlace se genera al cargar el seed.
- Sensor `cierro-norte`, en el cierro hacia los vecinos.

## Clasificación de ruido
Reglas por patrón en `noise_classify.ts` (alto 88 dB: excavación, pilas, socalzado, demolición; alto 82 dB: hormigonado, obra gruesa; medio: instalaciones, fachada; bajo: pinturas, pisos, aseo). El jefe de obra las corrige y el agente puede proponer reclasificar.

## Fecha de la demo
Jue 25-mar-2027: las pilas de socalzado están en curso y la excavación masiva parte el 9-abr, justo a 10 días hábiles (el 26-mar es Viernes Santo).
