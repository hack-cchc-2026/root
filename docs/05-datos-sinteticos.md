# Datos sintéticos

Propósito: datos ficticios de la demo. Ninguna persona, empresa, obra o proveedor es real. Archivos en `data/` (seed SQL o JSON) y rutas en `data/routes/`.

## Obra
| Campo | Valor |
|---|---|
| Nombre | Edificio Los Aromos (ficticio) |
| Dirección | TODO: dirección ficticia cerca del lugar del evento (coordenadas reales del punto de llegada de la ruta grabada) |
| Geocerca | 150 m |

## Ventanas del día
| Hora | Recurso | Material | Partida | Cuadrilla |
|---|---|---|---|---|
| 09:00–10:00 | Grúa | Fierro | Losa piso 8 | Enfierradores A |
| 10:30–11:30 | Grúa | Hormigón | Muros piso 7 | Hormigonado B |
| 12:00–13:00 | Grúa / portón | Cerámica | Terminaciones piso 3 | Terminaciones C |
| 14:00–15:00 | Grúa | Moldaje | Losa piso 7 | Carpinteros D |
+ 1–2 ventanas libres de grúa (p. ej. 12:00 y 15:30) para que `buscar_ventana_libre` encuentre opciones.
+ Una tarea sin material pendiente, **Prearmado de fierro piso 9 (en patio)**, sin cuadrilla asignada: es la alternativa a la que el agente puede reasignar a Enfierradores A mientras llega el fierro atrasado.

## Proveedores (ficticios)
| Proveedor | Material | Correo de prueba | Historial (a tiempo / atrasos) |
|---|---|---|---|
| Aceros del Sur (ficticio) | Fierro | TODO | 6 / 4 |
| Hormigones Cordillera (ficticio) | Hormigón | TODO | 9 / 1 |
| Cerámicas Andinas (ficticio) | Cerámica | TODO | 7 / 3 |
| Moldajes Pacífico (ficticio) | Moldaje | TODO | 8 / 2 |

## OC
| OC | Proveedor | Material | Cantidad | Ventana | Partida |
|---|---|---|---|---|---|
| OC-1001 | Aceros del Sur | Fierro A630 Ø12 | 4,5 t | 09:00 | Losa piso 8 |
| OC-1002 | Hormigones Cordillera | Hormigón G30 | 7 m³ | 10:30 | Muros piso 7 |
| OC-1003 | Cerámicas Andinas | Porcelanato 60×60 | 120 m² | 12:00 | Terminaciones piso 3 |
| OC-1004 | Moldajes Pacífico | Paneles de moldaje | 40 u | 14:00 | Losa piso 7 |

## Cuadrillas
| Cuadrilla | Capataz (ficticio) | Correo de prueba |
|---|---|---|
| Enfierradores A | TODO | TODO |
| Carpinteros D | TODO | TODO |
| Terminaciones C | TODO | TODO |

## Camiones y QR
| Camión | vehicle_id (flota simulada) | Enlace del chofer | OC |
|---|---|---|---|
| Camión fierro | PROV-ACE-07 | `/d/qr-oc1001-k7m2x9` | OC-1001 |
| Camión hormigón | PROV-HOR-12 | `/d/qr-oc1002-p4t8w3` | OC-1002 |
| Camión cerámica | PROV-CER-03 | `/d/qr-oc1003-z6n1r5` | OC-1003 |
| Camión moldaje | PROV-MOL-05 | `/d/qr-oc1004-h2v7c8` | OC-1004 |

Los tokens son públicos a propósito (datos de demo): con ellos solo se ve el despacho; confirmar la llegada requiere `GATE_TOKEN`.

## Rutas GPS
- `data/routes/late-rebar.json`: el fierro sale de Colina por la Ruta 5, cae en un taco (08:40–09:10) y llega 37 min tarde a la ventana de 09:00, chocando con el hormigón de 10:30 en la grúa. Sintética, ajustada a calles reales con `scripts/snap_route.py` (no se pudo grabar una ruta real).
- Formato: `{ vehicle_id, start_local, points: [{ t, lat, lon, speed_kmh }], path: [[lat, lon], …] }` (`t` en segundos desde el inicio; `path` es la geometría de calles para el mapa).

## Opcional
2 guías de despacho impresas (correcta y con faltante) para la foto en portón.
