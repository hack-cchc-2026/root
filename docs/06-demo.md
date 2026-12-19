# Demo

Propósito: guion de 3 min, checklist y plan B.

## Guion (3 min)
| Tiempo | Acción | Qué ve el jurado |
|---|---|---|
| 0:00–0:30 | Problema: el despacho muere en WhatsApp (84% sin saber dónde viene su pedido, Gemines/CChC 2026) | Panel con la obra, 4 ventanas, grúa y restricciones de la semana |
| 0:30–1:15 | Arranca la flota simulada ("en una empresa real esto viene de la API de flota del proveedor"): el camión del fierro viene atrasado | El agente detecta que llega 40 min tarde y choca con el hormigón en la grúa; restricción pasa a "en riesgo" |
| 1:15–2:00 | Correo al jefe de obra con el plan ("mover el fierro a las 12:00 y adelantar a los carpinteros a la losa del piso 7") | Un jurado aprueba desde el celular |
| 2:00–2:30 | Salen los avisos al proveedor y al capataz | Panel actualizado: nueva ventana, propuesta aprobada |
| 2:30–3:00 | El "camión" llega y se pasa la tarjeta en el portón conectado (LILYGO + RC522, por 4G) | Restricción liberada; baja la puntualidad del proveedor |

Cierre: "Hoy el atraso se descubre con la cuadrilla esperando; con ObraPulse, se resuelve antes de que llegue."

## Checklist
- [ ] Ruta real grabada y replay probado
- [ ] Batería cargada; señal 4G o hotspot de respaldo
- [ ] Correo del jefe de obra abierto en el celular (cuenta de prueba)
- [ ] Panel abierto en el proyector
- [ ] `POST /api/reset` probado
- [ ] Tarjeta del camión rotulada
- [ ] Video de respaldo descargado localmente

## Plan B
- **Sin 4G en el portón**: hotspot WiFi del celular, o registrar la llegada desde el panel.
- **Falla el correo**: aprobar desde la página `/approve/:token` en el notebook.
- **Falla todo**: video de la demo.
