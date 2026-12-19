# Pitch

Propósito: estructura del pitch y respuestas preparadas.

## Estructura
1. Problema y cifras (Gemines/CChC 2026: 79% plazos, 5% trazabilidad, 84% problemas por no saber dónde venía el pedido, 15% de la jornada).
2. Solución en una frase: "La OC ya es digital, pero el despacho muere en WhatsApp. ObraPulse avisa antes y propone qué hacer."
3. Demo en vivo.
4. Cómo funciona (arquitectura en una lámina).
5. Decisiones técnicas y por qué.
6. Qué necesita para un piloto real (Glasstech, enero).
TODO: tiempos por sección según formato del evento.

## Respuestas a las 5 preguntas
1. **Dueño**: jefe de obra / oficina técnica.
2. **Cuándo actúa**: con cada posición GPS, antes de cada ventana y con cada llegada.
3. **Hasta dónde llega solo**: sigue, calcula, alerta y redacta; no mueve ventanas ni avisa a terceros sin aprobación.
4. **Cómo se corrige**: aprobaciones y rechazos registrados; los rechazos ajustan los márgenes por proveedor.
5. **Qué necesita en empresa real**: OC (iConstruye/ERP), programa o lookahead, GPS de flota o enlace de seguimiento, correo corporativo, política de aprobaciones.

## Preguntas difíciles esperadas
- **¿Quién le pone el GPS al camión del proveedor?** Nadie: no instalamos nada en el camión. El despacho lo hace el proveedor o su transportista; muchos ya tienen GPS de flota y nos conectamos a su API. En la demo simulamos esa flota con una ruta sintética ajustada a calles reales (Colina → Las Condes), que entra por la misma API que usaría una flota real. Si no hay, se usa el aviso del chofer o del proveedor. Le conviene: el estudio le recomienda dar aviso de despacho y hora estimada.
- **¿Y el hardware / IoT?** El dato que importa en obra es la hora real de llegada, y para eso basta el celular del bodeguero: escanea el QR del chofer. No hay nada que instalar ni tarjetas que repartir. Si la obra quiere un portón conectado, tenemos uno (LILYGO 4G + lector RFID) que usa la misma entrada; es opcional. La posición del camión viene de la API de flota del proveedor, no de hardware nuestro.
- **¿Por qué QR y no RFID?** Cualquier bodeguero tiene celular; el RFID exige repartir y recuperar tarjetas por camión. Solo un celular con el token de la obra puede confirmar: el chofer no puede marcar "llegué" desde la ruta.
- **¿Cuánto ahorra?** En el escenario de la demo, la losa del piso 8 tiene 6 HH en riesgo (cuadrilla de 8 esperando ~47 min) en un solo despacho; con el plan, esa cuadrilla avanza en el prearmado. La cifra por obra tipo la validamos con el mentor (ver `00-resumen.md`).
- **¿Esto no es iConstruye?** iConstruye digitaliza la OC y la recepción; el despacho en tránsito y su cruce con ventanas, grúa y cuadrillas no lo cubre.
- **¿Por qué un agente y no un if/else?** El atraso dispara un problema combinado (ventana, grúa, partida crítica, cuadrilla disponible); el agente arma un plan, redacta los mensajes a cada parte y aprende de las correcciones. Los números los calcula el código.
- **¿Y la ley?** La Res. Ex. SII N° 144 obliga desde mayo de 2027 a incluir chofer, transportista y patente en la guía: el dato del transporte ya viene estandarizado.
