# Plataforma de Gestión de Activos · ACT010-B (UTFSM)

Plataforma web estática que procesa la exportación simulada del CMMS y sus adjuntos, aplica las reglas validadas en el Excel del equipo (`Gestion_Activos_Corregido.xlsx`, avances 1 y 2) y recalcula todo al cambiar filtros o incorporar el lote de prueba.

**Integrantes:** Adolfo Pakomio Forno · Joaquín Pastén · Benjamín Martínez · Sebastián Cortés.

## Módulos

| Módulo | Qué muestra |
|---|---|
| 1 · Carga y control | Importa los 8 CSV (incluidos o subidos por el usuario), conserva los identificadores, informa los registros válidos, los duplicados, las exclusiones y sus motivos (tabla Control_Datos) y permite rastrear una OT o un aviso. |
| 2 · Indicadores | Fallas/1 000 h, MTBF y disponibilidad de los 6 pilotos (parte de operación + fallas confirmadas); detención, costo, mezcla por tipo, backlog total y listo, y tendencia mensual. Al hacer clic en un indicador se ven sus registros. |
| 3 · Malos actores | Tres Pareto (avisos, horas, costo), Jack Knife log-log con cortes N/Q y D/N, equipos concentradores y matriz de criticidad comparada con A/B/C y con el ranking histórico. |
| 4 · Intervención | FMECA → decisión RCM II → plan → OT TF-01 → programa semanal (5–9 ene 2026) → seguimiento, y evaluación económica. |
| 5 · Validación vs Excel | 29 controles (base y con lote) con valor Excel, valor de la plataforma, diferencia, tolerancia y resultado, además de la predicción y el efecto del lote 07. |
| 6 · Uso de IA | Tres interacciones documentadas y pasos para repetir la demostración. |

## Reglas principales

- **Cohorte (Pareto / Jack Knife):** Aviso informado, Correctivo, Planificado = No, creado en 2025, CERRADA, fin válido < 01-01-2026 y fin ≥ inicio. Se cuenta un aviso único y los pendientes se muestran aparte.
- **Duplicado exacto:** se compara la fila con sus 25 campos idénticos; se conserva la primera aparición.
- **Mezcla por tipo:** OT CERRADA, creadas y cerradas en 2025, con fin ≥ inicio.
- **Jack Knife:** X = nᵢ, Y = Dᵢ/nᵢ, cortes N/Q y D/N; la igualdad pertenece al grupo alto.
- **Criticidad:** frecuencia según las fallas confirmadas del equipo y modo en 2025 (0, 1, 2, 3–4, ≥5 → 1…5) × máx(S, A, P). Se escala si S o A = 5.

## Ejecutar en local

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```

Luego abre http://localhost:8080. No necesita instalación: es HTML + JavaScript puro, sin dependencias. Si lo abres como archivo (`file://`), el navegador bloquea la carga automática de `data/`. En ese caso, arrastra los CSV a la zona de carga.

## Estructura

```
index.html        interfaz
css/styles.css    estilos
js/core.js        reglas de cálculo (sin UI)
js/charts.js      gráficos SVG
js/content.js     FMECA, RCM, plan, OT, seguimiento y valores Excel de validación
js/app.js         lógica de la interfaz
data/*.csv        archivos originales del CMMS simulado (sin modificar)
serve.ps1         servidor local mínimo
```
