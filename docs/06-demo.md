# Demo

Propósito: guion de máximo 5 min, roles, preparación, checklist y plan B. Corre en producción: https://root-ruido.mmoraga-m3.workers.dev. Flujo completo con diagramas en [10-flujo.md](10-flujo.md).

## Fecha simulada: jueves 25-mar-2027
Calculada desde la Gantt de la obra A con días hábiles y feriados (`data/demo_config.json`):
- **En curso**: excavación y hormigonado de pilas de socalzado (18-mar → 6-may), capataz Luis Morales. Es la faena a la que se atribuye el ruido medido.
- **Por empezar**: excavación masiva por etapas, parte el vie 9-abr. Diez días hábiles antes es el 25-mar, porque el vie 26-mar es Viernes Santo. **El aviso vence ese mismo día.**

El día de la semana sale del reloj simulado (jueves) y la hora es la real. Entre 08:00 y 17:00 la obra está **en horario**: límite 60 dB(A). Fuera de ese rango, el límite es 55, y de 21 a 07 h baja a 45 (DS 38 nocturno).

## Roles
- **Presentador**: habla y maneja el panel en el proyector (logueado como admin).
- **Jefe de obra**: aprueba en la app (pestaña Aprobaciones), en el notebook o en su celular con login. Puede ser un jurado.
- **Capataz**: celular con WhatsApp en el número de prueba de Meta; antes de la demo le escribe al número para abrir la ventana de 24 h.
- **Sensor**: el ESP32 con micrófono en el escenario, enviando a `/api/noise` cada 10 s.
- **Vecino**: celular que escanea el QR del cierro (`/qr-comunidad.svg`, impreso o en pantalla) y abre `/comunidad`.

## Simulación automática (botón **Simular demo**)
Corre el guion completo sin el presentador, en un panel abajo a la derecha que sigue visible al navegar: reinicia la obra al 25-mar, el agente redacta el aviso, **espera la aprobación** (en Aprobaciones o con "Aprobar ahora"), simula ruido a 82 dB sobre el límite (marcado como simulado en la bitácora), manda un reclamo de polvo por el QR, corre tendencias y clima, y termina con el reporte del día. Tarda unos 4–6 min. Sirve para ensayar o como plan B si falla el ESP32 o la red del celular. Las acciones sueltas siguen en el menú ⋮ al lado.

## Preparación (10 min antes)
1. Entrar al panel con el usuario admin.
2. **Menú ⋮ → Reiniciar demo**: deja la obra en el 25-mar, con el aviso de la excavación en rojo ("HOY").
3. **Bitácora y config → Modo demo (1 min)**: la alerta se abre al primer minuto sobre el límite, no a los 3. Para mostrar el escalamiento en vivo, bajar también "Minutos para escalar" a 2.
4. Calibrar: comparar el panel con un sonómetro o app de referencia y ajustar "Calibración (dB)".
5. Tener el QR a mano para el vecino y abrir la bandeja de prueba en el celular del jefe de obra.
6. Confirmar que el ESP32 aparece en "Ruido ahora" con hora actual (no "Sin datos").

## Guion (máximo 5 min)
Los agentes tardan 20–60 s por evento, así que cada acción se lanza **antes** de hablar de ella. Mientras un agente trabaja, el presentador ya va en el bloque siguiente.

```mermaid
gantt
  title Demo de 5 minutos: qué se hace (barras normales) y qué trabaja el agente en segundo plano (barras rojas)
  dateFormat mm:ss
  axisFormat %M:%S
  section Contexto
    Problema y panel (aviso de la excavación en rojo)      :a1, 00:00, 30s
  section Aviso a vecinos
    Clic Revisión semanal                                   :a2, 00:30, 10s
    Agente redacta el aviso (queda en Aprobaciones)         :crit, g1, 00:30, 50s
    Jefe aprueba en la app → vecinos y municipio            :a3, 01:20, 30s
  section Sensor en vivo
    Ruido junto al ESP32 (modo demo, 1 min)                 :a4, 00:40, 70s
    Agente avisa a Luis (capataz)                           :crit, g2, 01:50, 30s
    Alerta roja y WhatsApp al capataz                       :a5, 01:50, 30s
  section Comunidad y equipo de agentes
    Vecino escanea el QR y reporta polvo                    :a6, 02:20, 50s
    Clic Analizar tendencias y Revisar clima                :a7, 02:20, 10s
    Agentes de comunidad, ruido y clima trabajando          :crit, g3, 02:20, 60s
    Tarjeta Insights (tendencia 8–10 h + clima)             :a8, 03:10, 40s
    Tareas del día y aprobar la respuesta con expediente    :a9, 03:50, 30s
  section Cierre
    Cómo funciona (pestaña Agentes)                         :a10, 04:20, 25s
    Cierre y pitch                                          :a11, 04:45, 15s
```

