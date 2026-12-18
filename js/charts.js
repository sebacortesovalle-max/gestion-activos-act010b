/* =========================================================================
   charts.js — Gráficos SVG propios (sin librerías externas)
   ========================================================================= */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (x, d = 1) => Number(x).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtShort = x => Math.abs(x) >= 1e6 ? fmt(x / 1e6, 1) + ' M' : Math.abs(x) >= 1e3 ? fmt(x / 1e3, 0) + ' k' : fmt(x, Number.isInteger(x) ? 0 : 1);

  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  /* Pareto: barras descendentes + % acumulado + línea 80 % */
  function pareto(el, data, opt) {
    const W = 760, H = 340, m = { l: 62, r: 48, t: 18, b: 110 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = niceMax(Math.max(...data.map(d => d.valor), 0));
    const bw = iw / Math.max(data.length, 1);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(opt.title || 'Pareto')}">`;
    for (let k = 0; k <= 4; k++) {
      const y = m.t + ih - ih * k / 4;
      s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y}" y2="${y}" class="grid"/>`;
      s += `<text x="${m.l - 8}" y="${y + 4}" class="tick" text-anchor="end">${fmtShort(max * k / 4)}</text>`;
      s += `<text x="${m.l + iw + 8}" y="${y + 4}" class="tick">${k * 25}%</text>`;
    }
    const y80 = m.t + ih * 0.2;
    s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y80}" y2="${y80}" class="cut"/><text x="${m.l + iw - 4}" y="${y80 - 4}" class="cutlbl" text-anchor="end">80 %</text>`;
    data.forEach((d, i) => {
      const h = ih * d.valor / max, x = m.l + i * bw;
      s += `<rect x="${x + bw * 0.12}" y="${m.t + ih - h}" width="${bw * 0.76}" height="${Math.max(h, 0)}" class="bar ${d.acum - d.pct < 0.8 ? 'vital' : ''}" data-i="${i}"><title>${esc(d.modo)}: ${fmt(d.valor, opt.dec ?? 0)} ${opt.unit || ''} · ${fmt(d.pct * 100, 1)} % · acum. ${fmt(d.acum * 100, 1)} %</title></rect>`;
      if (data.length <= 45) s += `<text transform="translate(${x + bw / 2 + 3},${m.t + ih + 8}) rotate(-55)" class="xlbl" text-anchor="end">${esc(trunc(d.modo, 24))}</text>`;
    });
    const pts = data.map((d, i) => `${m.l + i * bw + bw / 2},${m.t + ih - ih * d.acum}`).join(' ');
    s += `<polyline points="${pts}" class="line"/>`;
    data.forEach((d, i) => { s += `<circle cx="${m.l + i * bw + bw / 2}" cy="${m.t + ih - ih * d.acum}" r="2.6" class="dot"/>`; });
    s += `<text x="14" y="${m.t + ih / 2}" class="axlbl" transform="rotate(-90 14 ${m.t + ih / 2})" text-anchor="middle">${esc(opt.ylabel || '')}</text>`;
    s += '</svg>';
    el.innerHTML = s;
    if (opt.onClick) el.querySelectorAll('rect.bar').forEach(r => r.addEventListener('click', () => opt.onClick(data[+r.dataset.i])));
  }

  /* Jack Knife log-log con cortes y cuadrantes */
  function jackKnife(el, jk, opt) {
    const W = 760, H = 480, m = { l: 66, r: 24, t: 20, b: 52 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const pos = jk.pts.filter(p => p.y > 0);
    const xs = jk.pts.map(p => p.x).concat([jk.cutX]), ys = pos.map(p => p.y).concat([jk.cutY]);
    const x0 = Math.pow(10, Math.floor(Math.log10(Math.min(...xs, 1)))), x1 = Math.pow(10, Math.ceil(Math.log10(Math.max(...xs) * 1.05)));
    let y0 = Math.pow(10, Math.floor(Math.log10(Math.min(...ys)))), y1 = Math.pow(10, Math.ceil(Math.log10(Math.max(...ys) * 1.05)));
    if (y0 === y1) y1 *= 10;
    const X = v => m.l + iw * (Math.log10(v) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0));
    const Y = v => m.t + ih - ih * (Math.log10(Math.max(v, y0)) - Math.log10(y0)) / (Math.log10(y1) - Math.log10(y0));
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Jack Knife">`;
    // cuadrantes
    const cx = X(jk.cutX), cy = Y(jk.cutY);
    s += `<rect x="${cx}" y="${m.t}" width="${m.l + iw - cx}" height="${cy - m.t}" class="q q-ac"/>`;
    s += `<rect x="${m.l}" y="${m.t}" width="${cx - m.l}" height="${cy - m.t}" class="q q-a"/>`;
    s += `<rect x="${cx}" y="${cy}" width="${m.l + iw - cx}" height="${m.t + ih - cy}" class="q q-c"/>`;
    s += `<text x="${m.l + iw - 6}" y="${m.t + 14}" class="qlbl" text-anchor="end">AGUDO Y CRÓNICO</text>`;
    s += `<text x="${m.l + 6}" y="${m.t + 14}" class="qlbl">AGUDO</text>`;
    s += `<text x="${m.l + iw - 6}" y="${m.t + ih - 6}" class="qlbl" text-anchor="end">CRÓNICO</text>`;
    s += `<text x="${m.l + 6}" y="${m.t + ih - 6}" class="qlbl">BAJO AMBOS CORTES</text>`;
    // grilla log
    for (let d = x0; d <= x1; d *= 10) for (const k of [1, 2, 5]) { const v = d * k; if (v > x1) break; s += `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${m.t + ih}" class="grid${k === 1 ? '' : ' minor'}"/><text x="${X(v)}" y="${m.t + ih + 16}" class="tick" text-anchor="middle">${fmt(v, v < 1 ? 1 : 0)}</text>`; }
    for (let d = y0; d <= y1; d *= 10) for (const k of [1, 2, 5]) { const v = d * k; if (v > y1) break; s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" class="grid${k === 1 ? '' : ' minor'}"/><text x="${m.l - 8}" y="${Y(v) + 4}" class="tick" text-anchor="end">${fmt(v, v < 1 ? 1 : 0)}</text>`; }
    s += `<rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" class="frame"/>`;
    // cortes
    s += `<line x1="${cx}" x2="${cx}" y1="${m.t}" y2="${m.t + ih}" class="cut"/><text x="${cx + 4}" y="${m.t + ih - 20}" class="cutlbl">N/Q = ${fmt(jk.cutX, 4)}</text>`;
    s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${cy}" y2="${cy}" class="cut"/><text x="${m.l + 6}" y="${cy - 5}" class="cutlbl">D/N = ${fmt(jk.cutY, 4)} h</text>`;
    // puntos
    const cls = { 'Agudo y crónico': 'p-ac', 'Agudo': 'p-a', 'Crónico': 'p-c', 'Bajo ambos cortes': 'p-b' };
    // Etiquetas: todos si son pocos; si no, agudos/crónicos de mayor peso y el seleccionado
    const topC = jk.pts.filter(p => p.cuadrante === 'Crónico').sort((a, b) => b.x - a.x).slice(0, 5).map(p => p.modo);
    const topA = jk.pts.filter(p => p.cuadrante === 'Agudo').sort((a, b) => b.D - a.D).slice(0, 5).map(p => p.modo);
    const showLbl = p => jk.pts.length <= 12 || p.modo === opt.highlight || p.cuadrante === 'Agudo y crónico' || topC.includes(p.modo) || topA.includes(p.modo);
    jk.pts.forEach((p, i) => {
      const px = X(p.x), py = p.cero ? m.t + ih : Y(p.y);
      s += `<circle cx="${px}" cy="${py}" r="${opt.highlight === p.modo ? 7 : 5}" class="pt ${cls[p.cuadrante]}${p.cero ? ' zero' : ''}${opt.highlight === p.modo ? ' hl' : ''}" data-i="${i}"><title>${esc(p.modo)}\nn = ${p.x} · D = ${fmt(p.D, 1)} h · D/n = ${fmt(p.y, 2)} h\n${p.cuadrante}${p.cero ? ' (detención 0: se dibuja en el piso del eje)' : ''}</title></circle>`;
      if (showLbl(p)) s +=`<text x="${px + 7}" y="${py - 6}" class="plbl">${esc(trunc(p.modo, 26))}</text>`;
    });
    s += `<text x="${m.l + iw / 2}" y="${H - 10}" class="axlbl" text-anchor="middle">Número de fallas por modo, nᵢ (escala log)</text>`;
    s += `<text x="16" y="${m.t + ih / 2}" class="axlbl" transform="rotate(-90 16 ${m.t + ih / 2})" text-anchor="middle">Detención media Dᵢ/nᵢ (h, escala log)</text>`;
    s += '</svg>';
    el.innerHTML = s;
    if (opt.onClick) el.querySelectorAll('circle.pt').forEach(c => c.addEventListener('click', () => opt.onClick(jk.pts[+c.dataset.i])));
  }

  /* Tendencia mensual: barras (avisos) + línea (detención) */
  function trend(el, data, opt) {
    const W = 760, H = 300, m = { l: 52, r: 58, t: 20, b: 40 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const mN = niceMax(Math.max(...data.map(d => d.n), 1)), mD = niceMax(Math.max(...data.map(d => d.dt), 1));
    const bw = iw / Math.max(data.length, 1);
    const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Tendencia mensual">`;
    for (let k = 0; k <= 4; k++) {
      const y = m.t + ih - ih * k / 4;
      s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y}" y2="${y}" class="grid"/><text x="${m.l - 8}" y="${y + 4}" class="tick" text-anchor="end">${fmt(mN * k / 4, 0)}</text><text x="${m.l + iw + 8}" y="${y + 4}" class="tick">${fmt(mD * k / 4, 0)} h</text>`;
    }
    data.forEach((d, i) => {
      const h = ih * d.n / mN, x = m.l + i * bw;
      s += `<rect x="${x + bw * 0.18}" y="${m.t + ih - h}" width="${bw * 0.64}" height="${h}" class="bar" data-i="${i}"><title>${d.mes}: ${d.n} avisos · ${fmt(d.dt, 1)} h</title></rect>`;
      s += `<text x="${x + bw / 2}" y="${m.t + ih - h - 4}" class="vlbl" text-anchor="middle">${d.n}</text>`;
      s += `<text x="${x + bw / 2}" y="${m.t + ih + 16}" class="tick" text-anchor="middle">${MES[+d.mes.slice(5) - 1] || d.mes}</text>`;
    });
    s += `<polyline points="${data.map((d, i) => `${m.l + i * bw + bw / 2},${m.t + ih - ih * d.dt / mD}`).join(' ')}" class="line alt"/>`;
    data.forEach((d, i) => { s += `<circle cx="${m.l + i * bw + bw / 2}" cy="${m.t + ih - ih * d.dt / mD}" r="3" class="dot alt"><title>${fmt(d.dt, 1)} h</title></circle>`; });
    s += `<g class="legend"><rect x="${m.l}" y="${H - 14}" width="10" height="10" class="bar"/><text x="${m.l + 14}" y="${H - 5}" class="tick">Avisos (eje izq.)</text><line x1="${m.l + 130}" x2="${m.l + 150}" y1="${H - 9}" y2="${H - 9}" class="line alt"/><text x="${m.l + 154}" y="${H - 5}" class="tick">Detención h (eje der.)</text></g>`;
    s += '</svg>';
    el.innerHTML = s;
    if (opt && opt.onClick) el.querySelectorAll('rect.bar[data-i]').forEach(r => r.addEventListener('click', () => opt.onClick(data[+r.dataset.i])));
  }

  /* Programa semanal tipo Gantt */
  function gantt(el, prog, util, dias, esps) {
    const W = 1000, rowH = 22, m = { l: 170, r: 10, t: 26, b: 10 };
    const rows = []; dias.forEach(d => esps.forEach(e => rows.push({ d, e })));
    const H = m.t + rows.length * rowH + m.b, iw = W - m.l - m.r;
    const t0 = 8 * 60, t1 = 16 * 60, X = t => m.l + iw * (t - t0) / (t1 - t0);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart gantt" role="img" aria-label="Programa semanal">`;
    for (let h = 8; h <= 16; h++) s += `<line x1="${X(h * 60)}" x2="${X(h * 60)}" y1="${m.t - 4}" y2="${H - m.b}" class="grid"/><text x="${X(h * 60)}" y="${m.t - 10}" class="tick" text-anchor="middle">${String(h).padStart(2, '0')}:00</text>`;
    rows.forEach((r, i) => {
      const y = m.t + i * rowH;
      const u = util.find(x => x.fecha === r.d && x.esp === r.e);
      if (i % esps.length === 0) s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" class="frame"/>`;
      s += `<text x="6" y="${y + 15}" class="tick">${i % esps.length === 0 ? r.d.slice(5) + ' · ' : ''}${esc(r.e)}</text>`;
      if (u) s += `<text x="${m.l - 6}" y="${y + 15}" class="tick" text-anchor="end">${fmt(u.usado, 0)}/${fmt(u.cap, 0)} HH</text>`;
      prog.filter(p => p.fecha === r.d && p.esp === r.e).forEach(p => {
        s += `<rect x="${X(p.startMin)}" y="${y + 3}" width="${X(p.endMin) - X(p.startMin)}" height="${rowH - 6}" rx="4" class="gbar ${/alta/i.test(p.prioridad) ? 'alta' : ''}"><title>${p.ot} · ${p.equipo} · ${p.inicio}–${p.fin} · ${p.tec} téc. · ${p.hh} HH</title></rect>`;
        s += `<text x="${X(p.startMin) + 6}" y="${y + 15}" class="glbl">${p.ot} · ${p.equipo} · ${p.tec} téc.</text>`;
      });
    });
    s += '</svg>';
    el.innerHTML = s;
  }

  /* Matriz de riesgo 5×5 */
  function riskMatrix(el, items) {
    const c = 58, m = { l: 70, t: 14, b: 46 }, W = m.l + 5 * c + 20, H = m.t + 5 * c + m.b;
    const cls = r => (r <= 4 ? 'rk-b' : r <= 9 ? 'rk-m' : r <= 15 ? 'rk-a' : 'rk-c');
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart matrix" role="img" aria-label="Matriz de criticidad">`;
    for (let f = 1; f <= 5; f++) for (let v = 1; v <= 5; v++) {
      const x = m.l + (v - 1) * c, y = m.t + (5 - f) * c;
      s += `<rect x="${x}" y="${y}" width="${c}" height="${c}" class="${cls(f * v)}"/><text x="${x + c - 5}" y="${y + 13}" class="tick" text-anchor="end">${f * v}</text>`;
      const here = items.filter(it => it.F === f && it.Sev === v);
      here.forEach((it, k) => { s += `<circle cx="${x + 16 + (k % 3) * 14}" cy="${y + c - 14 - Math.floor(k / 3) * 14}" r="6" class="mdot${it.escalar ? ' esc' : ''}"><title>${esc(it.equipo)} · ${esc(it.modo)} · F${f}×S${v} = ${f * v}</title></circle>`; });
    }
    for (let k = 1; k <= 5; k++) { s += `<text x="${m.l - 8}" y="${m.t + (5 - k) * c + c / 2 + 4}" class="tick" text-anchor="end">F${k}</text><text x="${m.l + (k - 1) * c + c / 2}" y="${m.t + 5 * c + 16}" class="tick" text-anchor="middle">S${k}</text>`; }
    s += `<text x="${m.l + 2.5 * c}" y="${H - 6}" class="axlbl" text-anchor="middle">Severidad = máx(S, A, P)</text>`;
    s += `<text x="14" y="${m.t + 2.5 * c}" class="axlbl" transform="rotate(-90 14 ${m.t + 2.5 * c})" text-anchor="middle">Frecuencia</text>`;
    s += '</svg>';
    el.innerHTML = s;
  }

  window.Charts = { pareto, jackKnife, trend, gantt, riskMatrix, fmt };
})();
