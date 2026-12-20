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
| Jefa de terreno | Andrea Soto |
| Capataz de tierras | Luis Morales |
| Capataz de obra gruesa | Juan Carrasco |
| Jefa de terminaciones | Marcela Rojas |

Los destinatarios se cargan en **Bitácora y config → Contactos** (tabla `contacts` en D1, no se borra al reiniciar la demo); si un rol está vacío se usa `DEMO_EMAIL_JEFE_OBRA`, `DEMO_EMAIL_JEFE_TERRENO`, `DEMO_EMAIL_VECINOS`, `DEMO_EMAIL_MUNICIPIO` o `DEMO_WHATSAPP_CAPATAZ`. Nunca en el código ni en el seed.

## Receptores y sensor
- Comunidad Edificio Los Aromos 1180 (vecinos colindantes), Colegio Los Aromos, Junta de Vecinos N° 12 y la Dirección de Medio Ambiente de la municipalidad. Todos ficticios; el token de cada enlace se genera al cargar el seed.
- Receptor «Vecino vía QR público», sin token: recibe los reclamos de `/comunidad`, así nadie ve los reportes de otros.
- Sensor `cierro-norte`, en el cierro hacia los vecinos.

## Clima (escenario sintético)
La demo corre en 2027, así que no hay pronóstico real. `api/src/lib/climate.ts` trae un día de otoño inventado para el jue 25-mar: PM10 152–146 µg/m³ de 8 a 10 h, UV 8 de 13 a 15 h y viento 31–34 km/h de 15 a 17 h; máx 28 °C, sin lluvia. Los umbrales (30 °C, UV 8, viento 30 km/h, lluvia 60%, PM10 130 µg/m³) son indicativos y están por verificar ([fuentes.md](fuentes.md)).

## Historia de ruido
El reinicio siembra los 3 días reales anteriores: 08:00–18:00, base 52–58 dB y 08:30–10:00 entre 66 y 70 dB, con una alerta cerrada y escalada por día.

## Clasificación de ruido
Reglas por patrón en `noise_classify.ts` (alto 88 dB: excavación, pilas, socalzado, demolición; alto 82 dB: hormigonado, obra gruesa; medio: instalaciones, fachada; bajo: pinturas, pisos, aseo). El jefe de obra las corrige y el agente puede proponer reclasificar.

## Fecha de la demo
Jue 25-mar-2027: las pilas de socalzado están en curso y la excavación masiva parte el 9-abr, justo a 10 días hábiles (el 26-mar es Viernes Santo).
