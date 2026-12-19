# Agente

Propósito: qué hace el agente, con qué herramientas, con qué cálculos y hasta dónde llega solo.

## Disparadores
- **Recepción**: foto de guía subida o probetas escaneadas.
- **Lectura de temperatura**: cada lote recibido (o del replay) → evaluación vs banda.
- **Descimbre**: al acercarse la fecha de descimbre de un elemento.
- **Informe de laboratorio**: llega el PDF (correo o subida).

## Herramientas
| Herramienta | Qué hace | Tipo |
|---|---|---|
| `leer_guia(foto)` | Visión: n° guía, hora de carga, m³, grado, agua agregada, hormigonera → `deliveries` | Claude visión |
| `asignar_probetas(uids, elemento \| audio)` | Asocia probetas a entrega y elemento | Código (+ transcripción si es audio) |
| `calcular_madurez(element_id)` | Madurez Nurse-Saul y resistencia estimada | Código |
| `evaluar_vs_banda(element_id)` | Compara resistencia estimada contra la banda de la mezcla a la misma edad | Código |
| `marcar_en_observacion(element_id, motivo)` | Cambia estado del elemento y registra evento | Código |
| `proponer_accion(tipo, element_id, motivo)` | `bloquear_descimbre` \| `ensayo_temprano` \| `liberar_descimbre` → `proposals` pendiente | Código |
| `enviar_correo_aprobacion(proposal_id)` | Correo al jefe de obra con enlace Aprobar/Rechazar | Gmail API |
| `leer_informe_lab(pdf)` | Extrae probeta (UID o código), edad, MPa | Claude PDF |
| `evaluar_cumplimiento(resultados)` | Regla simplificada (ver abajo) | Código |
| `abrir_reclamo(delivery_id, evidencia)` | Redacta reclamo con la cadena completa → propuesta `reclamo` | Claude redacta |
| `actualizar_nota_proveedor(supplier_id, delta)` | Ajusta nota de la hormigonera (solo tras aprobación) | Código |

Los números (madurez, banda, cumplimiento, nota) los calcula el código; Claude orquesta, extrae y redacta.

## Cálculos
**Madurez Nurse-Saul**: `M = Σ max(T − T₀, 0) · Δt` en °C·h, con T₀ = 0 °C (ajustable por mezcla).

**Resistencia estimada**: curva de calibración de ejemplo por mezcla, `f(M) = a + b · log10(M)` (MPa). **Ilustrativa**: en una obra real la entrega la hormigonera según ASTM C1074.

**Banda esperada**: `[f(M) · (1 − tol), f(M) · (1 + tol)]` con `tol` por mezcla. Si la estimación queda bajo el límite inferior en N lecturas seguidas (evitar ruido) → "en observación".

**Cumplimiento (regla simplificada)**: resultado a 7 días ≥ `k7 · f'c` de la mezcla, con `k7` configurable en `mixes`. **No es el criterio de NCh1998**; es una simplificación declarada para la demo. La aceptación real la define el profesional responsable con la norma vigente.

## Reglas de autonomía
- **Puede**: registrar, asociar, calcular, marcar "en observación", alertar, redactar y enviar propuestas al jefe de obra.
- **No puede**: autorizar ni bloquear descimbres, certificar resistencia, enviar reclamos ni cambiar la nota del proveedor sin aprobación.
- Una propuesta abierta por elemento y tipo (no repetir correos).

## Aprendizaje
- Rechazo de una alerta de banda → aumenta `tol` de la mezcla (regla exacta: TODO).
- Resultado de laboratorio que cumple tras una alerta → aumenta `tol`; que no cumple sin alerta → la disminuye.
- Todo ajuste queda en `events`.

## Estados de un elemento
`normal` → `en_observacion` → `bloqueado` (si se aprueba bloquear) o `liberado` (si se aprueba liberar).

## Las 5 preguntas del jurado
1. **Dueño**: jefe de obra / oficina técnica; laboratorio y calculista en lo estructural.
2. **Cuándo actúa**: en cada recepción, con cada lectura de temperatura, antes de un descimbre y al llegar un informe de laboratorio.
3. **Hasta dónde llega solo**: registra, asocia, calcula, alerta y redacta. No autoriza ni bloquea descimbres, no certifica y no reclama sin aprobación.
4. **Cómo se corrige**: aprobar/rechazar cada propuesta; rechazos y resultados que contradicen una alerta ajustan la banda por mezcla.
5. **Qué necesita en empresa real**: curva de madurez calibrada por mezcla, sensores en losa, informes de laboratorio por correo o API, OC/proveedores (iConstruye/ERP) y un profesional que firme.
