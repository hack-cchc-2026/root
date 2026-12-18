# API y base de datos

Propósito: contrato entre firmware, backend, agente y panel.

## Autenticación
- Dispositivo: header `Authorization: Bearer <DEVICE_TOKEN>`.
- Enlaces de aprobación: token único por solicitud. TODO: expiración.

## Endpoints (borrador)
| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/readings` | Ingesta de lectura de balanza (+ UID RFID opcional) |
| POST | `/api/rfid` | Lectura de tarjeta (préstamo/devolución de herramienta) |
| GET | `/api/stock` | Stock actual por material |
| GET | `/api/requests/:id/approve?token=` | Aprobar solicitud de compra |
| GET | `/api/requests/:id/reject?token=` | Rechazar solicitud |
| POST | `/api/counts` | Recuento manual (recalibra) |

Ejemplo de ingesta (TODO: confirmar):
```json
{ "tray": 1, "grams": 812.4, "uid": "04A1B2C3" }
```

## Esquema D1 (borrador)
| Tabla | Campos principales |
|---|---|
| `materials` | id, nombre, bandeja, peso unitario, stock mínimo, proveedor |
| `suppliers` | id, nombre, email, lead time (días) |
| `people` | uid RFID, nombre ficticio, tipo (trabajador/herramienta) |
| `movements` | id, fecha, material, delta unidades, origen (balanza/guía/recuento), uid |
| `schedule` | fecha, material, consumo programado |
| `purchase_requests` | id, material, cantidad, estado, token, cuerpo |
| `findings` | id, fecha, tipo, detalle, estado |

TODO: SQL definitivo en `backend/`.
