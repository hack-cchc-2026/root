# Fuentes

Propósito: respaldo de cada cifra y norma que usamos en el pitch y en la app. Si una cifra no está aquí, no se dice.

## Denuncias y fiscalización
- **70% de las denuncias vinculadas a construcción son por ruido** (~1.500 de ~2.100). Carta de la superintendenta del Medio Ambiente, Marie Claude Plumer, "Un deber de todos", El Mercurio, feb-2025.
  - SMA: https://portal.sma.gob.cl/index.php/carta-a-el-mercurio-superintendenta-marie-claude-plumer-un-deber-de-todos/
  - Reproducción en infraestructurapublica.cl: https://www.infraestructurapublica.cl/un-deber-de-todos-por-marie-claude-plumer/
- **1.381 denuncias de ruido en el 1T-2026 (+24%)**. SMA, Día Internacional de la Conciencia sobre el Ruido (29-abr-2026): https://portal.sma.gob.cl/index.php/dia-internacional-de-la-conciencia-sobre-el-ruido-sma-destaca-nueva-normativa-y-refuerza-gestion-territorial-ante-aumento-de-denuncias/
- **Ranking por comuna del 1T-2026: Ñuñoa 5ª, con 58 denuncias** (ruido en general, no solo construcción): https://eldesconcierto.cl/tendencias/sma-revela-las-10-comunas-que-mas-acumulan-denuncias-ruidos-molestos-2026-aumentaron-24-n5458491
  - Por verificar: "Ñuñoa 5ª comuna en 2025 con 176 denuncias" (handoff). Aparece en una tabla de la SMA que no cuadra del todo con su propio texto. Hasta revisar el original, usar la cifra del 1T-2026.
- **Mapa público de denuncias de ruido (SMA)**: https://portal.sma.gob.cl/index.php/dia-de-la-conciencia-sobre-el-ruido-sma-lanza-mapa-de-denuncia-de-ruido-de-acceso-publico/

## Fallo de la Corte Suprema (multa de 150 UTA)
Constructora Paz SpA, obra Edificio Bartolo Soto II, San Miguel. Corte Suprema, rol 32.860-2024, sentencia del 11-sep-2026: acoge la casación de la SMA y mantiene la multa de 150 UTA (más de $118 millones).
- SMA: https://portal.sma.gob.cl/index.php/corte-suprema-ratifica-importante-criterio-de-la-sma-tras-fallo-por-multa-contra-constructora-paz-spa/
- Diario Constitucional (con PDF del fallo): https://www.diarioconstitucional.cl/2026/09/18/corte-suprema-confirma-multa-a-constructora-paz-spa-y-ratifica-criterio-de-la-sma-sobre-procedimientos-sancionatorios/

## Norma
- **Ordenanza N°45 de Ñuñoa** (Medio Ambiente y Desarrollo Sustentable): https://www.nunoa.cl/app/uploads/2025/03/Ordenanza-45-ORDENANZA-DE-MEDIO-AMBIENTE-Y-DE-DESARROLLO-SUSTENTABLE.pdf
  - Programa de Información a la Comunidad para obras de más de 4 semanas: confirmado en fuentes secundarias.
  - Horario L-V 08:00–17:00 y sábado 09:00–14:00 (art. 146): solo en una fuente secundaria. **Verificar en el PDF.**
  - Aviso al menos 10 días hábiles antes de las actividades ruidosas: viene del handoff y **no lo encontramos confirmado. Verificar en el PDF.** En la app es configuración (`demo_config.json`).
- **DS 38/2011 MMA**, norma de emisión de ruidos para fuentes fijas (Zona II: 60 dB(A) de 07 a 21 h, 45 dB(A) de 21 a 07 h). Ley Fácil (BCN): https://www.bcn.cl/portal/leyfacil/recurso/ruidos-molestos. Texto en LeyChile: https://www.bcn.cl/leychile/navegar?idNorma=1040928 (verificar que el idNorma corresponda).
- **DS 14/2024 MMA**, nueva norma de ruido para fuentes fijas, publicada en el Diario Oficial el 27-feb-2026. Reemplaza al DS 38 cuando entra en vigencia; las fuentes secundarias hablan de ago-2028 en general. PDF: https://planesynormas.mma.gob.cl/archivos/2026/proyectos/490-496._D.S._N_14_2024_MMA_Norma_Emision_Ruido_Fuentes_Fijas_DO.pdf

## Clima (umbrales del agente de clima, por verificar)
Indicativos y configurables en `api/src/lib/climate.ts`; ninguno está verificado todavía y no se presentan como norma.
- UV ≥ 8: rango «muy alto» de la escala del índice UV de la OMS. **Verificar** (y la Ley 20.096 sobre protección de trabajadores al aire libre).
- PM10 ≥ 130 µg/m³: valor de referencia diario de la norma primaria de PM10 en Chile. **Verificar** el decreto vigente y el valor.
- Calor ≥ 30 °C, viento ≥ 30 km/h, lluvia ≥ 60%: criterio del equipo para la demo, sin fuente. En obra, el límite de viento para izajes lo fija el fabricante de la grúa.

## Datos de la obra
Paquete de documentación tipo de la CChC para la Hack 2026 (ficticio), obra A: Edificio Mirador Los Aromos, Ñuñoa. No se sube al repo (`data/obra-tipo/` está en `.gitignore`).
