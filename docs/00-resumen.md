# Resumen

Propósito: explicar en una página qué problema resolvemos, cómo y para quién.

## Problema
El ruido es el conflicto número uno entre una obra y sus vecinos, y la obra se entera tarde: cuando llega el reclamo o el fiscalizador. Avisar antes ("mañana a las 12, 10 minutos de ruido") baja el conflicto, pero nadie lo hace de forma sistemática: la Gantt dice qué faena ruidosa viene, pero nadie la cruza con los vecinos ni con lo que se está midiendo.

Cifras (detalle y links en [fuentes.md](fuentes.md)):
- **70%** de las denuncias ante la SMA vinculadas a la construcción son por ruido (~1.500 de ~2.100; superintendenta Marie Claude Plumer, carta en El Mercurio, feb-2025).
- **1.381** denuncias de ruido en el primer trimestre de 2026, **+24%** (SMA, abr-2026). Ñuñoa, donde está nuestra obra tipo, es la **5ª comuna** del ranking del trimestre (58 denuncias).
- La Corte Suprema confirmó una multa de **150 UTA** a una constructora por ruido de obra (Constructora Paz, San Miguel, sentencia 11-sep-2026).

Norma (configurable en la app, ver [fuentes.md](fuentes.md)):
- Ñuñoa, Ordenanza N°45: obras de más de 4 semanas deben tener un Programa de Información a la Comunidad. Horario de faenas ruidosas L-V 08:00–17:00 y sábado 09:00–14:00 (art. 146). El plazo de aviso que usamos, **10 días hábiles antes** de la faena ruidosa, viene del handoff y **falta verificarlo** contra el PDF oficial.
- DS 38/2011, Zona II: 60 dB(A) diurno (07–21 h) y 45 dB(A) nocturno. El DS 14/2024 (Diario Oficial 27-feb-2026) lo reemplaza cuando entre en vigencia.

## Solución
Un agente que lee la carta Gantt de la obra, marca qué faenas son ruidosas y hace tres cosas:
1. **Avisa a tiempo**: cada semana revisa las faenas ruidosas que vienen y redacta el aviso a los vecinos antes de que venza el plazo. El jefe de obra lo aprueba en el celular y recién ahí sale.
2. **Corrige en el minuto**: un sensor (un celular o un ESP32 con micrófono) mide el ruido. Si se pasa del umbral, el agente identifica qué faena y qué capataz lo están generando, y le manda una medida concreta. Si el ruido sigue después de 15 min, escala al jefe de obra.
3. **Arma la defensa**: cuando un vecino reclama, junta la medición de esa hora, la faena activa, el aviso que se envió y las medidas tomadas, y propone la respuesta. El jefe de obra la aprueba.

Una frase: "Hoy la obra se entera del problema de ruido cuando llega el fiscalizador; con nuestro agente, el vecino ya fue avisado, el capataz corrigió en el minuto y la defensa está lista."

## Usuarios
- **Jefe de obra**: dueño; aprueba todo lo que sale a terceros (vecinos, municipio).
- **Capataz**: recibe en su celular las alertas y medidas de su faena.
- **Vecinos, colegio, junta de vecinos**: reciben los avisos y pueden reportar ruido desde un enlace.
- **Municipio**: destinatario del aviso o del informe, solo con aprobación.

## Qué no es
- No es una medición legal: la medición oficial la hace la SMA o una ETFA con instrumental certificado bajo el DS 38. Nuestro sensor es **indicativo y preventivo**, calibrado contra un sonómetro de referencia.
- No compite con los sonómetros IoT (SmartFox, Ecometric, eRuido, Sensorbee): esos miden dB. Lo nuestro es cruzar la medición con la Gantt y gestionar a los vecinos.

## Datos
Obra A del paquete de documentación tipo de la CChC (ficticia): Edificio Mirador Los Aromos, Ñuñoa, 14 pisos + 2 subterráneos, 113 actividades. Personas, vecinos y correos inventados.
