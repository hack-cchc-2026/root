# Resumen

Propósito: explicar en una página qué problema resolvemos, cómo y para quién.

## Problema
En obra nadie sabe dónde viene el material ni si va a llegar a tiempo. La orden de compra ya es digital, pero el despacho se sigue por correo y WhatsApp: cada pedido es un caso y no un dato, y el atraso se descubre cuando la cuadrilla y la grúa ya están esperando.

Respaldo (estudio Gemines/CChC 2026, 43 mandantes socias de la CChC, mayoría grandes constructoras de vivienda):
- **79%** pone el cumplimiento de plazos entre sus dos principales problemas con proveedores (relevancia 4,9 de 5 al elegir proveedor).
- **67%** tiene dificultades para coordinar despachos con el avance real de obra; **65%** para cumplir ventanas horarias.
- Solo **5%** tiene trazabilidad del pedido en tiempo real; **84%** ha tenido problemas en obra por no saber dónde estaba su pedido.
- Seguimiento por correo (93%) y WhatsApp (88%); solo 14% usa sistemas de seguimiento.
- **15%** de la jornada semanal se va en problemas con proveedores (17,5% en las empresas con más obras).
- 8–11% de las OC tiene problemas y en la mayoría eso detiene la obra.
- Solo 28% tiene política formal para resolver problemas; el informe pide que lo aprendido vuelva a la evaluación del proveedor.
- Recomendación del informe: "aviso de despacho, hora estimada de llegada y alerta temprana de atraso"; "avisar antes del atraso, no después".

Regulación que viene: la Res. Ex. SII N° 144 (23-10-2026) exige en la guía de despacho nombre y cédula del chofer, RUT del transportista y patente; rige desde el 1 de mayo de 2027. Se presenta como "ya viene por ley", no como vigente.

## Solución
ObraPulse trata cada material crítico de la semana como una restricción del programa (Last Planner). Sigue el camión con la API de flota GPS del proveedor, calcula la hora estimada de llegada, la cruza con la ventana, la grúa y la cuadrilla y, si hay riesgo, propone un plan (mover ventana, reasignar cuadrilla). El jefe de obra aprueba con un clic por correo y solo entonces se avisa al proveedor y al capataz. Al llegar, el bodeguero escanea el QR del chofer con su celular: se libera la restricción y se registra la puntualidad del proveedor contra la ventana que comprometió.

## Usuarios
- **Jefe de obra / oficina técnica**: dueño; aprueba o rechaza los planes.
- **Bodeguero**: confirma la llegada escaneando el QR que muestra el chofer.
- **Capataz**: recibe el cambio de tarea aprobado.
- **Proveedor**: recibe la nueva ventana; mejora su puntaje si cumple.

## Propuesta de valor
Pasar de descubrir el atraso con la cuadrilla esperando a resolverlo antes de que llegue el camión.

**HH protegidas (escenario de la demo, datos sintéticos):** el fierro llega 37 min tarde; con la descarga de 1 h, la losa del piso 8 parte ~47 min tarde y su cuadrilla de 8 personas queda esperando: **~6 HH en riesgo en un solo despacho**. El plan las protege reasignando a la cuadrilla al prearmado. Pendiente: validar con el mentor cuántos despachos críticos atrasados tiene una obra tipo por semana para extrapolar (no usar cifras sin respaldo).
