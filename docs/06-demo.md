# Demo

Propósito: guion de 3 min, roles, checklist y plan B. Todo corre en producción: https://obrapulse.mmoraga-m3.workers.dev

## Roles
- **Presentador:** habla y maneja el panel en el proyector.
- **Jefe de obra:** celular con la bandeja de prueba abierta (aprueba). Puede ser un jurado.
- **Chofer:** celular con `/d/qr-oc1001-k7m2x9` abierto (muestra el QR).
- **Bodeguero:** celular con el `GATE_TOKEN` ya guardado (escanea y confirma).

## Tiempos de la flota simulada
El replay corre a 30x: un minuto de obra son 2 s. Contados desde **Iniciar demo**:

| Real | Obra | Qué pasa |
|---|---|---|
| 0:00 | 08:25 | Sale el camión del fierro (OC-1001) desde Colina por la Ruta 5 |
| ~0:30 | 08:40 | Cae en un taco; la OC pasa a **En riesgo** |
| ~0:30–1:15 | — | El agente revisa, propone y envía el correo (unos 30–45 s) |
| ~2:25 | 09:37 | El camión entra a la geocerca de la obra (37 min tarde contra su ventana de 09:00) |

## Guion (3 min)
| Tiempo | Acción | Qué ve el jurado |
|---|---|---|
| 0:00–0:30 | Problema: "La OC ya es digital, pero el despacho muere en WhatsApp: el 84% de los mandantes ha tenido problemas por no saber dónde venía su pedido (Gemines/CChC 2026). El atraso se descubre con la grúa y la cuadrilla esperando." Pulsar **Iniciar demo** | Panel: agenda de grúa y portón, 4 restricciones abiertas, puntualidad de proveedores |
| 0:30–1:00 | "La posición viene de la API de flota del proveedor; acá, una flota simulada sobre calles reales." El camión cae en el taco | Mapa con el camión; la OC-1001 se pone roja en la agenda; la línea punteada de la ETA pasa las 09:47 y choca con la siguiente ventana de grúa |
| 1:00–1:30 | "Los números los calcula el código; Claude decide y redacta." Abrir la bitácora | El agente llama a sus herramientas; aparece la propuesta en ámbar: mover la descarga a 12:00 y pasar a Enfierradores A al prearmado de fierro del piso 9 |
| 1:30–2:00 | "Nada sale sin el jefe de obra." El jefe de obra abre el correo y pulsa **Aprobar** | La propuesta pasa a Aprobada; la ventana se mueve a 12:00 en la agenda |
| 2:00–2:30 | "Recién ahora avisa: al proveedor la nueva ventana y al capataz el cambio de tarea." | Bitácora con los dos avisos (mostrar los correos en el celular si hay tiempo) |
| 2:30–3:00 | El chofer muestra su QR; el bodeguero lo escanea y pulsa **Confirmar llegada** | La OC-1001 queda **Liberada**; la puntualidad de Aceros del Sur baja (60% → 55%) |

Cierre: "Hoy el atraso se descubre con la cuadrilla esperando; con ObraPulse se resuelve antes de que llegue el camión."

Si el jurado pregunta por el rechazo: "Si el jefe de obra rechaza, no se avisa a nadie y el agente sube 5 min el margen de alerta de ese proveedor: aprende de cada corrección."

## Checklist (antes de subir)
- [ ] **Reiniciar** en el panel (deja la agenda limpia; no pulsar Iniciar hasta el guion)
- [ ] Ensayo completo cronometrado en producción
- [ ] Panel abierto en el proyector, zoom para que se lea desde atrás
- [ ] Celular del jefe de obra con la bandeja de prueba abierta y sonido apagado
- [ ] Celular del chofer con `/d/qr-oc1001-k7m2x9` abierto y brillo al máximo
- [ ] Celular del bodeguero con el `GATE_TOKEN` guardado en el mismo navegador que abre la cámara
- [ ] Internet en el proyector (los mapas se cargan de OpenStreetMap) y hotspot de respaldo
- [ ] Video de respaldo descargado localmente

## Plan B
- **No llega el correo:** el operador abre el enlace de aprobación desde `GET /api/admin/proposals` (con `ADMIN_TOKEN`) en el notebook o el celular.
- **El agente tarda o falla:** seguir hablando con la agenda en rojo; si en 90 s no hay propuesta, revisar la bitácora y, si dice error, pasar al video.
- **El celular no lee el QR:** escribir `…/arrive/qr-oc1001-k7m2x9` en el navegador del bodeguero.
- **Sin internet en la sala:** hotspot del celular; si tampoco, video.
- **Falla todo:** video de la demo.
- **Repetir:** **Reiniciar** y **Iniciar demo** dejan todo como al principio.
