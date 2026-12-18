/* =========================================================================
   core.js — Reglas de cálculo de la plataforma (sin dependencias de UI).
   Replica las reglas validadas en el Excel (avance 1 y avance 2).
   ========================================================================= */
(function (global) {
  'use strict';

  /* ---------------------------- CSV ---------------------------------- */
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let row = [], field = '', inQ = false, i = 0;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(v => v !== ''));
    const header = nonEmpty.shift() || [];
    return { header, rows: nonEmpty };
  }

  function toObjects(parsed) {
    return parsed.rows.map(r => {
      const o = {};
      parsed.header.forEach((h, k) => { o[h.trim()] = r[k] == null ? '' : r[k]; });
      return o;
    });
  }

  /* ------------------------ Normalización ----------------------------- */
  const clean = v => (v == null ? '' : String(v).replace(/'/g, '').trim());

  function num(v) {
    const s = clean(v);
    if (s === '') return null;
    // Igual que NUMBERVALUE(texto; "."; ","): punto decimal, coma de miles
    const x = Number(s.replace(/,/g, ''));
    return Number.isFinite(x) ? x : null;
  }

  // "dd-mm-aaaa hh:mm" -> ms (UTC, sin zona horaria)
  function parseDate(v) {
    const s = clean(v);
    if (s === '') return null;
    let m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m) {
      const d = Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
      return Number.isFinite(d) ? d : NaN;
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    return NaN; // texto no reconocible como fecha
  }

  const D2025 = Date.UTC(2025, 0, 1);
  const D2026 = Date.UTC(2026, 0, 1);
  const isDate = d => typeof d === 'number' && Number.isFinite(d);
  const monthKey = d => { const x = new Date(d); return x.getUTCFullYear() + '-' + String(x.getUTCMonth() + 1).padStart(2, '0'); };
  const fmtDate = d => { if (!isDate(d)) return ''; const x = new Date(d); return String(x.getUTCDate()).padStart(2, '0') + '-' + String(x.getUTCMonth() + 1).padStart(2, '0') + '-' + x.getUTCFullYear() + ' ' + String(x.getUTCHours()).padStart(2, '0') + ':' + String(x.getUTCMinutes()).padStart(2, '0'); };

  const CMMS_FIELDS = ['OT', 'Aviso', 'Fecha_creación', 'Fecha_inicio', 'Fecha_fin', 'Equipo', 'Unidad', 'Área', 'Tipo_equipo', 'Criticidad', 'Puesto_trabajo', 'Tipo_mantenimiento', 'Planificado', 'Prioridad', 'Modo_falla', 'Causa', 'Síntoma', 'Descripción', 'Estado', 'Downtime_h', 'Horas_mano_obra', 'Costo_repuestos_CLP', 'Costo_externo_CLP', 'Costo_total_CLP', 'Duración_OT_h'];

  /* Convierte las filas originales del CMMS (texto) en registros tratados.
     Las filas originales se conservan intactas en r.raw (identificadores como texto). */
  function normalizeCMMS(parsed, source) {
    const idx = {};
    parsed.header.forEach((h, k) => { idx[h.trim()] = k; });
    const missing = CMMS_FIELDS.filter(f => !(f in idx));
    const g = (r, f) => (f in idx ? r[idx[f]] : '');
    const recs = parsed.rows.map((r, k) => ({
      source, line: k + 2, raw: r,
      ot: clean(g(r, 'OT')), aviso: clean(g(r, 'Aviso')),
      fc: parseDate(g(r, 'Fecha_creación')), fi: parseDate(g(r, 'Fecha_inicio')), ff: parseDate(g(r, 'Fecha_fin')),
      equipo: clean(g(r, 'Equipo')), unidad: clean(g(r, 'Unidad')), area: clean(g(r, 'Área')),
      tipoEq: clean(g(r, 'Tipo_equipo')), crit: clean(g(r, 'Criticidad')), puesto: clean(g(r, 'Puesto_trabajo')),
      tipo: clean(g(r, 'Tipo_mantenimiento')), planificado: clean(g(r, 'Planificado')), prioridad: clean(g(r, 'Prioridad')),
      modo: clean(g(r, 'Modo_falla')), causa: clean(g(r, 'Causa')), sintoma: clean(g(r, 'Síntoma')),
      desc: clean(g(r, 'Descripción')), estado: clean(g(r, 'Estado')),
      dt: num(g(r, 'Downtime_h')), hh: num(g(r, 'Horas_mano_obra')), crep: num(g(r, 'Costo_repuestos_CLP')),
      cext: num(g(r, 'Costo_externo_CLP')), ctot: num(g(r, 'Costo_total_CLP')), dur: num(g(r, 'Duración_OT_h'))
    }));
    return { recs, missing };
  }

  /* ------------------- Control de calidad y cohorte ------------------- */
  /* Regla (idéntica a Calculo_Control L/M del Excel):
     Candidato  = Aviso informado, Tipo = Correctivo, Planificado = No, creación en [01-01-2025, 01-01-2026)
     Admitido   = candidato + Estado = CERRADA + fin válido < 01-01-2026 + fin >= inicio
     Pendiente  = candidato que no cumple la admisión (cierre sin acreditar al corte)
     Duplicado exacto (25 campos idénticos): se conserva la 1.ª aparición y se excluye el resto. */
  function processCMMS(recs) {
    const seenRow = new Map();
    const seenOT = new Map();
    for (const r of recs) {
      const key = r.raw.map(v => String(v).trim()).join('\u0001');
      r.dupExact = seenRow.has(key);
      r.dupOf = r.dupExact ? seenRow.get(key) : null;
      if (!r.dupExact) seenRow.set(key, r);
      r.otRepetida = !r.dupExact && seenOT.has(r.ot);
      if (!seenOT.has(r.ot)) seenOT.set(r.ot, r);
      r.fechaInvalida = [r.fc, r.fi, r.ff].some(d => Number.isNaN(d));
      r.finAntesInicio = isDate(r.fi) && isDate(r.ff) && r.ff < r.fi;
      r.dtMayorDur = r.dt != null && r.dur != null && r.dt > r.dur;
      r.mesCreacion = isDate(r.fc) ? monthKey(r.fc) : '';

      const valid = !r.dupExact && !r.otRepetida;
      r.candidato = valid && r.aviso !== '' && r.tipo === 'Correctivo' && r.planificado === 'No' && isDate(r.fc) && r.fc >= D2025 && r.fc < D2026;
      const motivosCierre = [];
      if (r.candidato) {
        if (r.estado !== 'CERRADA') motivosCierre.push('Estado ' + (r.estado || 'vacío'));
        if (!isDate(r.ff)) motivosCierre.push('Fin vacío');
        else if (r.ff >= D2026) motivosCierre.push('Fin posterior al corte');
        if (r.finAntesInicio) motivosCierre.push('Fin anterior al inicio');
      }
      r.admitido = r.candidato && motivosCierre.length === 0;
      r.pendiente = r.candidato && !r.admitido;

      // Población del resumen por tipo: OT de todos los tipos creadas y cerradas en 2025
      r.enTipos = valid && r.estado === 'CERRADA' && isDate(r.fc) && r.fc >= D2025 && r.fc < D2026 &&
        isDate(r.ff) && r.ff >= D2025 && r.ff < D2026 && !r.finAntesInicio;

      // Motivo principal (trazabilidad del descarte)
      if (r.dupExact) r.motivo = 'Duplicado exacto de la OT ' + r.dupOf.ot + ' (línea ' + r.dupOf.line + ')';
      else if (r.otRepetida) r.motivo = 'OT repetida con contenido distinto';
      else if (r.admitido) r.motivo = 'Admitido en cohorte' + (r.dtMayorDur ? ' (marca: detención > duración)' : '');
      else if (r.pendiente) r.motivo = 'Cierre sin acreditar: ' + motivosCierre.join(', ');
      else if (r.tipo !== 'Correctivo') r.motivo = 'Fuera del filtro: tipo ' + (r.tipo || 'vacío');
      else if (r.aviso === '') r.motivo = 'Fuera del filtro: correctivo sin aviso';
      else if (r.planificado !== 'No') r.motivo = 'Fuera del filtro: correctivo planificado';
      else if (!isDate(r.fc)) r.motivo = 'Fuera del filtro: fecha de creación inválida';
      else r.motivo = 'Fuera del filtro: creado fuera de 2025';
    }

    // Una fila por aviso admitido (si un aviso se repite entre OT admitidas, se conserva la primera)
    const avisoSeen = new Set();
    const cohort = [];
    for (const r of recs) {
      if (!r.admitido) continue;
      if (avisoSeen.has(r.aviso)) { r.admitido = false; r.motivo = 'Aviso repetido en otra OT admitida'; continue; }
      avisoSeen.add(r.aviso); cohort.push(r);
    }
    return { recs, cohort, pendientes: recs.filter(r => r.pendiente), tipos: recs.filter(r => r.enTipos) };
  }

  const sum = (arr, f) => arr.reduce((a, r) => a + (f(r) || 0), 0);
  const round = (x, d) => { const p = Math.pow(10, d); return Math.round((x + Number.EPSILON) * p) / p; };
  const uniq = (arr, f) => new Set(arr.map(f).filter(v => v !== '' && v != null)).size;

  /* Tabla Control_Datos (Original vs Tratado) */
  function controlTable(P) {
    const all = P.recs, coh = P.cohort, cand = all.filter(r => r.candidato);
    const correctivosSinAvisoModo = rs => rs.filter(r => r.tipo === 'Correctivo' && (r.aviso === '' || r.modo === '')).length;
    return [
      { id: 'filas', control: 'Filas (OT)', orig: all.length, trat: coh.length, desc: 'Filas importadas vs filas admitidas en la cohorte' },
      { id: 'otUnicas', control: 'OT únicas', orig: uniq(all, r => r.ot), trat: uniq(coh, r => r.ot), desc: 'Identificadores de OT distintos' },
      { id: 'avisosUnicos', control: 'Avisos únicos', orig: uniq(all, r => r.aviso), trat: uniq(coh, r => r.aviso), desc: 'Avisos distintos no vacíos' },
      { id: 'duplicados', control: 'Duplicados exactos', orig: all.filter(r => r.dupExact).length, trat: coh.filter(r => r.dupExact).length, desc: '25 campos idénticos; se excluye la repetición' },
      { id: 'finAntes', control: 'Fin anterior al inicio', orig: all.filter(r => r.finAntesInicio).length, trat: coh.filter(r => r.finAntesInicio).length, desc: 'Cronología inválida' },
      { id: 'dtMayor', control: 'Detención > duración OT', orig: all.filter(r => r.dtMayorDur).length, trat: coh.filter(r => r.dtMayorDur).length, desc: 'Marca informativa; se conserva la detención registrada' },
      { id: 'sinAvisoModo', control: 'Correctivos sin aviso o modo', orig: correctivosSinAvisoModo(all.filter(r => !r.dupExact)), trat: correctivosSinAvisoModo(coh), desc: 'Campos obligatorios para la cohorte' },
      { id: 'sinCierre', control: 'Avisos sin cierre al corte', orig: P.pendientes.length, trat: 0, desc: 'Candidatos 2025 con cierre sin acreditar (se muestran aparte)' },
      { id: 'candidatos', control: 'Avisos candidatos y admitidos', orig: cand.length, trat: coh.length, desc: 'Candidatos = admitidos + pendientes' },
      { id: 'detencion', control: 'Detención (h)', orig: round(sum(cand, r => r.dt), 2), trat: round(sum(coh, r => r.dt), 2), desc: 'Horas registradas de candidatos vs cohorte' },
      { id: 'costo', control: 'Costo directo (CLP)', orig: sum(cand, r => r.ctot), trat: sum(coh, r => r.ctot), desc: 'Costo_total_CLP de candidatos vs cohorte' }
    ].map(x => Object.assign(x, { dif: round(x.trat - x.orig, 2) }));
  }

  /* ------------------------------ Filtros ----------------------------- */
  // f = {desde:'2025-01', hasta:'2025-12', area:'', tipoEq:''}
  function applyFilter(rs, f) {
    return rs.filter(r => (!f.desde || r.mesCreacion >= f.desde) && (!f.hasta || r.mesCreacion <= f.hasta) &&
      (!f.area || r.area === f.area) && (!f.tipoEq || r.tipoEq === f.tipoEq));
  }

  /* --------------------------- Indicadores ---------------------------- */
  function pilotIndicators(maestro, parte, fallas, cohort, f) {
    const inP = mes => (!f.desde || mes >= f.desde) && (!f.hasta || mes <= f.hasta);
    return maestro.filter(m => (!f.area || m['Área'] === f.area) && (!f.tipoEq || m.Tipo_equipo === f.tipoEq)).map(m => {
      const eq = clean(m.Equipo);
      const pr = parte.filter(p => clean(p.Equipo) === eq && inP(clean(p.Mes)));
      const fl = fallas.filter(x => clean(x.Equipo) === eq && isDate(parseDate(x.Fecha_hora_ocurrencia)) && inP(monthKey(parseDate(x.Fecha_hora_ocurrencia))));
      const Treq = sum(pr, p => num(p.Horas_requeridas)), Tm = sum(pr, p => num(p.Horas_marcha)), Ti = sum(pr, p => num(p.Horas_indisponibles_en_ventana));
      const N = fl.length;
      const coh = cohort.filter(r => r.equipo === eq && inP(r.mesCreacion));
      return {
        equipo: eq, area: m['Área'], tipoEq: m.Tipo_equipo, crit: m.Criticidad, meses: pr.length,
        Treq, Tm, Ti, N, tasa: Tm > 0 ? 1000 * N / Tm : null, mtbf: N > 0 ? Tm / N : null,
        disp: Treq > 0 ? (Treq - Ti) / Treq : null,
        sinCierre: fl.filter(x => clean(x.Estado_al_corte) !== 'Cerrado').length,
        avisosCohorte: coh.length, dtCohorte: sum(coh, r => r.dt), fallasRows: fl, parteRows: pr, cohRows: coh
      };
    });
  }

  function typeMix(tipos) {
    const groups = {};
    for (const r of tipos) {
      const g = groups[r.tipo] || (groups[r.tipo] = { tipo: r.tipo, n: 0, dt: 0, hh: 0, costo: 0, nDt: 0, nHH: 0, nCosto: 0, rows: [] });
      g.n++; g.rows.push(r);
      if (r.dt != null) { g.dt += r.dt; g.nDt++; }
      if (r.hh != null) { g.hh += r.hh; g.nHH++; }
      if (r.ctot != null) { g.costo += r.ctot; g.nCosto++; }
    }
    const arr = Object.values(groups).sort((a, b) => b.n - a.n);
    const tot = { tipo: 'Total', n: sum(arr, g => g.n), dt: sum(arr, g => g.dt), hh: sum(arr, g => g.hh), costo: sum(arr, g => g.costo), rows: tipos };
    arr.forEach(g => { g.pCosto = tot.costo ? g.costo / tot.costo : 0; g.pHH = tot.hh ? g.hh / tot.hh : 0; });
    tot.pCosto = 1; tot.pHH = 1;
    return { groups: arr, total: tot };
  }

  function monthlyTrend(cohort) {
    const m = {};
    for (const r of cohort) { const k = r.mesCreacion; (m[k] = m[k] || { mes: k, n: 0, dt: 0, rows: [] }); m[k].n++; m[k].dt += r.dt || 0; m[k].rows.push(r); }
    return Object.values(m).sort((a, b) => a.mes.localeCompare(b.mes));
  }

  function backlog(cartera, capacidad) {
    const esp = {};
    for (const c of capacidad) {
      const e = clean(c.Especialidad);
      (esp[e] = esp[e] || { esp: e, capSem: 0, total: 0, listo: 0, ots: [] }).capSem += num(c.Capacidad_neta_HH) || 0;
    }
    for (const o of cartera) {
      const e = clean(o.Especialidad);
      const x = esp[e] || (esp[e] = { esp: e, capSem: 0, total: 0, listo: 0, ots: [] });
      const hh = num(o.HH_pendientes) || 0;
      x.total += hh; x.ots.push(o);
      if (isReady(o)) x.listo += hh;
    }
    const arr = Object.values(esp).map(x => Object.assign(x, { semTotal: x.capSem ? x.total / x.capSem : null, semListo: x.capSem ? x.listo / x.capSem : null }));
    const tot = { esp: 'Total', capSem: sum(arr, x => x.capSem), total: sum(arr, x => x.total), listo: sum(arr, x => x.listo) };
    tot.semTotal = tot.capSem ? tot.total / tot.capSem : null; tot.semListo = tot.capSem ? tot.listo / tot.capSem : null;
    return { rows: arr, total: tot };
  }
  const yes = v => /^s[ií]$/i.test(clean(v));
  const isReady = o => yes(o.Materiales_listos) && yes(o.Permisos_listos) && yes(o.Alcance_listo);
  const notReadyReasons = o => [['Materiales_listos', 'materiales'], ['Permisos_listos', 'permisos'], ['Alcance_listo', 'alcance']].filter(([k]) => !yes(o[k])).map(([, t]) => t);

  /* --------------------------- Malos actores -------------------------- */
  function byMode(cohort) {
    const m = {};
    for (const r of cohort) {
      const k = r.modo || '(sin modo)';
      (m[k] = m[k] || { modo: k, n: 0, D: 0, C: 0, rows: [] });
      m[k].n++; m[k].D += r.dt || 0; m[k].C += r.ctot || 0; m[k].rows.push(r);
    }
    return Object.values(m);
  }

  function pareto(modes, key) {
    const arr = modes.slice().sort((a, b) => b[key] - a[key] || a.modo.localeCompare(b.modo));
    const tot = sum(arr, x => x[key]);
    let acc = 0;
    return arr.map((x, i) => { acc += x[key]; return { modo: x.modo, valor: x[key], pct: tot ? x[key] / tot : 0, acum: tot ? acc / tot : 0, rank: i + 1, ref: x }; });
  }

  /* Jack Knife (Knights, 2001): X = n_i, Y = D_i / n_i.
     Cortes: N/Q (frecuencia) y D/N (detención media). La igualdad pertenece al grupo alto. */
  function jackKnife(modes) {
    const inc = modes.filter(m => m.n > 0);
    const N = sum(inc, m => m.n), Q = inc.length, D = sum(inc, m => m.D);
    const cutX = Q ? N / Q : 0, cutY = N ? D / N : 0;
    const pts = inc.map(m => {
      const y = m.D / m.n;
      const cron = m.n >= cutX, agudo = y >= cutY;
      return { modo: m.modo, x: m.n, y, D: m.D, C: m.C, cero: m.D === 0, cuadrante: cron && agudo ? 'Agudo y crónico' : cron ? 'Crónico' : agudo ? 'Agudo' : 'Bajo ambos cortes', ref: m };
    });
    return { N, Q, D, cutX, cutY, pts };
  }

  /* Matriz de criticidad: frecuencia = fallas confirmadas equipo+modo en 2025 */
  const freqLevel = n => (n <= 0 ? 1 : n === 1 ? 2 : n === 2 ? 3 : n <= 4 ? 4 : 5);
  const riskClass = r => (r <= 4 ? 'Bajo' : r <= 9 ? 'Medio' : r <= 15 ? 'Alto' : 'Crítico');
  function criticality(maestro, fallas, cohort) {
    const modesRank = pareto(byMode(cohort), 'n');
    return maestro.map(m => {
      const eq = clean(m.Equipo), modo = clean(m.Modo_escenario);
      const fl = fallas.filter(x => clean(x.Equipo) === eq && clean(x.Modo_falla) === modo && isDate(parseDate(x.Fecha_hora_ocurrencia)) && parseDate(x.Fecha_hora_ocurrencia) >= D2025 && parseDate(x.Fecha_hora_ocurrencia) < D2026);
      const S = num(m.Seguridad_1_a_5), A = num(m.Ambiente_1_a_5), P = num(m.Producción_1_a_5);
      const F = freqLevel(fl.length), Sev = Math.max(S, A, P), R = F * Sev;
      const rk = modesRank.find(x => x.modo === modo);
      const hist = cohort.filter(r => r.equipo === eq && r.modo === modo);
      return {
        equipo: eq, modo, abc: clean(m.Criticidad), redundancia: m.Redundancia, consecuencia: m.Consecuencia_simulada,
        nFallas: fl.length, F, S, A, P, Sev, R, clase: riskClass(R), escalar: S >= 5 || A >= 5,
        rankModo: rk ? rk.rank : null, nModoCohorte: rk ? rk.valor : 0, nHistEq: hist.length, dtHistEq: sum(hist, r => r.dt), fallasRows: fl, histRows: hist
      };
    });
  }

  /* ---------------------- Programa semanal ---------------------------- */
  const hm = s => { const [h, m] = clean(s).split(':').map(Number); return h * 60 + (m || 0); };
  const hmStr = x => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
  const prioRank = p => ({ 'muy alta': 0, alta: 1, media: 2, baja: 3 }[clean(p).toLowerCase()] ?? 4);

  /* Asignación por prioridad, luego plazo: cada OT lista se programa en su ventana
     (fecha, desde–hasta) dentro del turno, respetando técnicos simultáneos y HH netas diarias. */
  function schedule(cartera, capacidad) {
    const cap = {};
    for (const c of capacidad) {
      const k = clean(c.Fecha) + '|' + clean(c.Especialidad);
      cap[k] = { max: num(c.Max_tecnicos_simultaneos) || 0, desde: hm(c.Turno_desde), hasta: hm(c.Turno_hasta), hh: num(c.Capacidad_neta_HH) || 0, usadoHH: 0, slots: [] };
    }
    const order = cartera.slice().sort((a, b) => prioRank(a.Prioridad_registrada) - prioRank(b.Prioridad_registrada) || clean(a.Fecha_limite).localeCompare(clean(b.Fecha_limite)) || clean(a.OT_simulada).localeCompare(clean(b.OT_simulada)));
    const prog = [], fuera = [];
    const fits = (c, start, end, tec) => {
      for (let t = start; t < end; t += 10) {
        const used = c.slots.filter(s => s.start <= t && t < s.end).reduce((a, s) => a + s.tec, 0);
        if (used + tec > c.max) return false;
      }
      return true;
    };
    const tryPlace = (o, fecha, vDesde, vHasta) => {
      const c = cap[fecha + '|' + clean(o.Especialidad)];
      if (!c) return { ok: false, why: 'Sin capacidad registrada para la especialidad ese día' };
      const dur = Math.round((num(o.Duracion_h) || 0) * 60), tec = num(o.Tecnicos_simultaneos) || 0, hh = num(o.HH_pendientes) || 0;
      if (tec > c.max) return { ok: false, why: 'Requiere ' + tec + ' técnicos simultáneos y el máximo es ' + c.max };
      if (c.usadoHH + hh > c.hh + 1e-9) return { ok: false, why: 'HH netas del día insuficientes (' + (c.hh - c.usadoHH) + ' disponibles de ' + hh + ' requeridas)' };
      const a = Math.max(vDesde, c.desde), b = Math.min(vHasta, c.hasta);
      for (let s = a; s + dur <= b; s += 10) if (fits(c, s, s + dur, tec)) return { ok: true, c, start: s, end: s + dur, tec, hh };
      return { ok: false, why: 'Sin hueco de ' + (dur / 60) + ' h con ' + tec + ' técnico(s) libres en la ventana ' + hmStr(vDesde) + '–' + hmStr(vHasta) };
    };
    for (const o of order) {
      const base = { ot: clean(o.OT_simulada), equipo: clean(o.Equipo), esp: clean(o.Especialidad), prioridad: clean(o.Prioridad_registrada), alcance: o.Alcance_preliminar, fecha: clean(o.Fecha_ventana), limite: clean(o.Fecha_limite), hh: num(o.HH_pendientes), tec: num(o.Tecnicos_simultaneos), dur: num(o.Duracion_h), ventana: clean(o.Desde) + '–' + clean(o.Hasta), src: o };
      if (!isReady(o)) { fuera.push(Object.assign(base, { restriccion: 'No lista: falta ' + notReadyReasons(o).join(', '), tratamiento: tratamientoFuera(base, 'nolista', notReadyReasons(o)) })); continue; }
      if (clean(o.Fecha_ventana) > clean(o.Fecha_limite)) { fuera.push(Object.assign(base, { restriccion: 'Ventana posterior al plazo', tratamiento: tratamientoFuera(base, 'plazo') })); continue; }
      const r = tryPlace(o, clean(o.Fecha_ventana), hm(o.Desde), hm(o.Hasta));
      if (r.ok) {
        r.c.usadoHH += r.hh; r.c.slots.push({ start: r.start, end: r.end, tec: r.tec, ot: base.ot });
        prog.push(Object.assign(base, { inicio: hmStr(r.start), fin: hmStr(r.end), startMin: r.start, endMin: r.end }));
      } else {
        fuera.push(Object.assign(base, { restriccion: r.why, tratamiento: '' }));
      }
    }
    // Propuesta de reprogramación (no se suma al programa): otro día ≤ plazo con capacidad remanente en el turno
    for (const x of fuera) {
      if (x.tratamiento) continue;
      const o = x.src;
      const dias = [...new Set(capacidad.map(c => clean(c.Fecha)))].sort().filter(d => d !== x.fecha && d <= x.limite && d >= '2026-01-05');
      let alt = null;
      for (const d of dias) {
        const c = cap[d + '|' + x.esp]; if (!c) continue;
        const r = tryPlace(o, d, c.desde, c.hasta);
        if (r.ok) { alt = d + ' ' + hmStr(r.start) + '–' + hmStr(r.end); break; }
      }
      x.alternativa = alt;
      x.tratamiento = tratamientoFuera(x, 'capacidad', null, alt);
    }
    const util = Object.entries(cap).map(([k, c]) => { const [fecha, esp] = k.split('|'); return { fecha, esp, cap: c.hh, usado: c.usadoHH, max: c.max, slots: c.slots }; });
    return { prog: prog.sort((a, b) => (a.fecha + a.inicio).localeCompare(b.fecha + b.inicio)), fuera, util };
  }
  function tratamientoFuera(x, tipo, faltas, alt) {
    const alta = /alta/i.test(x.prioridad);
    if (tipo === 'nolista') return (alta ? 'Prioridad alta: gestionar ' + faltas.join(' y ') + ' antes del plazo (' + x.limite + ') y reprogramar en la primera ventana disponible; ' : 'Gestionar ' + faltas.join(' y ') + ' y reprogramar; ') + 'queda en backlog total, no en backlog listo.';
    if (tipo === 'plazo') return 'Renegociar plazo con operaciones o adelantar ventana.';
    if (alt) return (alta ? 'Prioridad alta: ' : '') + 'solicitar a operaciones nueva ventana el ' + alt + ' (dentro del plazo ' + x.limite + ').';
    return (alta ? 'Prioridad alta: escalar a jefatura (horas extra o apoyo contratista) para cumplir el plazo ' + x.limite + '.' : 'Pasa a la semana siguiente.');
  }

  /* ---------------------- Evaluación económica ------------------------ */
  function economic(trat, cohort) {
    const eq = clean(trat.Equipo), modo = clean(trat.Modo_escenario);
    const rows = cohort.filter(r => r.equipo === eq && r.modo === modo);
    const C0 = sum(rows, r => r.ctot), H0 = sum(rows, r => r.dt);
    const rf = num(trat.Reduccion_frecuencia_fraccion), rd = num(trat.Reduccion_detencion_media_fraccion), s = num(trat.Fraccion_detencion_con_perdida_productiva), m = num(trat.Margen_perdido_CLP_por_h), Ct = num(trat.Costo_anual_tratamiento_CLP);
    const H1 = H0 * (1 - rf) * (1 - rd);
    const L0 = C0 + s * H0 * m;
    const L1 = C0 * (1 - rf) + s * H1 * m;
    const B = L0 - L1 - Ct;
    return { equipo: eq, modo, accion: trat.Accion_evaluable, n0: rows.length, C0, H0, rf, rd, s, m, Ct, H1, L0, L1, B, rows };
  }

  global.GA = { parseCSV, toObjects, clean, num, parseDate, fmtDate, monthKey, isDate, normalizeCMMS, processCMMS, controlTable, applyFilter, pilotIndicators, typeMix, monthlyTrend, backlog, isReady, notReadyReasons, byMode, pareto, jackKnife, criticality, freqLevel, riskClass, schedule, economic, sum, round, CMMS_FIELDS };
})(typeof window !== 'undefined' ? window : globalThis);