| Tiempo | Acción | Qué ve el jurado |
|---|---|---|
| 0:00–0:30 | "Esta es la Gantt real de la obra tipo de la CChC, en Ñuñoa. El 70% de las denuncias contra obras ante la SMA son por ruido." | Resumen: tarjetas, faena ruidosa de hoy y la tabla de avisos con la excavación en rojo |
| 0:30–0:40 | "La excavación masiva parte en 10 días hábiles; hoy vence el aviso." **Menú ⋮ → Revisión semanal** | La pestaña Agentes muestra al agente revisando |
| 0:40–1:20 | Mientras el agente redacta, un compañero empieza a hacer ruido junto al ESP32 | El medidor sube y cruza la línea del límite |
| 1:20–1:50 | En la pestaña **Aprobaciones** (contador en el menú), el jefe de obra lee el aviso y **aprueba** | El aviso pasa a "Enviado"; la bitácora muestra el envío a 3 receptores y al municipio |
| 1:50–2:20 | El ruido sigue | Se abre la alerta "pilas de socalzado, Luis Morales" y llega el WhatsApp al capataz con una medida concreta (sin credenciales de Meta queda en modo prueba, visible en la bitácora) |
| 2:20–3:10 | Un vecino escanea el QR del cierro y reporta **polvo**. El presentador lanza **Analizar tendencias** y **Revisar clima** | El vecino recibe un folio; en la bitácora, el agente pide humectar y lavar ruedas al capataz e informa a la jefa de terreno |
| 3:10–3:50 | "Y el equipo aprende y se anticipa." | Tarjeta Insights: "3 días seguidos 8–10 h sobre el límite en pilas" (ruta crítica sin holgura → lo ruidoso después de las 10) y los riesgos de clima del día (PM10, UV, viento) con el plan ajustado |
| 3:50–4:20 | **Tareas del día**: las instrucciones de hoy a Luis; marcar una como cumplida. Luego **Aprobaciones** → aprobar la respuesta al vecino | El checklist del jefe y el expediente (dB, faena, aviso previo, medidas); la respuesta sale al vecino. Si sobra tiempo: **Reporte del día** → pestaña Reportes y correo a la jefa de terreno |
| 4:20–4:45 | "Son tres agentes, un solo loop. Lo que sale de la obra lo aprueba el jefe, y eso está bloqueado en código." Abrir la pestaña **Agentes** | Los 3 agentes con sus eventos y herramientas, y las ejecuciones de esta demo paso a paso. Respaldo: diagrama "Vista general" de [10-flujo.md](10-flujo.md) |
| 4:45–5:00 | Cierre | "Hoy la obra se entera del problema cuando llega el fiscalizador. Con nuestro agente, el vecino ya fue avisado, el capataz corrigió en el minuto y la defensa está lista." |

- La historia de los 3 días anteriores (08:30–10:00 sobre el límite) es sintética: la siembra el reinicio y el agente la lee como lun 22 a mié 24-mar.
- El pronóstico de clima también es un escenario sintético. Decirlo si preguntan.
- Si el tiempo se acaba, se corta "Revisar clima" y la segunda aprobación: el reclamo igual queda con folio y expediente en el panel.

Tiempos medidos en producción (19-dic): el agente responde en 20–60 s por evento.

## Checklist
- [ ] Reiniciar demo: reloj en jue 25-mar y aviso de la excavación "HOY"
- [ ] Modo demo activo (alerta en 1 min; escalamiento en 2 si se va a mostrar)
- [ ] ESP32 encendido, con red y enviando (hora actual en "Ruido ahora")
- [ ] Sensor calibrado contra una referencia en la sala
- [ ] Celular del capataz le escribió al número de WhatsApp de prueba (ventana de 24 h)
- [ ] Modo automático **apagado** (Bitácora y config)
- [ ] QR (`/qr-comunidad.svg`) impreso o en pantalla, probado con el celular del vecino
- [ ] Ensayo cronometrado y video de respaldo
- [ ] Después de la demo: **Restaurar tiempos** (3 min y 15 min)

## Plan B
- **El ESP32 no envía** (sin red o sin batería): serie sintética desde el notebook con el mismo contrato. Con `NOISE_TOKEN` en la variable de entorno:
  ```bash
  for i in $(seq 1 12); do curl -s -X POST -H "Authorization: Bearer $NOISE_TOKEN" -H 'content-type: application/json' \
    -d '{"sensor_id":"cierro-norte","leq_10s":72}' https://root-ruido.mmoraga-m3.workers.dev/api/noise; sleep 10; done
  ```
- **No llega el WhatsApp**: el mensaje igual queda en Tareas del día y en la bitácora (`whatsapp_dry_run` si faltan credenciales).
- **El agente tarda o falla**: la alerta y el expediente igual aparecen en el panel (son código); seguir con el guion y mostrar el texto en la bitácora o en el video.
- **Sin internet en la sala** (el piso -1 no tiene señal LTE): hotspot del celular; si no, video.

La medición es **indicativa y preventiva**, no oficial: decirlo si preguntan por la norma (la fiscalización es de la SMA/ETFA bajo DS 38).

## Prueba en vivo con el sensor
Menú ⋮ → **Prueba en vivo con el sensor**. El panel muestra el dB(A) del último minuto y sugiere un límite unos 8 dB sobre el ruido de la sala. Al empezar: límite de la prueba en los tres tramos, alerta con 1 min sobre el límite, escala a los 2 min, y las alertas abiertas por el ruido de la sala se marcan como falsa alarma. Alguien hace ruido junto al sensor → alerta → Telegram al capataz → (2 min) correo al jefe de obra. **Terminar y restaurar límites** devuelve la configuración anterior (queda guardada en el navegador si se recarga la página). Requiere el sensor y el analizador del PC encendidos.
