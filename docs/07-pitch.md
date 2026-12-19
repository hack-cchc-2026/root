# Pitch

Propósito: estructura del pitch y respuestas preparadas.

## Estructura
1. **Problema en una frase**: "Hoy la obra se entera del problema de ruido cuando llega el fiscalizador."
2. **Tres cifras con su fuente** ([fuentes.md](fuentes.md)):
   - 70% de las denuncias ante la SMA vinculadas a la construcción son por ruido (superintendenta SMA, El Mercurio, feb-2025).
   - 1.381 denuncias de ruido en el 1T-2026, +24%; Ñuñoa es la 5ª comuna (SMA, abr-2026).
   - Multa de 150 UTA a una constructora por ruido, confirmada por la Corte Suprema (sep-2026).
3. **Solución en una frase**: "Con nuestro agente, el vecino ya fue avisado, el capataz corrigió en el minuto y la defensa está lista."
4. Demo en vivo ([06-demo.md](06-demo.md)).
5. Cómo funciona: Gantt → faenas ruidosas → avisos / sensor → alerta al capataz / reclamo → expediente. El jefe de obra aprueba todo lo externo.
6. Decisiones técnicas ([decisiones.md](decisiones.md)).
7. Qué necesita un piloto.

## Respuestas a las 5 preguntas
Ver [03-agente.md](03-agente.md#las-5-preguntas-del-jurado).

## Preguntas difíciles esperadas
- **¿Su medición vale ante la SMA?** No, y no lo pretende. La medición legal la hace la SMA o una ETFA con instrumental certificado bajo el DS 38. Nuestro sensor es **indicativo y preventivo**: calibrado contra un sonómetro de referencia, sirve para que la obra corrija antes de que llegue la denuncia y para dejar registro de lo que hizo. El valor está en el cruce con la Gantt y en la gestión de vecinos.
- **¿Por qué no comprar un sonómetro IoT?** SmartFox, Ecometric, eRuido y Sensorbee miden dB, pero no saben qué faena está generando el ruido, quién es el capataz ni a qué vecino había que avisar. Si la obra ya tiene uno, nos conectamos a su medición con el mismo contrato que nuestro sensor.
- **¿Y el hardware?** El sensor base es un celular con una página web: nada que instalar. Si la obra quiere un sensor fijo, un ESP32 con 4G y micrófono I2S manda lo mismo (P1). No grabamos audio: solo niveles.
- **¿Qué pasa si el agente se equivoca de faena?** Avisa al capataz equivocado, que es un aviso interno. Lo que sale a vecinos y municipio siempre pasa por el jefe de obra. La clasificación se corrige en una tabla.
- **¿Por qué un agente y no reglas?** La medición y las fechas son reglas (código). Lo que no es regla es redactar un aviso entendible para vecinos, una respuesta a un reclamo o un expediente coherente con la evidencia. Eso hace Claude, y siempre con aprobación.
- **¿Y la norma nueva?** El DS 14/2024 se publicó el 27-feb-2026 y reemplazará al DS 38. Umbrales y horarios son configuración, no código.

No decir: que grabamos una ruta real con la LILYGO (no ocurrió), ni que la medición es legal o certificada.
