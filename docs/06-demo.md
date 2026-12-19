# Demo

Propósito: guion de ~3-4 min, roles, checklist y plan B. Corre en producción (URL en el README).

## Fecha simulada de la demo: jueves 25-mar-2027
Calculada desde la Gantt de la obra A con días hábiles y feriados (config en `data/demo_config.json`):
- **En curso**: ID 5, excavación y hormigonado de pilas de socalzado (18-mar → 6-may). Es la faena que se mide en vivo.
- **Por empezar**: ID 6, excavación masiva por etapas, parte el vie 9-abr-2027. Diez días hábiles antes es el 25-mar, porque el vie 26-mar (Viernes Santo) es feriado. **El aviso vence ese mismo día.**

## Roles
- **Presentador**: habla y maneja el panel en el proyector.
- **Jefe de obra**: celular con la bandeja de prueba (aprueba). Puede ser un jurado.
- **Sensor**: un celular con `/sensor/<token>` en el escenario, o el ESP32 si está listo (P1).
- **Vecino**: celular con `/vecino/<token>` abierto.

## Guion
| Tiempo | Acción | Qué ve el jurado |
|---|---|---|
| 0:00–0:30 | "Esta es la Gantt real de la obra tipo de la CChC, en Ñuñoa. El 70% de las denuncias contra obras ante la SMA son por ruido." | Panel: faenas ruidosas ya marcadas por el agente |
| 0:30–1:15 | "La excavación masiva parte en 10 días hábiles; hoy vence el aviso que exige la ordenanza." El jefe de obra aprueba en el celular | Aviso redactado por el agente, en rojo porque vence hoy; al aprobar, sale a los vecinos con su enlace |
| 1:15–2:15 | Hacemos ruido junto al sensor | El medidor sube y cruza la línea del umbral; a los 3 min de Leq sobre el umbral, el agente identifica "pilas de socalzado, capataz Luis" y le manda la medida concreta; si persiste, escala |
| 2:15–3:15 | El vecino reporta "16:50, ruido fuerte" | Expediente armado (dB, faena, aviso previo, medidas) y respuesta propuesta; el jefe aprueba |
| 3:15–3:45 | Cierre | Reprogramación propuesta e informe mensual (P1). "No agregamos procesos: usan su Gantt y un celular; el agente hace la pega que hoy nadie hace hasta que llega el fiscalizador." |

Los 3 minutos sostenidos sobre el umbral son mucho para una demo. El operador puede inyectar una serie sintética por `POST /api/noise` o bajar la ventana con una variable de demo. TODO: decidir cuál al implementar.

## Checklist
- [ ] **Reiniciar** (`POST /api/reset`) deja el reloj en el 25-mar-2027
- [ ] Sensor calibrado (offset) contra un sonómetro o app de referencia en la sala
- [ ] Celular del sensor con la pantalla siempre encendida (Wake Lock) y cargado
- [ ] Celular del jefe de obra con la bandeja de prueba
- [ ] Ensayo cronometrado y video de respaldo

## Plan B
- **El celular no da permiso de micrófono**: serie sintética por `POST /api/noise` desde el notebook.
- **No llega el correo**: enlaces de aprobación desde el endpoint de admin (con `ADMIN_TOKEN`).
- **El agente tarda o falla**: mostrar la alerta en el panel (es código) y pasar al video.
- **Sin internet**: hotspot; si no, video.
