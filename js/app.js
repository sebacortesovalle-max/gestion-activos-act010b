/* =========================================================================
   app.js — Interfaz de la plataforma
   ========================================================================= */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (x, d = 0) => (x == null || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const clp = x => (x == null ? '—' : '$' + nf(Math.round(x), 0));
  const pct = (x, d = 2) => (x == null ? '—' : nf(x * 100, d) + ' %');

  const FILES = [
    { key: 'cmms', file: '00_Descarga_CMMS.csv', label: 'Descarga CMMS (historial de OT)', pre: '00' },
    { key: 'maestro', file: '01_Maestro_activos.csv', label: 'Maestro de activos piloto', pre: '01' },
    { key: 'parte', file: '02_Parte_operacion.csv', label: 'Parte de operación mensual', pre: '02' },
    { key: 'fallas', file: '03_Fallas_confirmadas.csv', label: 'Fallas confirmadas', pre: '03' },
    { key: 'cartera', file: '04_Cartera_OT.csv', label: 'Cartera de OT', pre: '04' },
    { key: 'capacidad', file: '05_Capacidad_semanal.csv', label: 'Capacidad semanal', pre: '05' },
    { key: 'trat', file: '06_Tratamientos.csv', label: 'Tratamientos', pre: '06' },
    { key: 'lote', file: '07_Lote_prueba.csv', label: 'Lote de prueba', pre: '07' }
  ];

  const S = { raw: {}, origin: {}, useLote: false, filter: { desde: '2025-01', hasta: '2025-12', area: '', tipoEq: '' }, M: null, Mbase: null, Mlote: null, paretoKey: 'n', jkMode: null, tratIdx: 0, modal: null };

  /* ------------------------------ Carga ------------------------------- */
  async function loadDefaults() {
    for (const f of FILES) {
      try {
        const r = await fetch('data/' + f.file, { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        S.raw[f.key] = GA.parseCSV(await r.text()); S.origin[f.key] = 'Archivo incluido (data/' + f.file + ')';
      } catch (e) { S.raw[f.key] = null; S.origin[f.key] = 'No cargado'; }
    }
  }

  function readUploads(fileList) {
    const jobs = [...fileList].map(file => new Promise(res => {
      const def = FILES.find(f => file.name.startsWith(f.pre)) || FILES.find(f => file.name.toLowerCase().includes(f.key));
      if (!def) return res('No se reconoce ' + file.name + ' (el nombre debe comenzar con 00_…07_)');
      const rd = new FileReader();
      rd.onload = () => { S.raw[def.key] = GA.parseCSV(rd.result); S.origin[def.key] = 'Cargado por el usuario: ' + file.name; res(null); };
      rd.readAsText(file, 'utf-8');
    }));
    Promise.all(jobs).then(errs => { const e = errs.filter(Boolean); if (e.length) alert(e.join('\n')); recompute(); });
  }

  /* ------------------------------ Modelo ------------------------------ */
  function build(useLote) {
    const base = S.raw.cmms ? GA.normalizeCMMS(S.raw.cmms, 'base') : { recs: [], missing: GA.CMMS_FIELDS };
    let recs = base.recs, missingLote = [];
    if (useLote && S.raw.lote) { const l = GA.normalizeCMMS(S.raw.lote, 'lote'); recs = recs.concat(l.recs); missingLote = l.missing; }
    const P = GA.processCMMS(recs);
    const obj = k => (S.raw[k] ? GA.toObjects(S.raw[k]) : []);
    return { P, missing: base.missing, missingLote, maestro: obj('maestro'), parte: obj('parte'), fallas: obj('fallas'), cartera: obj('cartera'), capacidad: obj('capacidad'), trat: obj('trat') };
  }

  function metrics(M) {
    const all = { desde: '', hasta: '', area: '', tipoEq: '' };
    const pil = GA.pilotIndicators(M.maestro, M.parte, M.fallas, M.P.cohort, all).find(p => p.equipo === TEAM.activo) || {};
    const bl = GA.backlog(M.cartera, M.capacidad).rows.find(r => r.esp === 'Mecánica') || {};
    const modes = GA.byMode(M.P.cohort), jk = GA.jackKnife(modes);
    const tr = M.trat.find(t => GA.clean(t.Equipo) === TEAM.activo);
    return {
      filas: M.P.recs.length, duplicados: M.P.recs.filter(r => r.dupExact).length,
      otAceptadas: M.P.recs.filter(r => !r.dupExact).length, avisos: M.P.cohort.length,
      avisosUnicosTot: new Set(M.P.recs.map(r => r.aviso).filter(Boolean)).size,
      candidatos: M.P.recs.filter(r => r.candidato).length, pendientes: M.P.pendientes.length,
      detencion: GA.sum(M.P.cohort, r => r.dt), costo: GA.sum(M.P.cohort, r => r.ctot),
      tipos: M.P.tipos.length, preventivas: M.P.tipos.filter(r => r.tipo === 'Preventivo').length,
      tasa: pil.tasa, disp: pil.disp, backlogMec: bl.semListo, cutX: jk.cutX, cutY: jk.cutY, Q: jk.Q,
      p1: (GA.pareto(modes, 'n')[0] || {}).modo, p2: (GA.pareto(modes, 'D')[0] || {}).modo, p3: (GA.pareto(modes, 'C')[0] || {}).modo,
      fm01: TEAM.plan[0].politica, fm02: TEAM.plan[1].politica,
      bneto: tr ? GA.economic(tr, M.P.cohort).B : null
    };
  }

  function recompute() {
    S.Mbase = build(false);
    S.Mlote = S.raw.lote ? build(true) : null;
    S.M = S.useLote && S.Mlote ? S.Mlote : S.Mbase;
    $('#dsBadge').textContent = S.useLote ? 'Versión: Base + lote 07' : 'Versión: Base (descarga original)';
    $('#dsBadge').classList.toggle('lote', S.useLote);
    fillFilterOptions();
    renderAll();
  }

  /* ------------------------------ Filtros ----------------------------- */
  function fillFilterOptions() {
    const meses = []; for (let m = 1; m <= 12; m++) meses.push('2025-' + String(m).padStart(2, '0'));
    const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`;
    $('#fDesde').innerHTML = meses.map(m => opt(m, m, S.filter.desde)).join('');
    $('#fHasta').innerHTML = meses.map(m => opt(m, m, S.filter.hasta)).join('');
    const areas = [...new Set(S.M.P.recs.map(r => r.area).filter(Boolean))].sort();
    const tipos = [...new Set(S.M.P.recs.map(r => r.tipoEq).filter(Boolean))].sort();
    $('#fArea').innerHTML = opt('', 'Todas', S.filter.area) + areas.map(a => opt(a, a, S.filter.area)).join('');
    $('#fTipo').innerHTML = opt('', 'Todas', S.filter.tipoEq) + tipos.map(a => opt(a, a, S.filter.tipoEq)).join('');
  }
  function filterDesc() {
    const f = S.filter;
    return `Período de creación ${f.desde} a ${f.hasta} · Área: ${f.area || 'todas'} · Familia: ${f.tipoEq || 'todas'} · ${S.useLote ? 'Base + lote' : 'Base'}`;
  }

  /* ----------------------- Trazabilidad (modal) ----------------------- */
  const REC_COLS = [
    ['OT', r => r.ot], ['Aviso', r => r.aviso], ['Origen', r => (r.source === 'lote' ? 'Lote 07' : 'Base') + ' · línea ' + r.line], ['Creación', r => GA.fmtDate(r.fc)], ['Fin', r => GA.fmtDate(r.ff)],
    ['Equipo', r => r.equipo], ['Área', r => r.area], ['Familia', r => r.tipoEq], ['Tipo', r => r.tipo], ['Plan.', r => r.planificado], ['Prioridad', r => r.prioridad],
    ['Modo de falla', r => r.modo], ['Estado', r => r.estado], ['Detención h', r => r.dt, 'n1'], ['Duración h', r => r.dur, 'n1'], ['HH', r => r.hh, 'n1'], ['Costo CLP', r => r.ctot, 'n0'], ['Motivo / marca', r => r.motivo]
  ];
  function openRecords(title, rows, sub, cols) {
    cols = cols || REC_COLS;
    S.modal = { title, rows, cols };
    $('#mTitle').textContent = title;
    $('#mSub').textContent = (sub ? sub + ' · ' : '') + rows.length + ' registro(s)';
    const head = '<tr>' + cols.map(c => `<th class="${c[2] ? 'n' : ''}">${esc(c[0])}</th>`).join('') + '</tr>';
    const body = rows.slice(0, 2000).map(r => '<tr>' + cols.map(c => { const v = c[1](r); return c[2] ? `<td class="n">${nf(v, c[2] === 'n1' ? 1 : c[2] === 'n2' ? 2 : 0)}</td>` : `<td>${esc(v)}</td>`; }).join('') + '</tr>').join('');
    $('#mBody').innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
    $('#modal').hidden = false;
  }
  function downloadModal() {
    if (!S.modal) return;
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [S.modal.cols.map(c => q(c[0])).join(',')].concat(S.modal.rows.map(r => S.modal.cols.map(c => q(c[1](r))).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = S.modal.title.replace(/[^\w\-]+/g, '_') + '.csv'; a.click();
  }
  // Registro de acciones de trazabilidad: cada elemento con data-trace="clave" abre registros
  const TRACE = {};
  let traceId = 0;
  function trace(fn) { const id = 't' + (++traceId); TRACE[id] = fn; return `data-trace="${id}"`; }

  /* ===================== 1. Carga y control ========================== */
  function renderCarga() {
    const M = S.M, P = M.P, ct = GA.controlTable(P);
    const fileRows = FILES.map(f => {
      const r = S.raw[f.key];
      const n = r ? r.rows.length : 0, c = r ? r.header.length : 0;
      let st = r ? '<span class="tag t-ok">OK</span>' : '<span class="tag t-bad">Falta</span>';
      if (f.key === 'cmms' && M.missing.length) st = '<span class="tag t-bad">Faltan columnas: ' + esc(M.missing.join(', ')) + '</span>';
      return `<tr><td><b>${f.file}</b><div class="small muted">${f.label}</div></td><td class="n">${nf(n)}</td><td class="n">${c}</td><td>${st}</td><td class="small">${esc(S.origin[f.key])}</td></tr>`;
    }).join('');

    const motivos = {};
    for (const r of P.recs) { const k = r.motivo.replace(/ \(línea \d+\)/, '').replace(/de la OT \S+/, 'de otra OT'); (motivos[k] = motivos[k] || []).push(r); }
    const motRows = Object.entries(motivos).sort((a, b) => b[1].length - a[1].length).map(([k, rs]) => {
      const cls = /^Admitido/.test(k) ? 't-ok' : /Cierre sin/.test(k) ? 't-warn' : /Duplicado|repetid/.test(k) ? 't-bad' : 't-info';
      return `<tr class="click" ${trace(() => openRecords(k, rs, 'Motivo de tratamiento'))}><td><span class="tag ${cls}">${esc(k)}</span></td><td class="n">${nf(rs.length)}</td><td class="n">${nf(GA.sum(rs, r => r.dt), 1)}</td><td class="n">${clp(GA.sum(rs, r => r.ctot))}</td></tr>`;
    }).join('');

    const ctRows = ct.map(x => {
      const isNum = x.id === 'detencion' || x.id === 'costo';
      const fmtv = v => x.id === 'costo' ? clp(v) : x.id === 'detencion' ? nf(v, 1) : nf(v);
      const recsOrig = { filas: P.recs, otUnicas: P.recs, avisosUnicos: P.recs.filter(r => r.aviso), duplicados: P.recs.filter(r => r.dupExact), finAntes: P.recs.filter(r => r.finAntesInicio), dtMayor: P.recs.filter(r => r.dtMayorDur), sinAvisoModo: P.recs.filter(r => !r.dupExact && r.tipo === 'Correctivo' && (!r.aviso || !r.modo)), sinCierre: P.pendientes, candidatos: P.recs.filter(r => r.candidato), detencion: P.recs.filter(r => r.candidato), costo: P.recs.filter(r => r.candidato) }[x.id];
      const recsTrat = { dtMayor: P.cohort.filter(r => r.dtMayorDur), duplicados: [], finAntes: [], sinAvisoModo: [], sinCierre: [] }[x.id] || P.cohort;
      return `<tr><td>${esc(x.control)}</td><td class="n"><span class="lnk" ${trace(() => openRecords(x.control + ' · original', recsOrig))}>${fmtv(x.orig)}</span></td><td class="n"><span class="lnk" ${trace(() => openRecords(x.control + ' · tratado', recsTrat))}>${fmtv(x.trat)}</span></td><td class="n">${isNum ? (x.id === 'costo' ? clp(x.dif) : nf(x.dif, 1)) : nf(x.dif)}</td><td class="small">${esc(x.desc)}</td></tr>`;
    }).join('');

    const cand = P.recs.filter(r => r.candidato);
    $('#tab-carga').innerHTML = `
    <div class="card"><div class="head"><div><h2>Importación de archivos</h2><div class="muted">Los CSV se leen como texto: OT, Aviso y Equipo se conservan como identificadores (se retira solo el apóstrofo inicial en la copia tratada). Fechas <span class="formula">dd-mm-aaaa hh:mm</span>; números con punto decimal.</div></div>
      <div class="flex"><button class="ghost" id="btnReload">Restaurar archivos incluidos</button></div></div>
      <div class="grid2"><div class="tbl-wrap"><table><thead><tr><th>Archivo</th><th class="n">Filas</th><th class="n">Col.</th><th>Estado</th><th>Origen</th></tr></thead><tbody>${fileRows}</tbody></table></div>
      <div><div class="drop" id="drop"><b>Arrastra aquí uno o varios CSV</b> (00_… a 07_…) para reemplazar los incluidos<br><span class="small">o</span><br><input type="file" id="fileIn" multiple accept=".csv"></div>
      <div class="note small">La plataforma recalcula todo al cargar un archivo, al cambiar un filtro o al activar <b>Incorporar lote de prueba</b> (arriba a la derecha), que agrega <span class="formula">07_Lote_prueba.csv</span> a una copia de la base sin modificar la descarga original.</div></div></div>
    </div>

    <div class="card"><h2>Control de datos (equivalente a la hoja Control_Datos)</h2>
      <div class="muted small">Original = exportación completa (filas 1–8) o candidatos 2025 (filas 9–11). Tratado = cohorte admitida. Diferencia = Tratado − Original. Haz clic en un número para ver los registros.</div>
      <div class="tbl-wrap" style="margin-top:8px"><table><thead><tr><th>Control</th><th class="n">Original</th><th class="n">Tratado</th><th class="n">Diferencia</th><th>Fuente / criterio</th></tr></thead><tbody>${ctRows}</tbody></table></div>
      <div class="note ok small"><b>Conciliación:</b> ${nf(GA.sum(cand, r => r.dt), 1)} h candidatas = ${nf(GA.sum(P.cohort, r => r.dt), 1)} h admitidas + ${nf(GA.sum(P.pendientes, r => r.dt), 1)} h excluidas por cierre · ${clp(GA.sum(cand, r => r.ctot))} = ${clp(GA.sum(P.cohort, r => r.ctot))} + ${clp(GA.sum(P.pendientes, r => r.ctot))}.</div>
    </div>

    <div class="grid2">
      <div class="card"><h3>Registros por motivo de tratamiento o exclusión</h3>
        <div class="tbl-wrap"><table><thead><tr><th>Motivo</th><th class="n">Registros</th><th class="n">Detención h</th><th class="n">Costo</th></tr></thead><tbody>${motRows}</tbody></table></div></div>
      <div class="card"><h3>Reglas de la cohorte (mismo filtro del Excel)</h3>
        <ol class="steps small">
          <li><b>Duplicado exacto</b>: fila con los 25 campos idénticos a otra; se conserva la primera aparición y se excluye la repetición.</li>
          <li><b>Candidato</b>: Aviso informado · Tipo = Correctivo · Planificado = No · creación ≥ 01-01-2025 y &lt; 01-01-2026.</li>
          <li><b>Admitido</b>: candidato con Estado = CERRADA, fecha de fin válida &lt; 01-01-2026 y fin ≥ inicio. Se cuenta un aviso único por fila.</li>
          <li><b>Pendiente</b> (cierre sin acreditar): candidato que no cumple la admisión; se informa aparte y no entra a Pareto ni Jack Knife.</li>
          <li><b>Detención &gt; duración</b>: marca informativa; se conserva la detención registrada.</li>
          <li><b>Resumen por tipo</b>: OT de todos los tipos con Estado = CERRADA, creadas y cerradas en 2025 y fin ≥ inicio.</li>
          <li><b>Indicadores de exposición</b>: población distinta: parte de operación + fallas confirmadas (cuenta aunque la restauración siga pendiente).</li>
        </ol>
        <div class="flex"><input type="text" id="qOT" placeholder="Buscar OT o aviso (ej. 4500731)"><button class="primary" id="btnQ">Rastrear</button></div>
        <div id="qOut" class="small" style="margin-top:8px"></div>
      </div>
    </div>`;

    const drop = $('#drop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readUploads(e.dataTransfer.files); });
    $('#fileIn').addEventListener('change', e => readUploads(e.target.files));
    $('#btnReload').addEventListener('click', async () => { await loadDefaults(); recompute(); });
    const q = () => {
      const v = $('#qOT').value.trim().replace(/'/g, '');
      const hits = S.M.P.recs.filter(r => r.ot === v || r.aviso === v);
      $('#qOut').innerHTML = hits.length ? hits.map(r => `<div class="note"><b>OT ${esc(r.ot)}</b> · aviso ${esc(r.aviso || '—')} · ${esc(r.equipo)} · ${esc(r.tipo)} · ${esc(r.modo || 'sin modo')} · ${esc(r.estado)}<br>Creación ${GA.fmtDate(r.fc)} · inicio ${GA.fmtDate(r.fi)} · fin ${GA.fmtDate(r.ff)} · detención ${nf(r.dt, 1)} h · duración ${nf(r.dur, 1)} h · costo ${clp(r.ctot)}<br><b>Resultado:</b> ${esc(r.motivo)}${r.finAntesInicio ? ' · marca fin &lt; inicio' : ''}${r.dtMayorDur ? ' · marca detención &gt; duración' : ''}<br><span class="muted">Fila original: ${esc(r.raw.join(' | ').slice(0, 300))}…</span></div>`).join('') : 'Sin coincidencias.';
    };
    $('#btnQ').addEventListener('click', q);
    $('#qOT').addEventListener('keydown', e => { if (e.key === 'Enter') q(); });
  }

  /* ========================= 2. Indicadores =========================== */
  function renderIndicadores() {
    const M = S.M, f = S.filter;
    const coh = GA.applyFilter(M.P.cohort, f), pend = GA.applyFilter(M.P.pendientes, f), tipos = GA.applyFilter(M.P.tipos, f);
    const D = GA.sum(coh, r => r.dt), C = GA.sum(coh, r => r.ctot);
    const mix = GA.typeMix(tipos);
    const corr = mix.groups.find(g => g.tipo === 'Correctivo') || { costo: 0, hh: 0 };
    const pil = GA.pilotIndicators(M.maestro, M.parte, M.fallas, M.P.cohort, f);
    const tr = GA.monthlyTrend(coh);
    const bl = GA.backlog(M.cartera, M.capacidad);
    const kpi = (lbl, val, sub, fn) => `<div class="kpi" ${fn ? trace(fn) : ''}><div class="lbl">${lbl}</div><div class="val">${val}</div><div class="sub">${sub}</div></div>`;

    const pilRows = pil.map(p => `<tr class="click" ${trace(() => openFallas(p))}><td><b>${esc(p.equipo)}</b><div class="small muted">${esc(p.tipoEq)} · ${esc(p.area)} · ${esc(p.crit)}</div></td><td class="n">${nf(p.Treq, 1)}</td><td class="n">${nf(p.Tm, 1)}</td><td class="n">${nf(p.Ti, 1)}</td><td class="n">${p.N}${p.sinCierre ? ` <span class="tag t-warn" title="Fallas confirmadas sin cierre al corte (se cuentan)">${p.sinCierre} s/c</span>` : ''}</td><td class="n">${p.tasa == null ? '—' : nf(p.tasa, 4)}</td><td class="n">${p.mtbf == null ? '<span class="tag t-warn">No estimable (N = 0)</span>' : nf(p.mtbf, 2)}</td><td class="n">${pct(p.disp)}</td><td class="n">${p.avisosCohorte}</td><td class="n">${nf(p.dtCohorte, 1)}</td></tr>`).join('');
    const tot = { Treq: GA.sum(pil, p => p.Treq), Tm: GA.sum(pil, p => p.Tm), Ti: GA.sum(pil, p => p.Ti), N: GA.sum(pil, p => p.N) };

    const mixRows = mix.groups.concat([mix.total]).map(g => `<tr class="${g.tipo === 'Total' ? 'tot' : 'click'}" ${g.tipo === 'Total' ? '' : trace(() => openRecords('OT ' + g.tipo + ' creadas y cerradas en 2025', g.rows, filterDesc()))}><td>${esc(g.tipo)}</td><td class="n">${nf(g.n)}</td><td class="n">${nf(g.dt, 1)}</td><td class="n">${nf(g.hh, 1)}</td><td class="n">${pct(g.pHH)}</td><td class="n">${clp(g.costo)}</td><td class="n">${pct(g.pCosto)}</td></tr>`).join('');

    const blRows = bl.rows.concat([bl.total]).map(b => `<tr class="${b.esp === 'Total' ? 'tot' : 'click'}" ${b.esp === 'Total' ? '' : trace(() => openCartera(b))}><td>${esc(b.esp)}</td><td class="n">${nf(b.total)}</td><td class="n">${nf(b.listo)}</td><td class="n">${nf(b.capSem)}</td><td class="n">${nf(b.semTotal, 3)}</td><td class="n">${nf(b.semListo, 3)}</td></tr>`).join('');

    // Interpretación automática de la tendencia
    let interp = 'Sin datos en el filtro.';
    if (tr.length > 1) {
      const maxN = tr.reduce((a, b) => (b.n > a.n ? b : a)), maxD = tr.reduce((a, b) => (b.dt > a.dt ? b : a));
      let best = null;
      for (let i = 1; i < tr.length; i++) { const dN = tr[i].n - tr[i - 1].n, dD = tr[i].dt - tr[i - 1].dt; if (!best || Math.abs(dD) > Math.abs(best.dD)) best = { a: tr[i - 1], b: tr[i], dN, dD }; }
      interp = `El mayor número de avisos ocurre en <b>${maxN.mes}</b> (${maxN.n} avisos; ${nf(maxN.dt, 1)} h), mientras que la mayor detención se registra en <b>${maxD.mes}</b> (${nf(maxD.dt, 1)} h con ${maxD.n} avisos). El cambio mensual más fuerte de detención es de ${best.a.mes} a ${best.b.mes}: ${best.dN >= 0 ? '+' : ''}${best.dN} avisos y ${best.dD >= 0 ? '+' : ''}${nf(best.dD, 1)} h. Si la detención no sigue al número de avisos, el cambio lo explica la severidad media de los modos ocurridos. <b>Dato que ayudaría a explicarlo:</b> las horas de marcha (exposición) de todos los equipos por mes y la detención por modo dentro del mes.`;
    }

    $('#tab-indicadores').innerHTML = `
    <div class="kpis">
      ${kpi('Avisos en la cohorte', nf(coh.length), 'correctivos no planificados cerrados · avisos únicos', () => openRecords('Cohorte de avisos', coh, filterDesc()))}
      ${kpi('Detención correctiva', nf(D, 1) + ' h', 'suma de horas registradas', () => openRecords('Detención correctiva (cohorte)', coh, filterDesc()))}
      ${kpi('Detención media por falla', nf(coh.length ? D / coh.length : null, 4) + ' h', 'h / aviso cerrado que aporta a la suma', () => openRecords('Cohorte de avisos', coh, filterDesc()))}
      ${kpi('Costo directo cohorte', clp(C), 'Costo_total_CLP registrado', () => openRecords('Costo directo (cohorte)', coh, filterDesc()))}
      ${kpi('Costo por falla', clp(coh.length ? C / coh.length : null), 'CLP / aviso cerrado', () => openRecords('Cohorte de avisos', coh, filterDesc()))}
      ${kpi('% del costo que es correctivo', pct(mix.total.costo ? corr.costo / mix.total.costo : null), 'sobre OT de todos los tipos 2025', () => openRecords('OT correctivas en mezcla', corr.rows || [], filterDesc()))}
      ${kpi('Avisos pendientes (aparte)', nf(pend.length), 'cierre sin acreditar al corte', () => openRecords('Avisos pendientes', pend, filterDesc()))}
    </div>

    <div class="card"><div class="head"><div><h2>Indicadores de exposición de los 6 activos piloto</h2><div class="muted small">Población: parte de operación + fallas confirmadas (cuenta la falla aunque su restauración siga pendiente). Período: ${f.desde} a ${f.hasta}. Clic en un equipo para ver sus registros.</div></div>
      <div class="small"><span class="formula">Tasa = 1 000·N / T<sub>marcha</sub></span> <span class="formula">MTBF = T<sub>marcha</sub> / N</span> <span class="formula">A<sub>o</sub> = (T<sub>req</sub> − T<sub>indisp</sub>) / T<sub>req</sub></span></div></div>
      <div class="tbl-wrap"><table><thead><tr><th>Equipo</th><th class="n">T requerido (h)</th><th class="n">T marcha (h)</th><th class="n">T indisp. (h)</th><th class="n">Fallas conf. N</th><th class="n">Fallas / 1 000 h</th><th class="n">MTBF (h)</th><th class="n">Disponibilidad</th><th class="n">Avisos cohorte</th><th class="n">Detención cohorte (h)</th></tr></thead>
      <tbody>${pilRows}<tr class="tot"><td>Total</td><td class="n">${nf(tot.Treq, 1)}</td><td class="n">${nf(tot.Tm, 1)}</td><td class="n">${nf(tot.Ti, 1)}</td><td class="n">${tot.N}</td><td></td><td></td><td></td><td></td><td></td></tr></tbody></table></div>
      <div class="note small"><b>Diferencia de poblaciones:</b> las fallas confirmadas cuentan eventos por fecha de ocurrencia, incluso si su OT no está cerrada al corte; la cohorte del CMMS cuenta avisos correctivos cerrados por fecha de creación y depende de que el aviso esté registrado y cerrado. Por eso N (fallas confirmadas) y los avisos de la cohorte de un mismo equipo pueden diferir. Comparar activos por conteo absoluto sin exposición sesga la lectura hacia los de mayor marcha.</div>
    </div>

    <div class="grid2">
      <div class="card"><h3>Mezcla y costo por tipo de mantenimiento</h3>
        <div class="muted small">OT de todos los tipos con Estado = CERRADA, creadas y cerradas en 2025 (fin ≥ inicio). Cada medida suma solo valores válidos.</div>
        <div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>Tipo</th><th class="n">OT</th><th class="n">Detención h</th><th class="n">HH</th><th class="n">% HH</th><th class="n">Costo</th><th class="n">% costo</th></tr></thead><tbody>${mixRows}</tbody></table></div>
        <div class="note warn small"><b>Exclusiones declaradas:</b> OT abiertas o sin fin válido, creadas o cerradas fuera de 2025, con fin anterior al inicio y duplicados exactos. Las OT predictivas registran Downtime_h = 0 en la fuente.</div>
      </div>
      <div class="card"><h3>Backlog total y listo por especialidad</h3>
        <div class="muted small">Lista = alcance, materiales y permisos en «Sí». Semanas = HH ÷ HH semanales programables de la especialidad (suma de Capacidad_neta_HH, 5–9 ene 2026).</div>
        <div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>Especialidad</th><th class="n">HH pendientes</th><th class="n">HH listas</th><th class="n">HH/semana</th><th class="n">Backlog total (sem)</th><th class="n">Backlog listo (sem)</th></tr></thead><tbody>${blRows}</tbody></table></div>
      </div>
    </div>

    <div class="card"><div class="head"><div><h2>Tendencia mensual de la cohorte · base: mes de creación de la OT</h2><div class="muted small">${esc(filterDesc())}. Clic en una barra para ver los avisos del mes.</div></div></div>
      <div id="chTrend"></div>
      <div class="tbl-wrap" style="margin-top:8px"><table><thead><tr><th>Mes</th>${tr.map(m => `<th class="n">${m.mes.slice(5)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>
        <tr><td>Avisos</td>${tr.map(m => `<td class="n">${m.n}</td>`).join('')}<td class="n"><b>${coh.length}</b></td></tr>
        <tr><td>Detención (h)</td>${tr.map(m => `<td class="n">${nf(m.dt, 1)}</td>`).join('')}<td class="n"><b>${nf(D, 1)}</b></td></tr></tbody></table></div>
      <div class="note small"><b>Interpretación:</b> ${interp}</div>
    </div>`;
    Charts.trend($('#chTrend'), tr, { onClick: m => openRecords('Avisos creados en ' + m.mes, m.rows, filterDesc()) });
  }

  function openFallas(p) {
    const rows = p.fallasRows.map(x => ({ aviso: GA.clean(x.Aviso), ot: GA.clean(x.OT), fecha: x.Fecha_hora_ocurrencia, modo: x.Modo_falla, estado: x.Estado_al_corte, mes: GA.monthKey(GA.parseDate(x.Fecha_hora_ocurrencia)) }));
    openRecords('Fallas confirmadas · ' + p.equipo, rows, 'Población de exposición (03_Fallas_confirmadas) · T marcha = ' + nf(p.Tm, 1) + ' h', [['Aviso', r => r.aviso], ['OT', r => r.ot], ['Ocurrencia', r => r.fecha], ['Mes', r => r.mes], ['Modo de falla', r => r.modo], ['Estado al corte', r => r.estado]]);
  }
  function openCartera(b) {
    openRecords('Cartera de OT · ' + b.esp, b.ots, 'HH semanales programables: ' + b.capSem, [['OT', o => o.OT_simulada], ['Equipo', o => o.Equipo], ['Alcance', o => o.Alcance_preliminar], ['HH', o => o.HH_pendientes], ['Prioridad', o => o.Prioridad_registrada], ['Materiales', o => o.Materiales_listos], ['Permisos', o => o.Permisos_listos], ['Alcance listo', o => o.Alcance_listo], ['¿Lista?', o => (GA.isReady(o) ? 'Sí' : 'No: ' + GA.notReadyReasons(o).join(', '))]]);
  }

  /* ========================= 3. Malos actores ========================= */
  const QCLS = { 'Agudo y crónico': 'q-ac-t', 'Agudo': 'q-a-t', 'Crónico': 'q-c-t', 'Bajo ambos cortes': 'q-b-t' };
  function renderMalos() {
    const M = S.M, f = S.filter;
    const coh = GA.applyFilter(M.P.cohort, f);
    const modes = GA.byMode(coh);
    const pN = GA.pareto(modes, 'n'), pD = GA.pareto(modes, 'D'), pC = GA.pareto(modes, 'C');
    const rk = (p, m) => (p.find(x => x.modo === m) || {}).rank;
    const jk = GA.jackKnife(modes);
    const PK = { n: { p: pN, lbl: 'número de avisos', unit: 'avisos', dec: 0 }, D: { p: pD, lbl: 'horas de detención', unit: 'h', dec: 1 }, C: { p: pC, lbl: 'costo registrado (CLP)', unit: 'CLP', dec: 0 } };
    const cur = PK[S.paretoKey];

    // modos que cambian de posición
    const changes = pN.map(x => ({ modo: x.modo, rn: x.rank, rd: rk(pD, x.modo), rc: rk(pC, x.modo) })).filter(x => Math.max(x.rn, x.rd, x.rc) - Math.min(x.rn, x.rd, x.rc) >= 3 && Math.min(x.rn, x.rd, x.rc) <= 5).slice(0, 6);

    const rankRows = pN.slice(0, 15).map(x => { const j = jk.pts.find(p => p.modo === x.modo); return `<tr class="click" ${trace(() => openRecords('Modo: ' + x.modo, x.ref.rows, filterDesc()))}><td>${esc(x.modo)}</td><td class="n">${x.ref.n} <span class="muted">(${x.rank}°)</span></td><td class="n">${nf(x.ref.D, 1)} <span class="muted">(${rk(pD, x.modo)}°)</span></td><td class="n">${clp(x.ref.C)} <span class="muted">(${rk(pC, x.modo)}°)</span></td><td class="n">${nf(x.ref.D / x.ref.n, 4)}</td><td><span class="tag ${QCLS[j.cuadrante]}">${j.cuadrante}</span></td></tr>`; }).join('');

    const parTable = cur.p.map(x => `<tr class="click" ${trace(() => openRecords('Modo: ' + x.modo, x.ref.rows, filterDesc()))}><td class="n">${x.rank}</td><td>${esc(x.modo)}</td><td class="n">${S.paretoKey === 'C' ? clp(x.valor) : nf(x.valor, cur.dec)}</td><td class="n">${pct(x.pct)}</td><td class="n">${pct(x.acum)}</td></tr>`).join('');

    const jkRows = jk.pts.slice().sort((a, b) => b.x - a.x || b.y - a.y).map(p => `<tr class="click" ${trace(() => { S.jkMode = p.modo; renderMalos(); })}><td>${esc(p.modo)}</td><td class="n">${p.x}</td><td class="n">${nf(p.D, 1)}</td><td class="n">${nf(p.y, 4)}</td><td><span class="tag ${QCLS[p.cuadrante]}">${p.cuadrante}</span>${p.cero ? ' <span class="tag t-warn">D = 0</span>' : ''}</td></tr>`).join('');
    const qCount = q => jk.pts.filter(p => p.cuadrante === q).length;

    // Equipo concentrador del modo seleccionado
    const selMode = S.jkMode && modes.find(m => m.modo === S.jkMode) ? S.jkMode : (pN[0] || {}).modo;
    const selRows = coh.filter(r => r.modo === selMode);
    const byEq = {}; selRows.forEach(r => { (byEq[r.equipo] = byEq[r.equipo] || { eq: r.equipo, area: r.area, tipoEq: r.tipoEq, n: 0, D: 0, C: 0, rows: [] }); const e = byEq[r.equipo]; e.n++; e.D += r.dt || 0; e.C += r.ctot || 0; e.rows.push(r); });
    const eqArr = Object.values(byEq).sort((a, b) => b.n - a.n || b.D - a.D);
    const confByEq = {}; M.fallas.filter(x => GA.clean(x.Modo_falla) === selMode).forEach(x => { confByEq[GA.clean(x.Equipo)] = (confByEq[GA.clean(x.Equipo)] || 0) + 1; });
    const eqRows = eqArr.slice(0, 12).map(e => `<tr class="click" ${trace(() => openRecords(selMode + ' · ' + e.eq, e.rows, filterDesc()))}><td>${esc(e.eq)}${confByEq[e.eq] != null ? ' <span class="tag t-info">piloto</span>' : ''}</td><td class="small">${esc(e.tipoEq)}</td><td class="n">${e.n}</td><td class="n">${nf(e.D, 1)}</td><td class="n">${clp(e.C)}</td><td class="n">${confByEq[e.eq] != null ? confByEq[e.eq] : '—'}</td></tr>`).join('');
    const confRows = Object.entries(confByEq).sort((a, b) => b[1] - a[1]).map(([eq, n]) => `${esc(eq)}: <b>${n}</b>`).join(' · ');

    // Criticidad
    const crit = GA.criticality(M.maestro, M.fallas, M.P.cohort);
    crit.forEach(c => { const pr = {}; c.histRows.forEach(r => { pr[r.prioridad] = (pr[r.prioridad] || 0) + 1; }); c.prioComun = Object.entries(pr).sort((a, b) => b[1] - a[1]).map(x => x[0])[0] || '—'; });
    const rkc = { Bajo: 'rk-b-t', Medio: 'rk-m-t', Alto: 'rk-a-t', 'Crítico': 'rk-c-t' };
    const critRows = crit.slice().sort((a, b) => b.R - a.R).map(c => `<tr class="click" ${trace(() => openRecords('Historial cohorte · ' + c.equipo + ' · ' + c.modo, c.histRows, 'Avisos cerrados 2025 del equipo y modo'))}><td><b>${esc(c.equipo)}</b>${TEAM.fmeca.some(x => x.equipo === c.equipo) ? ' <span class="tag t-info">FMECA</span>' : ''}</td><td>${esc(c.modo)}</td><td class="n">${c.abc}</td><td class="n">${c.nFallas} → F${c.F}</td><td class="n">${c.S}/${c.A}/${c.P}</td><td class="n">${c.Sev}</td><td class="n"><b>${c.R}</b></td><td><span class="tag ${rkc[c.clase]}">${c.clase}</span></td><td>${c.escalar ? '<span class="tag t-bad">Escalar (S o A = 5)</span>' : '<span class="tag t-ok">Revisión habitual</span>'}</td><td class="n">${c.rankModo ? c.rankModo + '° (' + c.nModoCohorte + ')' : '—'}</td><td class="n">${c.nHistEq}</td><td>${esc(c.prioComun)}</td></tr>`).join('');

    $('#tab-malos').innerHTML = `
    <div class="card"><div class="head"><div><h2>Pareto por modo de falla</h2><div class="muted small">Cohorte filtrada: ${coh.length} avisos · ${esc(filterDesc())}. Cada medida se ordena en forma descendente; % acumulado sobre el total. Barras oscuras = modos que acumulan hasta el 80 %.</div></div>
      <div>${Object.entries(PK).map(([k, v]) => `<span class="chip ${k === S.paretoKey ? 'on' : ''}" data-pk="${k}">Por ${v.lbl}</span>`).join('')}
      <span class="chip ${f.tipoEq === 'Bomba centrífuga' ? 'on' : ''}" id="btnBombas">Solo bombas centrífugas</span></div></div>
      <div id="chPareto"></div>
      <div class="grid2" style="margin-top:10px"><div><h3>Pareto por ${cur.lbl}</h3><div class="tbl-wrap" style="max-height:330px"><table><thead><tr><th class="n">#</th><th>Modo</th><th class="n">Valor</th><th class="n">%</th><th class="n">% acum.</th></tr></thead><tbody>${parTable}</tbody></table></div></div>
      <div><h3>Contraste de los tres criterios (posición entre paréntesis)</h3>
      <div class="tbl-wrap" style="max-height:330px"><table><thead><tr><th>Modo</th><th class="n">Avisos</th><th class="n">Detención h</th><th class="n">Costo</th><th class="n">h/aviso</th><th>Cuadrante JK</th></tr></thead><tbody>${rankRows}</tbody></table></div></div></div>
      ${changes.length ? `<div class="note small"><b>Modos que cambian de posición:</b> ${changes.map(c => `${esc(c.modo)} (avisos ${c.rn}° · horas ${c.rd}° · costo ${c.rc}°)`).join('; ')}. <b>Consecuencia:</b> priorizar solo por recurrencia concentra recursos en fallas frecuentes y de reparación rápida, y posterga los modos que generan más pérdida de disponibilidad; la decisión debe considerar la detención y el costo, y leerse con el Jack Knife.</div>` : ''}
    </div>

    <div class="card"><div class="head"><div><h2>Jack Knife (Knights, 2001) · ejes logarítmicos</h2><div class="muted small">X = nᵢ (fallas por modo); Y = Dᵢ/nᵢ (detención media). Cortes: <span class="formula">N/Q = ${jk.N}/${jk.Q} = ${nf(jk.cutX, 4)}</span> y <span class="formula">D/N = ${nf(jk.D, 1)}/${jk.N} = ${nf(jk.cutY, 4)} h</span>. La igualdad pertenece al grupo alto. Clic en un punto para ver qué equipo concentra el modo.</div></div>
      <div class="small">Agudos y crónicos: <b>${qCount('Agudo y crónico')}</b> · Agudos: <b>${qCount('Agudo')}</b> · Crónicos: <b>${qCount('Crónico')}</b> · Bajo ambos: <b>${qCount('Bajo ambos cortes')}</b></div></div>
      <div id="chJK" style="max-width:1050px;margin:0 auto"></div><div class="tbl-wrap" style="max-height:360px;margin-top:10px"><table><thead><tr><th>Modo</th><th class="n">nᵢ</th><th class="n">Dᵢ (h)</th><th class="n">Dᵢ/nᵢ</th><th>Cuadrante</th></tr></thead><tbody>${jkRows}</tbody></table></div>
      <div class="note small"><b>Tratamiento de ceros:</b> Q incluye solo modos con al menos un aviso (nᵢ ≥ 1). Un modo con Dᵢ = 0 no puede ubicarse en escala logarítmica: se mantiene en el cálculo de N, Q y D, se clasifica con Dᵢ/nᵢ = 0 (bajo el corte de detención) y se dibuja en el piso del eje con borde punteado.</div>
    </div>

    <div class="grid2">
      <div class="card"><h3>Equipos que concentran el modo: ${esc(selMode || '—')}</h3>
        <div class="muted small">Cohorte filtrada. La columna «Fallas conf.» viene de 03_Fallas_confirmadas (solo pilotos). Selecciona otro modo con un clic en el Jack Knife.</div>
        <div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>Equipo</th><th>Familia</th><th class="n">Avisos</th><th class="n">Detención h</th><th class="n">Costo</th><th class="n">Fallas conf.</th></tr></thead><tbody>${eqRows || '<tr><td colspan="6">Sin datos</td></tr>'}</tbody></table></div>
        ${confRows ? `<div class="note small"><b>Fallas confirmadas 2025 de «${esc(selMode)}» en pilotos:</b> ${confRows}. Comparar activos con distinta exposición exige normalizar por horas de marcha (fallas / 1 000 h), no por conteo.</div>` : ''}
      </div>
      <div class="card"><h3>Matriz de criticidad de los escenarios del maestro</h3>
        <div class="muted small">Frecuencia = fallas confirmadas del equipo y modo en 2025 (0→1, 1→2, 2→3, 3–4→4, ≥5→5). Severidad = máx(S, A, P). Riesgo = F × Sev: 1–4 bajo, 5–9 medio, 10–15 alto, 16–25 crítico. Si S o A = 5 se escala a revisión técnica.</div>
        <div id="chMatrix" style="margin-top:6px"></div>
      </div>
    </div>
    <div class="card"><h3>Criticidad vs A/B/C y ranking histórico</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Equipo</th><th>Escenario</th><th class="n">A/B/C</th><th class="n">Fallas → F</th><th class="n">S/A/P</th><th class="n">Sev</th><th class="n">Riesgo</th><th>Clase</th><th>Escalamiento</th><th class="n">Rank modo (avisos)</th><th class="n">Avisos hist. eq+modo</th><th>Prioridad más común</th></tr></thead><tbody>${critRows}</tbody></table></div>
      <div class="note small"><b>Lectura:</b> la clase A/B/C del maestro no coincide necesariamente con el riesgo calculado: U-600-P-009 (clase B) llega a riesgo <b>crítico</b> por frecuencia (6 cavitaciones confirmadas), mientras U-100-K-008 (clase A) queda en riesgo alto, pero debe <b>escalarse</b> porque su severidad de seguridad es 5 (liberación de gas con potencial de lesión fatal). La prioridad registrada en el CMMS («más común») tampoco refleja ese riesgo, lo que justifica priorizar con la matriz y no solo con el historial.</div>
    </div>`;

    Charts.pareto($('#chPareto'), cur.p, { ylabel: cur.lbl, unit: cur.unit, dec: cur.dec, onClick: x => openRecords('Modo: ' + x.modo, x.ref.rows, filterDesc()) });
    Charts.jackKnife($('#chJK'), jk, { highlight: selMode, onClick: p => { S.jkMode = p.modo; renderMalos(); } });
    Charts.riskMatrix($('#chMatrix'), crit);
    document.querySelectorAll('[data-pk]').forEach(c => c.addEventListener('click', () => { S.paretoKey = c.dataset.pk; renderMalos(); }));
    $('#btnBombas').addEventListener('click', () => { S.filter.tipoEq = S.filter.tipoEq === 'Bomba centrífuga' ? '' : 'Bomba centrífuga'; fillFilterOptions(); renderAll(); });
  }

  /* ========================= 4. Intervención ========================== */
  function renderIntervencion() {
    const M = S.M;
    const sch = GA.schedule(M.cartera, M.capacidad);
    const bl = GA.backlog(M.cartera, M.capacidad);
    const dias = [...new Set(M.capacidad.map(c => GA.clean(c.Fecha)))].sort();
    const esps = [...new Set(M.capacidad.map(c => GA.clean(c.Especialidad)))];
    if (S.tratIdx >= M.trat.length) S.tratIdx = 0;
    const tr = M.trat[S.tratIdx];
    const ev = tr ? GA.economic(tr, M.P.cohort) : null;
    const crit = GA.criticality(M.maestro, M.fallas, M.P.cohort).find(c => ev && c.equipo === ev.equipo);
    const pil = GA.pilotIndicators(M.maestro, M.parte, M.fallas, M.P.cohort, { desde: '', hasta: '', area: '', tipoEq: '' }).find(p => p.equipo === TEAM.activo) || {};
    const cav = M.fallas.filter(x => GA.clean(x.Equipo) === TEAM.activo && GA.clean(x.Modo_falla) === 'Cavitación').length;

    const fmecaRows = TEAM.fmeca.map(x => `<tr><td><b>${x.id}</b></td><td>${esc(x.equipo)}</td><td>${esc(x.funcion)}</td><td>${esc(x.fallaFuncional)}</td><td>${esc(x.modo)}</td><td>${esc(x.efecto)}</td><td>${esc(x.consecuencia)}</td><td>${esc(x.control)}</td><td class="small">${esc(x.evidencia)}</td></tr>`).join('');
    const route = r => '<div class="route">' + r.pasos.map(([q, a]) => `<span class="step ${/^s[ií]/i.test(a) ? 'si' : 'no'}"><b>${q}</b> ${esc(a)}</span>`).join('<span class="arrow">→</span>') + `<span class="arrow">⇒</span><span class="tag t-info">${esc(r.resultado)}</span></div>`;
    const rcmRows = TEAM.rcm.map(r => `<tr><td><b>${r.id}</b></td><td>${esc(r.modo)}</td><td class="n"><b>${r.hseo}</b></td><td>${esc(r.consecuencia)}</td><td>${route(r)}</td><td class="small">${esc(r.factibilidad)}</td><td class="small">${esc(r.pendiente)}${r.demanda ? '<br><b>Demanda de la protección:</b> ' + esc(r.demanda) : ''}</td></tr>`).join('');
    const planRows = TEAM.plan.map(p => `<tr><td><b>${p.id}</b></td><td>${esc(p.politica)}</td><td class="small">${esc(p.tarea)}</td><td>${esc(p.intervalo)}<div class="small muted">${esc(p.base)}</div></td><td>${esc(p.responsable)}</td><td>${esc(p.recursos)}</td><td class="small">${esc(p.aceptacion)}</td><td class="small">${esc(p.control)}</td><td><span class="tag t-warn">${esc(p.estado)}</span></td></tr>`).join('');

    const progRows = sch.prog.map(p => `<tr><td><b>${p.ot}</b>${p.ot === TEAM.otDetallada.ot ? ' <span class="tag t-info">FM-01</span>' : ''}</td><td>${esc(p.equipo)}</td><td>${esc(p.esp)}</td><td>${p.fecha}</td><td>${p.inicio}–${p.fin}</td><td class="n">${p.tec}</td><td class="n">${p.hh}</td><td>${esc(p.prioridad)}</td><td>${p.limite}</td><td class="small">${esc(p.alcance)}</td></tr>`).join('');
    const fueraRows = sch.fuera.map(p => `<tr><td><b>${p.ot}</b></td><td>${esc(p.equipo)}</td><td>${esc(p.esp)}</td><td>${esc(p.prioridad)}</td><td>${p.fecha} ${p.ventana}</td><td>${p.limite}</td><td class="n">${p.hh}</td><td class="small">${esc(p.restriccion)}</td><td class="small">${esc(p.tratamiento)}</td></tr>`).join('');
    const utilRows = esps.map(e => `<tr><td>${esc(e)}</td>${dias.map(d => { const u = sch.util.find(x => x.fecha === d && x.esp === e); return `<td class="n">${u ? nf(u.usado) + ' / ' + nf(u.cap) : '—'}</td>`; }).join('')}</tr>`).join('');

    const segRows = TEAM.seguimiento.map(s => `<tr><td><b>${esc(s.indicador)}</b></td><td class="n">${s.base === 'disp' ? pct(pil.disp) : s.base === 'ot' ? '0 OT cerradas' : esc(s.base)}</td><td>${esc(s.meta)}</td><td>${esc(s.responsable)}</td><td>${esc(s.plazo)}</td><td>${esc(s.fuente)}</td></tr>`).join('')
      + `<tr><td><b>Fallas por cavitación U-600-P-009</b> <span class="tag t-info">complementario</span></td><td class="n">${cav} fallas / ${nf(pil.Tm, 1)} h = ${nf(pil.Tm ? 1000 * cav / pil.Tm : null, 4)} /1 000 h</td><td>Reducción ≥ 30 % (r<sub>f</sub> del tratamiento)</td><td>Confiabilidad</td><td>12 meses</td><td>Fallas confirmadas + parte</td></tr>`;

    const o = TEAM.otDetallada, ot = M.cartera.find(c => GA.clean(c.OT_simulada) === o.ot) || {};
    const progOT = sch.prog.find(p => p.ot === o.ot);

    $('#tab-intervencion').innerHTML = `
    <div class="note"><b>Trazabilidad:</b> FMECA (ID del modo) → Decisión RCM II (ruta H/S/E/O) → Plan (tarea o acción) → OT ${o.ot} → Programa semanal → Seguimiento. Activo piloto analizado: <b>${TEAM.activo}</b> (riesgo ${crit && crit.equipo === TEAM.activo ? crit.R + ' · ' + crit.clase : 'crítico'}; Pareto de bombas: cavitación es el modo agudo de mayor detención media).</div>
    <div class="card"><h2>FMECA · ${TEAM.activo}</h2><div class="tbl-wrap"><table><thead><tr><th>ID</th><th>Equipo</th><th>Función / estándar</th><th>Falla funcional</th><th>Modo</th><th>Efecto</th><th>Consecuencia</th><th>Control</th><th>Evidencia / hipótesis</th></tr></thead><tbody>${fmecaRows}</tbody></table></div></div>
    <div class="card"><h2>Hoja de decisión RCM II</h2><div class="muted small">Secuencia del diagrama: H (evidencia) → S (seguridad) → E (ambiente) → O (operación) y luego las preguntas de la rama (1 condición, 2 reacondicionamiento, 3 sustitución, 4 búsqueda/combinación, 5 falla múltiple).</div>
      <div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>ID</th><th>Modo</th><th class="n">H/S/E/O</th><th>Consecuencia</th><th>Ruta y respuestas</th><th>Factibilidad y evidencia</th><th>Dato pendiente</th></tr></thead><tbody>${rcmRows}</tbody></table></div>
      <div class="note small"><b>FM-01</b> llega a la acción por defecto de la rama operacional (O1–O3 negativas): no hay tarea proactiva acreditada porque falta el margen P–F; por eso la decisión es un <b>diagnóstico de succión con evaluación de rediseño</b>, ejecutado con la OT TF-01. <b>FM-02</b> es una función oculta: la búsqueda de fallas (H4) queda condicionada a confirmar la existencia y el setpoint de la alarma; su frecuencia se fijará con la disponibilidad exigida a la protección y su tasa de falla oculta (FFI ≈ 2·(1 − A<sub>req</sub>)·MTBF<sub>prot</sub>), datos aún pendientes.</div>
    </div>
    <div class="card"><h2>Plan de mantenimiento (Plan RCM)</h2><div class="tbl-wrap"><table><thead><tr><th>ID</th><th>Política</th><th>Tarea / acción</th><th>Intervalo o disparador</th><th>Responsable</th><th>Recursos y HH</th><th>Aceptación</th><th>Control / escalamiento</th><th>Estado</th></tr></thead><tbody>${planRows}</tbody></table></div></div>

    <div class="grid2">
      <div class="card ot-card"><h2>${esc(o.titulo)}</h2>
        <dl><dt>Modo FMECA</dt><dd>${o.fm} · Cavitación</dd>
        <dt>Especialidad / técnicos</dt><dd>${esc(ot.Especialidad || '')} · ${esc(ot.Tecnicos_simultaneos || '')} técnicos · ${esc(ot.Duracion_h || '')} h · ${esc(ot.HH_pendientes || '')} HH</dd>
        <dt>Ventana / plazo</dt><dd>${esc(ot.Fecha_ventana || '')} ${esc(ot.Desde || '')}–${esc(ot.Hasta || '')} · límite ${esc(ot.Fecha_limite || '')} · prioridad ${esc(ot.Prioridad_registrada || '')}</dd>
        <dt>Programada</dt><dd>${progOT ? `<span class="tag t-ok">Sí</span> ${progOT.fecha} ${progOT.inicio}–${progOT.fin}` : '<span class="tag t-bad">No</span>'}</dd>
        <dt>Alcance</dt><dd>${esc(o.alcance)}</dd><dt>Competencias</dt><dd>${esc(o.competencias)}</dd><dt>Recursos</dt><dd>${esc(o.recursos)}</dd>
        <dt>Permisos</dt><dd>${esc(o.permisos)}</dd><dt>Criterio de aceptación</dt><dd>${esc(o.aceptacion)}</dd><dt>Acción de ingeniería</dt><dd>${esc(o.ingenieria)}</dd></dl>
      </div>
      <div class="card"><h2>Evaluación económica de un tratamiento</h2>
        <div class="flex"><label class="small muted">Caso de 06_Tratamientos:</label><select id="selTrat">${M.trat.map((t, i) => `<option value="${i}"${i === S.tratIdx ? ' selected' : ''}>${esc(t.Equipo)} · ${esc(t.Modo_escenario)}</option>`).join('')}</select></div>
        ${ev ? `<div class="small muted" style="margin:6px 0">${esc(ev.accion)} · cohorte anual del equipo y modo: <span class="lnk" ${trace(() => openRecords('Cohorte ' + ev.equipo + ' · ' + ev.modo, ev.rows, 'Base de C0 y H0'))}>${ev.n0} avisos</span></div>
        <table><tbody>
          <tr><td>C<sub>0</sub> costo directo anual</td><td class="n">${clp(ev.C0)}</td><td>H<sub>0</sub> detención anual</td><td class="n">${nf(ev.H0, 1)} h</td></tr>
          <tr><td>r<sub>f</sub> / r<sub>d</sub></td><td class="n">${nf(ev.rf, 2)} / ${nf(ev.rd, 2)}</td><td>s / m</td><td class="n">${nf(ev.s, 2)} / ${clp(ev.m)}/h</td></tr>
          <tr><td>H<sub>1</sub> = H<sub>0</sub>(1−r<sub>f</sub>)(1−r<sub>d</sub>)</td><td class="n">${nf(ev.H1, 2)} h</td><td>C<sub>trat</sub></td><td class="n">${clp(ev.Ct)}</td></tr>
          <tr><td>L<sub>0</sub> = C<sub>0</sub> + s·H<sub>0</sub>·m</td><td class="n">${clp(ev.L0)}</td><td>L<sub>1</sub> = C<sub>0</sub>(1−r<sub>f</sub>) + s·H<sub>1</sub>·m</td><td class="n">${clp(ev.L1)}</td></tr>
          <tr class="tot"><td>B<sub>neto</sub> = L<sub>0</sub> − L<sub>1</sub> − C<sub>trat</sub></td><td class="n" colspan="3">${clp(ev.B)} / año <span class="tag ${ev.B >= 0 ? 't-ok' : 't-bad'}">${ev.B >= 0 ? 'Beneficio positivo' : 'No se paga solo con costo y margen'}</span></td></tr>
        </tbody></table>
        <div class="note small"><b>Interpretación:</b> ${ev.B >= 0 ? `El tratamiento recupera su costo anual y deja ${clp(ev.B)} por año` : `La reducción de costo y margen perdido (${clp(ev.L0 - ev.L1)}) no cubre el costo anual (${clp(ev.Ct)})`}. ${crit ? `El escenario tiene riesgo ${crit.R} (${crit.clase})${crit.escalar ? ' y debe escalarse por seguridad/ambiente: la decisión no puede basarse solo en el beneficio económico' : ''}.` : ''} Supuesto: costo directo por evento constante; el margen perdido se agrega por separado del costo de la OT.</div>` : '<p>Sin tratamientos cargados.</p>'}
      </div>
    </div>

    <div class="card"><div class="head"><div><h2>Programa semanal · 5 al 9 de enero de 2026</h2><div class="muted small">Orden: prioridad registrada → fecha límite → OT. Cada OT lista se ubica en su ventana (fecha y horario) dentro del turno, sin superar técnicos simultáneos ni HH netas diarias de su especialidad.</div></div></div>
      <div id="chGantt"></div>
      <div class="grid2" style="margin-top:10px">
        <div><h3>OT programadas (${sch.prog.length} · ${nf(GA.sum(sch.prog, p => p.hh))} HH)</h3><div class="tbl-wrap"><table><thead><tr><th>OT</th><th>Equipo</th><th>Esp.</th><th>Fecha</th><th>Hora</th><th class="n">Téc.</th><th class="n">HH</th><th>Prioridad</th><th>Límite</th><th>Alcance</th></tr></thead><tbody>${progRows}</tbody></table></div></div>
        <div><h3>Uso de HH netas por día (usadas / disponibles)</h3><div class="tbl-wrap"><table><thead><tr><th>Especialidad</th>${dias.map(d => `<th class="n">${d.slice(5)}</th>`).join('')}</tr></thead><tbody>${utilRows}</tbody></table></div>
        <div class="small muted" style="margin-top:6px">Backlog listo: ${bl.rows.map(b => `${esc(b.esp)} ${nf(b.listo)} HH (${nf(b.semListo, 3)} sem)`).join(' · ')}</div></div>
      </div>
      <h3 style="margin-top:12px">OT que quedan fuera, restricción y tratamiento</h3>
      <div class="tbl-wrap"><table><thead><tr><th>OT</th><th>Equipo</th><th>Esp.</th><th>Prioridad</th><th>Ventana</th><th>Límite</th><th class="n">HH</th><th>Restricción</th><th>Tratamiento</th></tr></thead><tbody>${fueraRows}</tbody></table></div>
    </div>

    <div class="card"><h2>Seguimiento de la intervención</h2><div class="tbl-wrap"><table><thead><tr><th>Indicador</th><th class="n">Línea base</th><th>Meta</th><th>Responsable</th><th>Plazo</th><th>Fuente</th></tr></thead><tbody>${segRows}</tbody></table></div></div>`;

    Charts.gantt($('#chGantt'), sch.prog, sch.util, dias, esps);
    const sel = $('#selTrat'); if (sel) sel.addEventListener('change', e => { S.tratIdx = +e.target.value; renderIntervencion(); });
  }

  /* ===================== 5. Validación vs Excel ======================= */
  const TESTS = [
    ['otAceptadas', 'OT aceptadas (sin duplicados exactos)', 'OT', 0, 'n0'],
    ['avisos', 'Avisos cerrados únicos (cohorte)', 'aviso', 0, 'n0'],
    ['detencion', 'Detención cohorte', 'h', 1e-6, 'n1'],
    ['costo', 'Costo cohorte', 'CLP', 0, 'clp'],
    ['tasa', 'Tasa de fallas U-600-P-009', 'fallas/1 000 h', 1e-6, 'n4'],
    ['disp', 'Disponibilidad U-600-P-009', 'fracción', 1e-6, 'n6'],
    ['backlogMec', 'Backlog listo Mecánica', 'semanas', 1e-6, 'n4'],
    ['cutX', 'Corte Jack Knife N/Q', 'avisos/modo', 1e-6, 'n4'],
    ['cutY', 'Corte Jack Knife D/N', 'h/aviso', 1e-6, 'n4'],
    ['p1', 'Primer modo Pareto · avisos', 'modo', 0, 'txt'],
    ['p2', 'Primer modo Pareto · horas', 'modo', 0, 'txt'],
    ['p3', 'Primer modo Pareto · costo', 'modo', 0, 'txt'],
    ['fm01', 'Decisión RCM FM-01', 'política', 0, 'txt'],
    ['fm02', 'Decisión RCM FM-02', 'política', 0, 'txt'],
    ['bneto', 'B neto U-600-P-009 · Cavitación', 'CLP/año', 1e-6, 'clp']
  ];
  function fmtT(v, f) { if (v == null) return '—'; return f === 'txt' ? esc(v) : f === 'clp' ? clp(v) : nf(v, f === 'n0' ? 0 : f === 'n1' ? 1 : f === 'n4' ? 4 : 6); }
  function renderValidacion() {
    const mb = metrics(S.Mbase), ml = S.Mlote ? metrics(S.Mlote) : null;
    const rowsFor = (ver, m, ex) => TESTS.filter(t => ex[t[0]] !== undefined).map(([k, lbl, unit, tol, f]) => {
      const e = ex[k], p = m[k];
      let dif = f === 'txt' ? (e === p ? 0 : 1) : p - e;
      if (f !== 'txt' && Math.abs(dif) < 1e-9) dif = 0;
      const ok = f === 'txt' ? dif === 0 : Math.abs(dif) <= tol + 1e-9;
      return `<tr><td>${lbl}</td><td>${unit}</td><td>${ver}</td><td class="n">${fmtT(e, f)}</td><td class="n">${fmtT(p, f)}</td><td class="n">${f === 'txt' ? dif : nf(dif, f === 'n0' || f === 'clp' ? 0 : 8)}</td><td class="n">${tol}</td><td>${ok ? '<span class="tag t-ok">Coincide</span>' : '<span class="tag t-bad">Revisar</span>'}</td></tr>`;
    }).join('');
    const total = TESTS.filter(t => TEAM.excel.base[t[0]] !== undefined).length + (ml ? TESTS.filter(t => TEAM.excel.lote[t[0]] !== undefined).length : 0);

    const d = (k, dec) => ml ? (ml[k] - mb[k]) : null;
    const eff = ml ? [
      ['Filas importadas', mb.filas, ml.filas, '+4 filas leídas (las 4 del lote)', 'Todas'],
      ['Duplicados exactos detectados', mb.duplicados, ml.duplicados, '+1: la 4.ª fila repite la OT 4509001 en sus 25 campos y se excluye', 'Carga y control'],
      ['OT aceptadas', mb.otAceptadas, ml.otAceptadas, '+3 (correctivo, preventivo y abierta)', 'Historial'],
      ['Avisos únicos en la exportación', mb.avisosUnicosTot, ml.avisosUnicosTot, '+2 (8709001 y 8709002; el duplicado no suma)', 'Historial'],
      ['Candidatos correctivos 2025', mb.candidatos, ml.candidatos, '+2 (cerrado y abierto)', 'Cohorte'],
      ['Avisos pendientes (cierre sin acreditar)', mb.pendientes, ml.pendientes, '+1: aviso 8709002 ABIERTA, sin fin', 'Pendientes (aparte)'],
      ['Avisos en la cohorte', mb.avisos, ml.avisos, '+1: aviso 8709001 cerrado (Cavitación)', 'Pareto / JK'],
      ['Detención cohorte (h)', mb.detencion, ml.detencion, '+6 h', 'Pareto / JK'],
      ['Costo cohorte (CLP)', mb.costo, ml.costo, '+$1.200.000', 'Pareto / JK'],
      ['OT en mezcla por tipo 2025', mb.tipos, ml.tipos, '+2: correctivo cerrado y preventivo cerrado', 'Mezcla y costo'],
      ['OT preventivas en mezcla', mb.preventivas, ml.preventivas, '+1 (OT 4509002, sin aviso, no entra a la cohorte)', 'Mezcla y costo'],
      ['Corte N/Q', mb.cutX, ml.cutX, 'Sube: N +1 y Q igual (Cavitación ya existía)', 'Jack Knife'],
      ['Corte D/N (h)', mb.cutY, ml.cutY, 'Baja levemente: 6 h < media previa', 'Jack Knife'],
      ['Tasa U-600-P-009 (/1 000 h)', mb.tasa, ml.tasa, 'Sin cambio: U-600-P-021 está fuera del parte de los pilotos', 'Exposición'],
      ['Disponibilidad U-600-P-009', mb.disp, ml.disp, 'Sin cambio (parte de operación no incluye al equipo)', 'Exposición'],
      ['Backlog listo Mecánica (sem)', mb.backlogMec, ml.backlogMec, 'Sin cambio: el lote es historial, no cartera', 'Programa'],
      ['B neto U-600-P-009 (CLP)', mb.bneto, ml.bneto, 'Sin cambio: el lote es de otro equipo', 'Evaluación económica']
    ].map(([lbl, b, l, pred, pob]) => { const df = l - b; const isInt = Number.isInteger(b) && Number.isInteger(l); return `<tr><td>${lbl}</td><td class="small">${pob}</td><td class="n">${isInt ? nf(b) : nf(b, 4)}</td><td class="n">${isInt ? nf(l) : nf(l, 4)}</td><td class="n"><b>${df === 0 ? '0' : (df > 0 ? '+' : '') + (isInt ? nf(df) : nf(df, 4))}</b></td><td class="small">${pred}</td></tr>`; }).join('') : '';

    const loteRecs = S.Mlote ? S.Mlote.P.recs.filter(r => r.source === 'lote') : [];
    $('#tab-validacion').innerHTML = `
    <div class="card"><div class="head"><div><h2>Prueba contra Excel</h2><div class="muted small">Mismo filtro (creación 2025, todas las áreas y familias), misma unidad y mismo dato de referencia. Valores Excel tomados de la hoja <b>Validacion_IA</b> de Gestion_Activos_Corregido.xlsx. Se comparan los valores sin formato; los conteos deben coincidir exactamente y los indicadores con tolerancia de redondeo 1·10⁻⁶.</div></div>
      <div class="small"><b>${total}</b> controles</div></div>
      <div class="tbl-wrap"><table><thead><tr><th>Prueba</th><th>Unidad</th><th>Versión / filtro</th><th class="n">Excel</th><th class="n">Plataforma</th><th class="n">Diferencia</th><th class="n">Tolerancia</th><th>Resultado</th></tr></thead>
      <tbody>${rowsFor('Base / 2025', mb, TEAM.excel.base)}${ml ? rowsFor('Con lote / 2025', ml, TEAM.excel.lote) : ''}
      <tr><td>Rutas FM-01 y FM-02</td><td>ruta</td><td>Trazabilidad</td><td class="small" colspan="2">${esc(TEAM.rcm[0].ruta)} / ${esc(TEAM.rcm[1].ruta)}</td><td class="n">0</td><td class="n">0</td><td><span class="tag t-ok">Coincide</span></td></tr></tbody></table></div>
      <div class="note warn small"><b>Diferencia documentada con el informe parcial (no con el Excel):</b> el informe del avance 2 indica detención por tipo de 1.142,0 h (preventivo) y 118,5 h (predictivo). La plataforma obtiene ${nf(GA.typeMix(S.Mbase.P.tipos).groups.find(g => g.tipo === 'Preventivo').dt, 1)} h y ${nf((GA.typeMix(S.Mbase.P.tipos).groups.find(g => g.tipo === 'Predictivo') || { dt: 0 }).dt, 1)} h porque las 301 OT predictivas de la fuente registran Downtime_h = 0, y la hoja Indicadores del Excel no contiene esa columna. También se corrigen las horas requeridas del informe (p. ej. U-300-P-036: 5.840 h según 02_Parte_operacion y el Excel, no 6.552 h).</div>
    </div>

    <div class="card"><div class="head"><div><h2>Actualización con 07_Lote_prueba.csv</h2><div class="muted small">El lote se agrega a una <b>copia</b> de la base (interruptor arriba a la derecha). Los registros corresponden al equipo U-600-P-021, fuera del parte de los seis pilotos.</div></div>
      <button class="primary" id="btnLote">${S.useLote ? 'Volver a la base' : 'Incorporar lote ahora'}</button></div>
      <h3>Predicción por registro</h3>
      <div class="tbl-wrap"><table><thead><tr><th>Fila</th><th>OT</th><th>Aviso</th><th>Caso</th><th>Predicción</th><th>Resultado en la plataforma</th></tr></thead><tbody>
      ${loteRecs.map((r, i) => `<tr><td>${r.line}</td><td>${esc(r.ot)}</td><td>${esc(r.aviso || '—')}</td><td>${['Correctivo cerrado', 'Preventiva', 'Aviso abierto', 'Duplicado exacto'][i] || ''}</td><td class="small">${['Entra a la cohorte: +1 aviso, +6 h, +$1.200.000; también a la mezcla como correctivo', 'Entra a la mezcla por tipo (preventivo); no tiene aviso, no entra a la cohorte', 'Candidato sin cierre al corte: +1 pendiente, se informa aparte; no altera Pareto ni JK', 'Se detecta como duplicado exacto de la fila 2 y se excluye; no suma nada'][i] || ''}</td><td class="small"><b>${esc(r.motivo)}</b>${r.enTipos ? ' · entra a la mezcla 2025' : ''}</td></tr>`).join('')}
      </tbody></table></div>
      ${ml ? `<h3 style="margin-top:12px">Efecto por población (base → con lote)</h3><div class="tbl-wrap"><table><thead><tr><th>Medida</th><th>Población</th><th class="n">Base</th><th class="n">Con lote</th><th class="n">Cambio</th><th>Explicación</th></tr></thead><tbody>${eff}</tbody></table></div>` : '<p>No se cargó 07_Lote_prueba.csv.</p>'}
    </div>`;
    $('#btnLote').addEventListener('click', () => { $('#chkLote').checked = !S.useLote; $('#chkLote').dispatchEvent(new Event('change')); });
  }

  /* ========================== 6. Uso de IA ============================ */
  function renderIA() {
    $('#tab-ia').innerHTML = `
    <div class="card"><h2>Tres interacciones con IA</h2><div class="muted small">Qué se solicitó, qué se recibió, qué se probó y qué decidió el equipo.</div>
      <div class="tbl-wrap" style="margin-top:6px"><table><thead><tr><th>#</th><th>Solicitado</th><th>Recibido</th><th>Probado</th><th>Decisión del equipo</th></tr></thead><tbody>
      ${TEAM.ia.map(x => `<tr><td>${x.n}</td><td>${esc(x.solicitado)}</td><td>${esc(x.recibido)}</td><td>${esc(x.probado)}</td><td>${esc(x.decision)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="grid2">
      <div class="card"><h3>Cómo repetir la demostración</h3><ol class="steps">
        <li>Abrir la plataforma (GitHub Pages o local con <span class="formula">serve.ps1</span>).</li>
        <li><b>Carga y control</b>: revisar 1.587 filas, 327 admitidos, 55 pendientes; rastrear la OT 4500731 (detención &gt; duración).</li>
        <li><b>Indicadores</b>: cambiar el período o la familia; hacer clic en un indicador para ver sus registros.</li>
        <li><b>Malos actores</b>: alternar los tres Pareto, filtrar bombas y leer el Jack Knife; contrastar con la matriz.</li>
        <li><b>Intervención</b>: seguir FM-01 → ruta RCM → TF-01 → programa → seguimiento.</li>
        <li><b>Validación</b>: activar el lote y explicar cada cambio, incluido el duplicado.</li></ol></div>
      <div class="card"><h3>Arquitectura</h3><ul class="small">
        <li><span class="formula">js/core.js</span>: reglas de cálculo puras (lectura CSV, cohorte, indicadores, Pareto, Jack Knife, criticidad, programa, economía).</li>
        <li><span class="formula">js/content.js</span>: decisiones del equipo tomadas del Excel (FMECA, RCM, plan, OT, seguimiento, valores de validación).</li>
        <li><span class="formula">js/charts.js</span>: gráficos SVG propios (Pareto, Jack Knife log-log, tendencia, Gantt, matriz).</li>
        <li><span class="formula">js/app.js</span>: interfaz, filtros, trazabilidad y validación.</li>
        <li><span class="formula">data/</span>: los 8 CSV originales sin modificar.</li></ul></div>
    </div>`;
  }

  /* ------------------------------ Render ------------------------------ */
  function renderAll() {
    for (const k in TRACE) delete TRACE[k];
    $('#fDesc').textContent = filterDesc();
    renderCarga(); renderIndicadores(); renderMalos(); renderIntervencion(); renderValidacion(); renderIA();
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-trace]');
    if (t && TRACE[t.dataset.trace]) TRACE[t.dataset.trace]();
  });
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.id === 'tab-' + b.dataset.tab));
    location.hash = b.dataset.tab;
  });
  const onFilter = () => {
    S.filter = { desde: $('#fDesde').value, hasta: $('#fHasta').value, area: $('#fArea').value, tipoEq: $('#fTipo').value };
    if (S.filter.desde > S.filter.hasta) { S.filter.hasta = S.filter.desde; $('#fHasta').value = S.filter.desde; }
    renderAll();
  };
  ['#fDesde', '#fHasta', '#fArea', '#fTipo'].forEach(s => $(s).addEventListener('change', onFilter));
  $('#fReset').addEventListener('click', () => { S.filter = { desde: '2025-01', hasta: '2025-12', area: '', tipoEq: '' }; fillFilterOptions(); renderAll(); });
  $('#chkLote').addEventListener('change', e => { S.useLote = e.target.checked; recompute(); });
  $('#mClose').addEventListener('click', () => { $('#modal').hidden = true; });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });
  $('#mCsv').addEventListener('click', downloadModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#modal').hidden = true; });

  (async function init() {
    document.querySelector('#tab-carga').innerHTML = '<div class="card">Cargando archivos…</div>';
    await loadDefaults();
    recompute();
    const h = location.hash.slice(1); const b = h && document.querySelector(`#tabs button[data-tab="${h}"]`); if (b) b.click();
  })();
})();
