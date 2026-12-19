# Datos sintéticos

Propósito: datos ficticios de la demo. Ninguna persona, obra o empresa es real. Archivos en `data/`.

## Obra
| Campo | Valor |
|---|---|
| Obra | Edificio Demo (ficticio), 12 pisos |
| Ritmo | ~1 losa por semana |

## Elementos
| id | Tipo | Piso | Eje | Mezcla |
|---|---|---|---|---|
| `losa-p6-cd` | Losa | 6 | C-D | G25 |
| `pilar-p6-c3` | Pilar | 6 | C-3 | G25 |
| `pilar-p6-d3` | Pilar | 6 | D-3 | G25 |

## Mezcla G25 (ilustrativa)
- `fc_mpa` 25, `t0_c` 0, curva `f(M) = a + b·log10(M)` con `a`, `b` TODO (elegir para que a ~72 h a 20 °C dé un valor plausible).
- `tol` 0,15 · `k7` 0,65 (regla simplificada, no NCh1998).
- **Marcar en el panel y en el archivo: "curva ilustrativa; en obra real la entrega la hormigonera".**

## Hormigoneras (ficticias)
| id | Nombre | Nota inicial | Historial |
|---|---|---|---|
| `hormi-alfa` | Hormigonera Alfa (ficticia) | 5,5 | TODO: 10 despachos, 0 reclamos |
| `hormi-beta` | Hormigonera Beta (ficticia) | 5,0 | TODO: 10 despachos, 1 reclamo |

## Guías de despacho (imagen)
| Archivo | Caso | Datos clave |
|---|---|---|
| `data/guides/guia-normal.jpg` | Normal | G25, 7 m³, sin agua agregada |
| `data/guides/guia-agua.jpg` | Agua agregada | G25, 7 m³, 40 L agregados en obra |

## Series de temperatura (3 días, 1 lectura/min)
| Archivo | Caso |
|---|---|
| `data/temperature/normal.csv` | Sube por hidratación, pico ~día 1, madurez dentro de la banda |
| `data/temperature/bajo_banda.csv` | Pico menor; la resistencia estimada queda bajo la banda desde ~día 2 |
Formato: `ts,temp_c`.

## Informes de laboratorio (PDF, 7 días)
| Archivo | Caso |
|---|---|
| `data/lab/lab-cumple.pdf` | 3 probetas, resultados ≥ `k7·f'c` |
| `data/lab/lab-no-cumple.pdf` | 3 probetas, resultados bajo `k7·f'c` |
Laboratorio ficticio. Cada probeta identificada por el UID de su tag.

## Tags RFID (10)
| UID | Uso |
|---|---|
| TODO | 9 probetas (3 por elemento) + 1 de reserva |
