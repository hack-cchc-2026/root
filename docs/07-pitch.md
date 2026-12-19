# Pitch

Propósito: estructura del pitch y respuestas preparadas.

## Frase
"Hoy una losa con hormigón defectuoso se descubre el día 28, con 3 o 4 pisos encima; con Testigo, el día 3."

## Estructura
1. Problema: la probeta a 28 días llega tarde; trazabilidad rota (plumón, PDF suelto, reclamo por teléfono).
2. Dato: Gemines/CChC 2026 (5% trazabilidad en tiempo real, 47% sin notificación formal, 28% con política formal).
3. Solución en una frase: tres evidencias cruzadas por un agente.
4. Demo en vivo.
5. Cómo funciona (arquitectura en una lámina).
6. Decisiones técnicas y por qué (madurez en código, aprobación humana, 4G con buffer, replay).
7. Qué necesita un piloto real.
TODO: tiempos por sección según formato del evento.

## Advertencias (decirlas siempre)
1. La curva de madurez se calibra por mezcla y la entrega la hormigonera (ASTM C1074); la de la demo es ilustrativa.
2. Testigo es alerta temprana de riesgo, nunca certificación estructural.
3. La regla de cumplimiento es una simplificación, no el criterio de NCh1998.

## Respuestas a las 5 preguntas
1. **Dueño**: jefe de obra / oficina técnica.
2. **Cuándo actúa**: recepción, cada lectura de temperatura, antes de un descimbre, al llegar el informe.
3. **Hasta dónde llega solo**: registra, asocia, calcula, alerta y redacta; no autoriza descimbres, no certifica, no reclama sin aprobación.
4. **Cómo se corrige**: aprobar/rechazar; rechazos y resultados que contradicen alertas ajustan la banda por mezcla.
5. **Qué necesita en empresa real**: curva calibrada por mezcla, sensores en losa, informes por correo o API, OC/proveedores (iConstruye/ERP), un profesional que firme.

## Preguntas difíciles esperadas
- ¿Qué tan precisa es la madurez sin calibración? → Sin curva calibrada solo sirve como tendencia; por eso es alerta, no certificación.
- ¿Una sonda representa toda la losa? → No; en obra real van varios sensores en puntos críticos.
- ¿Y si la hormigonera no entrega la curva? → TODO.
- ¿Costo por losa? → TODO.
- ¿Por qué RFID y no QR? → TODO (resistencia a hormigón y humedad, lectura sin línea de vista).
