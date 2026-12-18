/* =========================================================================
   content.js — Decisiones del equipo tomadas del Excel validado
   (Gestion_Activos_Corregido.xlsx: hojas Criticidad_FMECA, Decision_RCM,
   Programa y Validacion_IA). Editar aquí si el Excel cambia.
   ========================================================================= */
window.TEAM = {
  integrantes: ['Adolfo Pakomio Forno', 'Joaquín Pastén', 'Benjamín Martínez', 'Sebastián Cortés'],
  activo: 'U-600-P-009',

  fmeca: [
    { id: 'FM-01', equipo: 'U-600-P-009', funcion: 'Recircular solución de lavado a 85 m³/h y 4,0–4,5 bar', fallaFuncional: 'Caudal o presión insuficiente', modo: 'Cavitación', efecto: 'Caudal fluctuante y erosión potencial', consecuencia: 'Capacidad de lavado reducida', control: 'Lecturas de succión, caudal y presión', evidencia: 'Modo del maestro y fallas confirmadas. Erosión por verificar.', accion: 'Diagnóstico de succión y evaluación de rediseño' },
    { id: 'FM-02', equipo: 'U-600-P-009', funcion: 'Alertar por baja presión de succión, función por verificar', fallaFuncional: 'La alarma no avisa ante demanda', modo: 'Falla de alarma de baja presión de succión (hipótesis)', efecto: 'Operador no recibe aviso de baja presión', consecuencia: 'Cavitación puede continuar sin intervención', control: 'Prueba funcional con señal simulada autorizada', evidencia: 'Hipótesis para análisis. Confirmar en planos y lógica.', accion: 'Búsqueda de fallas condicionada a verificación' }
  ],

  rcm: [
    { id: 'FM-01', equipo: 'U-600-P-009', modo: 'Cavitación', hseo: 'O', consecuencia: 'Operacional', fallaMultiple: 'No',
      ruta: 'H Sí · S No · E No · O Sí · O1 No acreditada · O2 No · O3 No',
      pasos: [['H', 'Sí'], ['S', 'No'], ['E', 'No'], ['O', 'Sí'], ['O1', 'No acreditada'], ['O2', 'No'], ['O3', 'No']],
      resultado: 'Sin tarea proactiva programada → justificar rediseño',
      factibilidad: 'Caudal y presión de succión, registro de vibración y curva NPSHr. Confirmar repetibilidad y margen P–F antes de fijar una tarea periódica.',
      justificacion: 'Diagnóstico de succión y evaluación de rediseño', pendiente: 'Curva de bomba, señal y margen P–F' },
    { id: 'FM-02', equipo: 'U-600-P-009', modo: 'Falla de alarma de baja presión de succión (hipótesis)', hseo: 'H', consecuencia: 'Oculta y condicionada a verificación', fallaMultiple: 'Alarma indisponible durante baja presión de succión',
      ruta: 'H No · H1 No · H2 No · H3 No · H4 Sí, si se confirma la función',
      pasos: [['H', 'No'], ['H1', 'No'], ['H2', 'No'], ['H3', 'No'], ['H4', 'Sí, si se confirma la función']],
      resultado: 'Búsqueda de fallas (H4)',
      factibilidad: 'Ante baja presión de succión debe avisar al operador. Confirmar existencia, umbral aprobado y prueba de extremo a extremo. Definir frecuencia según disponibilidad exigida y tasa de falla oculta.',
      justificacion: 'Búsqueda de fallas condicionada a verificación', pendiente: 'Existencia, setpoint, tasa y objetivo de disponibilidad',
      demanda: 'Episodios de baja presión de succión (cavitación): 6 fallas confirmadas de cavitación en 2025 en U-600-P-009.' }
  ],

  plan: [
    { id: 'FM-01', politica: 'Diagnóstico de succión y evaluación de rediseño', tarea: 'Caudal y presión de succión, registro de vibración y curva NPSHr. Confirmar repetibilidad y margen P–F antes de fijar una tarea periódica.', intervalo: 'Intervención inicial TF-01', base: 'Diagnóstico por criticidad y ausencia de P–F validado', responsable: 'Mecánica y Operaciones', recursos: '2 mecánicos × 4 h = 8 HH', aceptacion: 'Registro firmado y resultado verificable con Operaciones', control: 'Ingeniería revisa NPSH y restricciones', estado: 'Pendiente de verificación en planta', ot: 'TF-01' },
    { id: 'FM-02', politica: 'Búsqueda de fallas condicionada a verificación', tarea: 'Ante baja presión de succión debe avisar al operador. Confirmar existencia, umbral aprobado y prueba de extremo a extremo. Definir frecuencia según disponibilidad exigida y tasa de falla oculta.', intervalo: 'Tras confirmar función, antes de fijar rutina', base: 'Frecuencia por disponibilidad requerida', responsable: 'Instrumentación y Operaciones', recursos: 'Calibrador y permisos. HH por cotizar.', aceptacion: 'Registro firmado y resultado verificable con Operaciones', control: 'Escalar si no existe alarma o falla la prueba', estado: 'Pendiente de verificación en planta', ot: null }
  ],

  otDetallada: {
    ot: 'TF-01', fm: 'FM-01', titulo: 'OT TF-01 / FM-01 — Inspección de succión y verificación de cavitación (U-600-P-009)',
    alcance: 'Inspeccionar succión, registrar caudal, presión, vibración y restricciones.',
    competencias: 'Dos técnicos mecánicos y apoyo de Operaciones.',
    recursos: 'Manómetro, caudalímetro y equipo de vibraciones.',
    permisos: 'Coordinación operacional y bloqueo/aislamiento si se interviene físicamente.',
    aceptacion: 'Registro firmado de 85 m³/h a 4,0–4,5 bar o desviación escalada con evidencia.',
    ingenieria: 'Si el diagnóstico confirma operación fuera de curva o NPSH disponible insuficiente, Ingeniería evalúa rediseño de la succión (acción por defecto de la rama O).'
  },

  seguimiento: [
    { indicador: 'Disponibilidad operacional U-600-P-009', base: 'disp', meta: '≥ 95 % mensual', responsable: 'Operaciones', plazo: '90 días', fuente: 'Parte de operación' },
    { indicador: 'Ejecución de OT TF-01', base: 'ot', meta: '1 OT cerrada con registro de aceptación', responsable: 'Planificación', plazo: '05-01-2026', fuente: 'Cartera y cierre CMMS' }
  ],

  /* Valores del Excel (hoja Validacion_IA) para la prueba de concordancia */
  excel: {
    base: { otAceptadas: 1587, avisos: 327, detencion: 2580.5, costo: 511950484, tasa: 2.3612750885478158, disp: 0.9690924657534247, backlogMec: 0.43333333333333335, cutX: 7.785714285714286, cutY: 7.89143730886851, p1: 'Temperatura rodamiento alta', p2: 'Vibración alta', p3: 'Temperatura rodamiento alta', fm01: 'Diagnóstico de succión y evaluación de rediseño', fm02: 'Búsqueda de fallas condicionada a verificación', bneto: 2221466.1000000015 },
    lote: { otAceptadas: 1590, avisos: 328, detencion: 2586.5, costo: 513150484, tasa: 2.3612750885478158, disp: 0.9690924657534247, backlogMec: 0.43333333333333335, cutX: 7.809523809523809, cutY: 7.885670731707325, p1: 'Temperatura rodamiento alta', p2: 'Vibración alta', p3: 'Temperatura rodamiento alta', fm01: 'Diagnóstico de succión y evaluación de rediseño', fm02: 'Búsqueda de fallas condicionada a verificación' }
  },

  /* Tres interacciones con IA (completar/ajustar por el equipo) */
  ia: [
    { n: 1, solicitado: 'Construir una plataforma web estática que lea los CSV del CMMS y replique las reglas del Excel (cohorte, indicadores, Pareto, Jack Knife, programa).',
      recibido: 'Aplicación HTML/JS sin dependencias con módulos de carga, indicadores, malos actores, intervención y validación.',
      probado: 'Se compararon 15 controles base y 15 con lote contra la hoja Validacion_IA (conteos exactos, tolerancia 1e-6 en indicadores).',
      decision: 'Se adopta la plataforma; las reglas de filtro quedan documentadas en el módulo Carga y control.' },
    { n: 2, solicitado: 'Calcular la detención por tipo de mantenimiento para el resumen de mezcla.',
      recibido: 'La IA calculó 1.085,1 h preventivo y 0 h predictivo; el informe parcial indicaba 1.142,0 h y 118,5 h.',
      probado: 'Se verificó en el CSV que las 301 OT predictivas tienen Downtime_h = 0 y que la hoja Indicadores no contiene esa columna.',
      decision: 'Corrección: se usa el valor recalculado desde la fuente y se corrige el informe parcial.' },
    { n: 3, solicitado: 'Programar la semana del 5 al 9 de enero de 2026 respetando ventanas, plazos, técnicos simultáneos y HH diarias.',
      recibido: 'Algoritmo por prioridad y plazo: programa TF-01, TF-05, TF-07 y TF-10; deja fuera TF-02, TF-03, TF-04, TF-06, TF-08 y TF-09 con su restricción.',
      probado: 'Se contrastó con la hoja Programa del Excel: mismas OT, horarios y HH.',
      decision: 'Se acepta el programa; la IA proponía reprogramar automáticamente, el equipo decidió mostrarlo solo como propuesta sujeta a ventana de Operaciones.' }
  ]
};
