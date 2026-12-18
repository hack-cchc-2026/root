# Agente

Propósito: definir qué hace el agente, con qué herramientas y hasta dónde llega solo.

## Disparadores
- **Evento**: cada retiro registrado por las balanzas.
- **Periódico**: revisión antes del cierre diario (cron del Worker).

## Herramientas
| Herramienta | Qué hace |
|---|---|
| `consultar_stock` | Stock actual por material y últimos movimientos |
| `proyectar_quiebre` | Fecha de quiebre según consumo real, programa de obra y lead time |
| `redactar_solicitud` | Borrador de solicitud de compra (material, cantidad, proveedor, fecha requerida) |
| `enviar_correo` | Envía la solicitud al administrador con enlaces Aprobar/Rechazar |
| `registrar_hallazgo` | Guarda anomalías (fuera de horario, consumo inusual, herramienta no devuelta) |

## Reglas de autonomía
- Puede: medir, proyectar, alertar, redactar y enviar correos.
- No puede: comprar ni modificar stock sin una persona.
- TODO: límite de correos por día para no saturar.

## Umbrales
- Stock mínimo y días de cobertura por material (iniciales en `data/`).
- Rechazo o corrección de una alerta → ajuste del umbral. TODO: regla exacta de ajuste.
- Recuento manual → recalibra el stock.

## Anomalías
- Retiro fuera de horario. TODO: horario de faena.
- Consumo sobre lo programado. TODO: tolerancia.
- Herramienta sin devolución al cierre del turno.

## Las 5 preguntas del jurado
1. **Dueño**: bodeguero (operación) y administrador de obra (aprueba compras).
2. **Cuándo actúa**: con cada retiro y en revisión periódica antes del cierre diario.
3. **Hasta dónde llega solo**: mide, proyecta, alerta y redacta; la compra la aprueba una persona.
4. **Cómo se corrige**: aprobar/rechazar/corregir → ajuste de umbrales; recuento manual recalibra.
5. **Qué necesita en una empresa real**: maestro de materiales y proveedores, programa de obra, conectividad en bodega, integración con compras (iConstruye/ERP).
