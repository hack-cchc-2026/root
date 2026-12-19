# Agente

Propósito: qué hace el agente, con qué herramientas y hasta dónde llega solo.

## Disparadores
- **Posición de la flota**: cada posición (API de flota, enlace del chofer o replay) recalcula la ETA (en código); si cambia más que el margen del proveedor, se llama al agente.
- **Revisión antes de la ventana**: cron a una hora fija antes de cada ventana (camión sin posición o lejos = riesgo).
- **Llegada a la obra**: el bodeguero escanea el QR del chofer → el código libera la restricción y registra el cumplimiento (sin llamar al agente).
- **Decisión humana**: aprobación → avisos; rechazo → ajuste de margen.

## Herramientas
| Herramienta | Qué hace | Calcula |
|---|---|---|
| `calcular_eta(truck_id)` | ETA según distancia restante y velocidad reciente | Código |
| `detectar_conflicto(order_id)` | Choque de la ETA con ventana, grúa, partida y cuadrilla; si la cuadrilla queda esperando, tareas alternativas sin material pendiente | Código |
| `buscar_ventana_libre(order_id)` | Ventanas libres del mismo recurso después de la ETA | Código |
| `proponer_plan(order_id, new_window_id, crew_changes, summary)` | Guarda el plan (mover ventana, reasignar cuadrilla); el código valida que la ventana esté libre | Claude redacta el resumen |
| `enviar_correo_aprobacion(proposal_id)` | Correo al jefe de obra con enlace Aprobar/Rechazar (plantilla en código con datos de D1) | — |
| `notificar_proveedor(proposal_id, mensaje)` | Aviso de la nueva ventana del plan aprobado (falla si no está aprobada) | Claude redacta |
| `notificar_capataz(proposal_id, crew_id, mensaje)` | Aviso de cambio de tarea a una cuadrilla del plan aprobado (ídem) | Claude redacta |

Liberar la restricción, registrar el cumplimiento y actualizar el puntaje no son herramientas del agente: los hace `POST /api/arrivals` en código (B8), sin LLM.

## Reglas de autonomía
- Puede: seguir, calcular, alertar, redactar y enviar el correo de aprobación al jefe de obra.
- **No puede** sin propuesta aprobada: cambiar ventanas, avisar al proveedor o al capataz, reasignar cuadrillas. Se valida en código (las herramientas de aviso fallan si la propuesta no está `approved`), no solo en el prompt.
- Una propuesta pendiente por OC a la vez (no saturar el correo).
- Todo queda en `events`.

## Corrección y aprendizaje
- Cada aprobación/rechazo queda registrado con comentario opcional.
- Rechazo → sube `alert_margin_min` del proveedor (alerta menos sensible). TODO: regla exacta (p. ej. +5 min por rechazo, tope 30).
- Llegadas atrasadas → bajan el puntaje del proveedor, visible en la próxima OC.

## Caminos alternativos
- Sin choque: solo actualiza el panel.
- Rechazo: no se envía nada a terceros.
- Proveedor sin API de flota: la ETA se alimenta con el aviso del chofer o del proveedor (P3).

## Las 5 preguntas del jurado
1. **Dueño**: jefe de obra / oficina técnica (el bodeguero opera el portón).
2. **Cuándo actúa**: con cada posición de la flota, antes de cada ventana y con cada llegada.
3. **Hasta dónde llega solo**: sigue, calcula, alerta y redacta; nunca mueve ventanas ni avisa a terceros sin aprobación.
4. **Cómo se corrige**: aprobaciones y rechazos registrados; los rechazos ajustan los márgenes por proveedor.
5. **Qué necesita en una empresa real**: OC (iConstruye/ERP), programa o lookahead, API de flota GPS del proveedor (o enlace de seguimiento), portón conectado, correo corporativo y política de aprobaciones.
