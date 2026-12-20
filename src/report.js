// PDF-aruanne: A4, joonis mõõtkavas, kirjanurk igal lehel.
// Põhimõte: programm ei tuleta puuduvaid andmeid – kui väärtust pole, jääb lahter tühjaks.
import { jsPDF } from 'jspdf';
import { hatchPrims, guessHatch } from './hatch.mjs';
import fontReg from './fonts/Inter-400Regular.ttf';
import fontBold from './fonts/Inter-700Bold.ttf';

const FR = 'Inter';
const M_L = 20, M_O = 10;          // vasak veeris (köide) ja muud veerised, mm
const TB_H = 27;                    // kirjanurga kõrgus
const GREY = [110, 116, 112];

const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
function num(v, d = 2) {
  if (!isNum(v)) return '';
  return (+v).toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true }).replace(/ /g, ' ');
}
function numAuto(v) { // sisestatud väärtus nii nagu see on (ilma ümardamata), koma kümnendmärgiks
  if (!isNum(v)) return '';
  const s = String(Number((+v).toPrecision(6)));
  if (/e/i.test(s)) return (+v).toLocaleString(LOC(), { useGrouping: true }).replace(/ /g, ' ');
  const [a, b] = s.split('.');
  return (+a).toLocaleString(LOC()).replace(/ /g, ' ') + (b ? (LOC() === 'et-EE' ? ',' : '.') + b : '');
}
const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) return [200, 200, 200]; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const dateEt = d => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

function polyArea(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); }
function interiorPoint(poly) {
  let y0 = Infinity, y1 = -Infinity; for (const p of poly) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  for (const f of [0.5, 0.37, 0.63, 0.21, 0.79]) {
    const y = y0 + (y1 - y0) * f, xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[j], b = poly[i]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort((p, q) => p - q); let best = null, bw = 0;
    for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > bw) { bw = xs[k + 1] - xs[k]; best = [(xs[k] + xs[k + 1]) / 2, y]; }
    if (best) return { p: best, w: bw };
  }
  return { p: poly[0], w: 0 };
}

// Kas detail mahub A4 lehele antud mõõtkavas (püst- või rõhtpaigutus)?
// Tõlge: aruande tekstid tõlgitakse UI keelde (window.I18N); Eesti vorm jääb alati eesti keelde.
let NOTR = false;
const TR = s => (NOTR || !(typeof window !== 'undefined' && window.I18N)) ? s : window.I18N.tr(s);
const LOC = () => (NOTR || !(typeof window !== 'undefined' && window.I18N)) ? 'et-EE' : window.I18N.locale;
export function fits(m, scale) {
  let b = [Infinity, Infinity, -Infinity, -Infinity];
  const add = p => { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); };
  m.shapes.forEach(s => s.pts.forEach(add)); m.bcLines.forEach(l => { add(l.a); add(l.b); }); (m.vbs || []).forEach(v => v.pts.forEach(add));
  (m.dims || []).forEach(dd => { dd.pts.forEach(add); add(dd.dir === 'h' ? [dd.pts[0][0], dd.off] : [dd.off, dd.pts[0][1]]); });
  if (!isFinite(b[0])) return true;
  const pad = 12 * scale, mw = (b[2] - b[0] + 2 * pad) / scale, mh = (b[3] - b[1] + 2 * pad) / scale;
  const legH = Math.ceil((new Set(m.shapes.map(s => s.mat)).size + m.bcs.length) / 2) * 4.6 + 8;
  return [[210, 297], [297, 210]].some(([W, H]) => mw <= W - M_L - M_O - 10 && mh <= H - 2 * M_O - TB_H - 22 - legH);
}

export function build(opt) {
  const { info = {}, app, date = new Date(), scale = 10, details, stdVersion } = opt;
  let doc = null; const pages = [];

  // ---------- lehed ja abifunktsioonid ----------
  function newPage(orient, meta) {
    if (!doc) {
      doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: orient, compress: true });
      doc.addFileToVFS('Inter-Regular.ttf', fontReg); doc.addFont('Inter-Regular.ttf', FR, 'normal');
      doc.addFileToVFS('Inter-Bold.ttf', fontBold); doc.addFont('Inter-Bold.ttf', FR, 'bold');
      doc.setProperties({ title: TR(`${info.name || 'IsoFlux2D'} – aruanne`), author: info.author || '', creator: `${app.name} ${app.version}` });
    } else doc.addPage('a4', orient);
    const W = orient === 'landscape' ? 297 : 210, H = orient === 'landscape' ? 210 : 297;
    const pg = { W, H, orient, ...meta };
    pages.push(pg);
    doc.setLineWidth(0.35); doc.setDrawColor(0);
    doc.rect(M_L, M_O, W - M_L - M_O, H - 2 * M_O);
    return pg;
  }
  const area = pg => ({ x: M_L + 5, y: M_O + 5, w: pg.W - M_L - M_O - 10, bottom: pg.H - M_O - TB_H - 5 });
  function font(size, bold, color = [0, 0, 0]) { doc.setFont(FR, bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color); }
  function text(s, x, y, o = {}) {
    font(o.size || 9, o.bold, o.color);
    s = Array.isArray(s) ? s.map(TR) : TR(String(s));
    const lines = Array.isArray(s) ? s : o.maxW ? doc.splitTextToSize(String(s), o.maxW) : String(s).split('\n');
    doc.text(lines, x, y, { align: o.align || 'left', baseline: o.baseline || 'alphabetic', lineHeightFactor: 1.25 });
    return lines.length * (o.size || 9) * 0.3528 * 1.25;
  }
  function heading(pg, title, sub) {
    const a = area(pg);
    text(title, a.x, a.y + 4, { size: 13, bold: true });
    if (sub) text(sub, a.x, a.y + 9.5, { size: 8.5, color: GREY });
    return a.y + (sub ? 15 : 10);
  }
  // Tabel lehekülje vahetusega. cols: [{h, w, align}] (w mm; viimane võtab ülejäänu)
  function table(pg, y, cols, rows, o = {}) {
    const a = area(pg); let x0 = a.x; const fs = o.size || 8;
    const total = a.w; const fixed = cols.slice(0, -1).reduce((s, c) => s + c.w, 0);
    const ws = cols.map((c, i) => i === cols.length - 1 ? total - fixed : c.w);
    const pad = 1.4, lh = fs * 0.3528 * 1.25;
    const drawHead = () => {
      font(fs, true); const hl = cols.map((c, i) => doc.splitTextToSize(TR(c.h), ws[i] - 2 * pad));
      const hh = Math.max(...hl.map(l => l.length)) * lh + 2 * pad;
      doc.setFillColor(236, 240, 238); doc.rect(x0, y, total, hh, 'F');
      let x = x0; hl.forEach((l, i) => { text(l, cols[i].align === 'right' ? x + ws[i] - pad : x + pad, y + pad + lh * 0.8, { size: fs, bold: true, align: cols[i].align === 'right' ? 'right' : 'left' }); x += ws[i]; });
      doc.setDrawColor(150); doc.setLineWidth(0.2); doc.line(x0, y + hh, x0 + total, y + hh);
      y += hh;
    };
    drawHead();
    for (const row of rows) {
      font(fs, false);
      const cl = row.map((v, i) => cols[i].swatch || v == null || v === '' ? [] : doc.splitTextToSize(TR(String(v)), ws[i] - 2 * pad));
      const rh = Math.max(1, ...cl.map(l => l.length)) * lh + 2 * pad;
      if (y + rh > a.bottom) { pg = newPage(pg.orient, { ...pg, content: pg.content }); y = area(pg).y + 4; drawHead(); }
      let x = x0;
      cl.forEach((l, i) => {
        const c = cols[i];
        if (c.swatch && row[i] && /^#/.test(row[i])) { doc.setFillColor(...hex(row[i])); doc.setDrawColor(90); doc.rect(x + pad, y + pad, 4, lh * 0.85, 'FD'); }
        else if (l.length) text(l, c.align === 'right' ? x + ws[i] - pad : x + pad, y + pad + lh * 0.8, { size: fs, align: c.align === 'right' ? 'right' : 'left', bold: o.boldFirst && i === 0 });
        x += ws[i];
      });
      doc.setDrawColor(215); doc.setLineWidth(0.15); doc.line(x0, y + rh, x0 + total, y + rh);
      y += rh;
    }
    return { y: y + 4, pg };
  }
  function note(pg, y, s, color = GREY) { const a = area(pg); const h = text(s, a.x, y, { size: 7.5, color, maxW: a.w }); return y + h + 2; }
  function ensure(pg, y, need) { if (y + need > area(pg).bottom) { pg = newPage(pg.orient, { ...pg }); y = area(pg).y + 4; } return { pg, y }; }

  // ---------- kirjanurk ----------
  function titleBlock(pg, i, n) {
    const x0 = M_L, x1 = pg.W - M_O, y1 = pg.H - M_O, y0 = y1 - TB_H, w = x1 - x0, rh = TB_H / 3;
    doc.setLineWidth(0.35); doc.setDrawColor(0); doc.line(x0, y0, x1, y0);
    doc.setLineWidth(0.15);
    const c1 = x0 + w * 0.42, c2 = x0 + w * 0.72, c3 = x0 + w * 0.86;
    doc.line(x0, y0 + rh, x1, y0 + rh); doc.line(x0, y0 + 2 * rh, x1, y0 + 2 * rh);
    doc.line(c1, y0, c1, y1); doc.line(c2, y0, c2, y1); doc.line(c3, y0 + 2 * rh, c3, y1);
    const cell = (lab, val, x, y, cw, bold) => { text(lab, x + 1.5, y + 3, { size: 5.5, color: GREY }); if (val) { val = TR(String(val)); let sz = bold ? 8.5 : 7.5; font(sz, bold); while (sz > 5.5 && doc.getTextWidth(String(val)) > cw - 3) { sz -= 0.5; font(sz, bold); } text(String(val), x + 1.5, y + 7.2, { size: sz, bold }); } };
    cell('Projekti nimi', info.name, x0, y0, c1 - x0, true);
    cell('Projekti aadress', info.address, x0, y0 + rh, c1 - x0);
    cell('Koostaja', info.author, x0, y0 + 2 * rh, c1 - x0);
    cell('Sõlm', pg.detail, c1, y0, c2 - c1, true);
    cell('Lehe sisu', pg.content, c1, y0 + rh, c2 - c1);
    cell('Mõõtkava', pg.scale ? `1:${pg.scale}` : '', c1, y0 + 2 * rh, c2 - c1);
    cell('Programm', `${app.name} ${app.version}`, c2, y0, x1 - c2);
    cell('Eksporditud', dateEt(date), c2, y0 + rh, x1 - c2);
    cell('Formaat', 'A4', c2, y0 + 2 * rh, c3 - c2);
    cell('Leht', `${i}/${n}`, c3, y0 + 2 * rh, x1 - c3, true);
  }

  // ---------- andmete abifunktsioonid ----------
  const usedMats = m => { const ids = new Set(m.shapes.map(s => s.mat)); return m.materials.filter(x => ids.has(x.id)); };
  function psiParts(d) {
    const r = d.result, rows = (d.model.psi || []), f = d.form || {};
    const sumUl = rows.length && rows.every(x => isNum(x.U) && isNum(x.l)) ? rows.reduce((s, x) => s + (+x.U) * (+x.l), 0) : null;
    const A = f.L2DA === undefined ? 0 : f.L2DA, Pp = f.L2DP === undefined ? 0 : f.L2DP;
    const psi = r && isNum(r.L2D) && isNum(sumUl) && isNum(A) && isNum(Pp) ? r.L2D - A - Pp - sumUl : null;
    return { sumUl, A, P: Pp, psi };
  }
  const psiOf = d => psiParts(d).psi;
  const frsiOf = r => r ? (isNum(r.fRsi25) ? r.fRsi25 : r.fRsi) : null;

  // ---------- joonis ----------
  function modelBox(m) {
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = p => { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); };
    m.shapes.forEach(s => s.pts.forEach(add)); m.bcLines.forEach(l => { add(l.a); add(l.b); }); (m.vbs || []).forEach(v => v.pts.forEach(add));
    (m.dims || []).forEach(dd => { dd.pts.forEach(add); add(dd.dir === 'h' ? [dd.pts[0][0], dd.off] : [dd.off, dd.pts[0][1]]); });
    return isFinite(b[0]) ? b : [0, 0, 100, 100];
  }
  // joonistab mudeli kasti da mõõtkavas sc (lõigatud kasti piiridega)
  const sdCell = (d, x) => (d && d.sdMap && d.sdMap[x.id]) || numAuto(x.sd);
  const hatchOf = x => x ? (x.hatch ?? guessHatch(x.name)) : 'none';
  // viirutus: kujundi kontuur lõikeks, primitiivid paberikoordinaatides
  function drawHatch(rings, type, u, X, Y, k, lw = 0.12) {
    if (!type || type === 'none') return;
    const prims = hatchPrims({ pts: rings[0], holes: rings.slice(1) }, type, u); if (!prims.length) return;
    doc.saveGraphicsState();
    const ops = []; for (const ring of rings) { ring.forEach((p, i) => ops.push({ op: i ? 'l' : 'm', c: [X(p[0]), Y(p[1])] })); ops.push({ op: 'h', c: [] }); }
    doc.path(ops); doc.clipEvenOdd(); doc.discardPath();
    doc.setDrawColor(35); doc.setFillColor(35); doc.setLineWidth(lw);
    for (const q of prims) {
      if (q.l) doc.line(X(q.l[0]), Y(q.l[1]), X(q.l[2]), Y(q.l[3]));
      else if (q.p) { const o = q.p.map((p, i) => ({ op: i ? 'l' : 'm', c: [X(p[0]), Y(p[1])] })); doc.path(o); doc.stroke(); }
      else if (q.c) doc.circle(X(q.c[0]), Y(q.c[1]), q.c[2] / k, 'S');
      else if (q.d) doc.circle(X(q.d[0]), Y(q.d[1]), Math.max(0.08, q.d[2] / k), 'F');
    }
    doc.restoreGraphicsState();
  }
  function drawModel(m, r, da, sc, mats) {
    const b = modelBox(m), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const X = v => da.x + da.w / 2 + (v - cx) / sc, Y = v => da.y + da.h / 2 - (v - cy) / sc;
    doc.saveGraphicsState();
    doc.rect(da.x, da.y, da.w, da.h, null); doc.clip(); doc.discardPath();
    const matIdx = new Map(mats.map((x, i) => [x.id, i + 1]));
    const matOf = new Map(m.materials.map(x => [x.id, x]));
    doc.setLineWidth(0.18);
    for (const s of m.shapes) {
      const ops = [];
      for (const ring of [s.pts, ...(s.holes || [])]) { ring.forEach((p, i) => ops.push({ op: i ? 'l' : 'm', c: [X(p[0]), Y(p[1])] })); ops.push({ op: 'h', c: [] }); }
      doc.setFillColor(...hex(matOf.get(s.mat)?.color)); doc.setDrawColor(40);
      doc.path(ops); doc.fillStrokeEvenOdd();
      drawHatch([s.pts, ...(s.holes || [])], hatchOf(matOf.get(s.mat)), 2.2 * sc, X, Y, sc);
      doc.setDrawColor(40); doc.setLineWidth(0.18);
    }
    for (const s of m.shapes) {
      const ip = interiorPoint(s.pts), wpap = ip.w / sc;
      const bb = s.pts.reduce((q, p) => [Math.min(q[0], p[1]), Math.max(q[1], p[1])], [Infinity, -Infinity]);
      if (wpap < 5 || (bb[1] - bb[0]) / sc < 4) continue;
      const n = matIdx.get(s.mat); if (!n) continue;
      const px = X(ip.p[0]), py = Y(ip.p[1]);
      doc.setFillColor(255, 255, 255); doc.setDrawColor(40); doc.setLineWidth(0.15); doc.circle(px, py, 1.9, 'FD');
      text(String(n), px, py + 0.75, { size: 5.5, bold: true, align: 'center' });
    }
    const bcOf = new Map(m.bcs.map(x => [x.id, x]));
    doc.setLineCap('round');
    for (const l of m.bcLines) { const bc = bcOf.get(l.bc); doc.setDrawColor(...hex(bc?.color)); doc.setLineWidth(bc && bc.adiabatic ? 0.5 : 0.8); if (bc && bc.adiabatic) doc.setLineDashPattern([0.8, 0.8], 0); doc.line(X(l.a[0]), Y(l.a[1]), X(l.b[0]), Y(l.b[1])); doc.setLineDashPattern([], 0); }
    doc.setLineCap('butt');
    doc.setDrawColor(192, 38, 211); doc.setLineWidth(0.5); doc.setLineDashPattern([1.6, 0.9], 0);
    for (const v of (m.vbs || [])) for (let i = 0; i + 1 < v.pts.length; i++) doc.line(X(v.pts[i][0]), Y(v.pts[i][1]), X(v.pts[i + 1][0]), Y(v.pts[i + 1][1]));
    doc.setLineDashPattern([], 0);
    for (const dd of (m.dims || [])) drawDim(dd, X, Y, sc);
    for (const pr of (m.probes || [])) { const px = X(pr.p[0]), py = Y(pr.p[1]); doc.setDrawColor(0); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.25); doc.circle(px, py, 0.9, 'FD'); doc.line(px - 1.8, py, px - 0.9, py); doc.line(px + 0.9, py, px + 1.8, py); doc.line(px, py - 1.8, px, py - 0.9); doc.line(px, py + 0.9, px, py + 1.8); text(pr.name || '', px + 1.6, py - 1.3, { size: 6, bold: true }); }
    if (r && r.minAt) { const px = X(r.minAt[0]), py = Y(r.minAt[1]); doc.setFillColor(255, 255, 255); doc.setDrawColor(0); doc.setLineWidth(0.3); doc.circle(px, py, 1.3, 'FD'); text(`θsi,min ${num(r.Tsi_min, 1)} °C`, px + 2.2, py - 1.6, { size: 6.5, bold: true }); }
    doc.restoreGraphicsState();
    doc.setDrawColor(180); doc.setLineWidth(0.15); doc.rect(da.x, da.y, da.w, da.h);
  }
  function legend(m, mats, x0, y0, w) {
    let ly = y0; const colW = w / 2; let k = 0;
    text('Tingmärgid', x0, ly, { size: 8, bold: true }); ly += 4.2;
    const items = [...mats.map((x, i) => ({ t: 'm', n: i + 1, c: x.color, h: hatchOf(x), s: `${x.name}${isNum(x.lambda) ? `  (λ ${numAuto(x.lambda)} W/(m·K))` : ''}` })),
      ...m.bcs.filter(x => m.bcLines.some(l => l.bc === x.id)).map(x => ({ t: 'b', c: x.color, ad: x.adiabatic, s: x.adiabatic ? `${x.name} (soojusvoog 0)` : `${x.name}${isNum(x.T) ? `  T ${numAuto(x.T)} °C` : ''}${isNum(x.Rs) ? `, Rs ${numAuto(x.Rs)} m²K/W` : ''}` })),
      ...(m.vbs || []).map(v => ({ t: 'v', s: `${v.name || 'Aurutõke'} (joon)${isNum(v.sd) ? `  sd ${numAuto(v.sd)} m` : ''}` }))];
    for (const it of items) {
      const x = x0 + (k % 2) * colW, y = ly + Math.floor(k / 2) * 4.6;
      if (it.t === 'm') {
        text(String(it.n), x + 1.2, y - 0.3, { size: 6, bold: true, align: 'center' });
        const sx = x + 2.6, sw = 7, R = [[sx, y - 2.9], [sx + sw, y - 2.9], [sx + sw, y + 0.5], [sx, y + 0.5]];
        doc.setFillColor(...hex(it.c)); doc.setDrawColor(60); doc.setLineWidth(0.15); doc.rect(sx, y - 2.9, sw, 3.4, 'F');
        drawHatch([R], it.h, 1.1, v => v, v => v, 1, 0.1);
        doc.setDrawColor(60); doc.setLineWidth(0.15); doc.rect(sx, y - 2.9, sw, 3.4, 'S');
      }
      else if (it.t === 'v') { doc.setDrawColor(192, 38, 211); doc.setLineWidth(0.5); doc.setLineDashPattern([1.6, 0.9], 0); doc.line(x, y - 1.1, x + 5, y - 1.1); doc.setLineDashPattern([], 0); }
      else { doc.setDrawColor(...hex(it.c)); doc.setLineWidth(0.8); if (it.ad) doc.setLineDashPattern([0.8, 0.8], 0); doc.line(x, y - 1.1, x + 5, y - 1.1); doc.setLineDashPattern([], 0); }
      text(it.s, x + (it.t === 'm' ? 11.5 : 7), y, { size: 7, maxW: colW - (it.t === 'm' ? 13.5 : 9) });
      k++;
    }
    return ly + Math.ceil(k / 2) * 4.6;
  }
  const legendH = (m, mats) => Math.ceil((mats.length + m.bcs.filter(x => m.bcLines.some(l => l.bc === x.id)).length + (m.vbs || []).length) / 2) * 4.6 + 8;

  // ---------- leht: joonis ----------
  function drawingPage(d) {
    const m = d.model, mats = usedMats(m), r = d.result;
    const b = modelBox(m);
    const pad = 12 * scale; // 12 mm paberil mõõtude tekstidele
    const mw = (b[2] - b[0] + 2 * pad) / scale, mh = (b[3] - b[1] + 2 * pad) / scale;
    const legH = legendH(m, mats);
    const fits = o => { const W = o === 'landscape' ? 297 : 210, H = o === 'landscape' ? 210 : 297; const aw = W - M_L - M_O - 10, ah = H - 2 * M_O - TB_H - 10 - 12 - legH; return { ok: mw <= aw && mh <= ah, k: Math.min(aw / mw, ah / mh) }; };
    const fp = fits('portrait'), fl = fits('landscape');
    const orient = fp.ok ? 'portrait' : fl.ok ? 'landscape' : (fl.k > fp.k ? 'landscape' : 'portrait');
    const pg = newPage(orient, { detail: d.name, content: 'Detaili joonis', scale });
    const a = area(pg);
    const top = heading(pg, 'Detaili joonis', `Mõõtkava 1:${scale} · mõõdud millimeetrites`);
    const da = { x: a.x, y: top, w: a.w, h: a.bottom - legH - top };
    const clipped = !(orient === 'portrait' ? fp.ok : fl.ok);
    drawModel(m, r, da, scale, mats);
    if (clipped) text(`Joonis ei mahu tervikuna lehele mõõtkavas 1:${scale}; näidatud on keskosa. Vali väiksem mõõtkava, et näha kogu detaili.`, da.x + 2, da.y + 4, { size: 7, color: [200, 40, 40], maxW: da.w - 4 });
    legend(m, mats, a.x, da.y + da.h + 5, da.w);
  }
  function drawDim(d, X, Y, scale) {
    const h = d.dir === 'h';
    const xs = [...new Set(d.pts.map(p => Math.round((h ? p[0] : p[1]) * 1000) / 1000))].sort((p, q) => p - q);
    if (xs.length < 2) return;
    const mean = d.pts.reduce((s, p) => s + (h ? p[1] : p[0]), 0) / d.pts.length, sgn = d.off >= mean ? 1 : -1;
    const P = (u, v) => h ? [X(u), Y(v)] : [X(v), Y(u)];
    const ext = 2 * scale, gap = 1 * scale;
    doc.setDrawColor(0); doc.setLineWidth(0.13);
    const line = (off, pts, withExt) => {
      if (withExt) for (const p of d.pts) { const u = h ? p[0] : p[1], v = h ? p[1] : p[0]; const A = P(u, v + sgn * gap), B = P(u, off + sgn * ext); doc.line(A[0], A[1], B[0], B[1]); }
      const A = P(pts[0] - ext, off), B = P(pts[pts.length - 1] + ext, off); doc.line(A[0], A[1], B[0], B[1]);
      for (const u of pts) { const c = P(u, off); doc.line(c[0] - 0.9, c[1] + 0.9, c[0] + 0.9, c[1] - 0.9); }
      for (let i = 0; i < pts.length - 1; i++) {
        const mm = P((pts[i] + pts[i + 1]) / 2, off), v = pts[i + 1] - pts[i];
        const s = Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : num(v, 1);
        font(6.5, false);
        if (h) doc.text(s, mm[0], mm[1] - 0.8, { align: 'center' });
        else doc.text(s, mm[0] - 0.8, mm[1], { align: 'center', angle: 90 });
      }
    };
    line(d.off, xs, true);
    if (xs.length > 2) line(d.off + sgn * 5 * scale, [xs[0], xs[xs.length - 1]], false);
  }

  // ---------- leht: tulemused ----------
  function probeTable(pg, y, d) {
    const r = d.result, has25 = r && r.T25, hasPhi = r && r.moist;
    const cols = [{ h: 'Punkt', w: 22 }, { h: 'x, mm', w: 20, align: 'right' }, { h: 'y, mm', w: 20, align: 'right' }, { h: 'θ, °C', w: 22, align: 'right' }, { h: 'f, –', w: 18, align: 'right' }];
    if (has25) cols.push({ h: 'θ (Rsi 0,25), °C', w: 30, align: 'right' }); if (hasPhi) cols.push({ h: 'φ, %', w: 18, align: 'right' }); cols.push({ h: '', w: 0 });
    const rows = d.probes.map(v => { const row = [v.name || '', num(v.x, 1), num(v.y, 1), isNum(v.T) ? num(v.T, 2) : '', isNum(v.f) ? num(v.f, 3) : '']; if (has25) row.push(isNum(v.T25) ? num(v.T25, 2) : ''); if (hasPhi) row.push(isNum(v.phi) ? (v.phi >= 1 ? '> 100' : num(v.phi * 100, 0)) : ''); row.push(''); return row; });
    const t = table(pg, y, cols, rows);
    t.y = note(t.pg, t.y, 'θ – temperatuur sisestatud piirtingimustel, f = (θ − θe)/(θi − θe). Tühi lahter: punkt ei asu materjalis või sõlm on arvutamata.');
    return t;
  }
  function resultsPage(d) {
    let pg = newPage('portrait', { detail: d.name, content: 'Arvutustulemused' });
    const a = area(pg), r = d.result, m = d.model;
    let y = heading(pg, 'Arvutustulemused', r ? 'Statsionaarne 2D-soojusjuhtivus, tulemused 1 m sügavuse kohta' : '');
    if (!r) y = note(pg, y, 'Sõlme ei ole arvutatud või mudelit on pärast arvutust muudetud. Tulemuste lahtrid on tühjad.', [200, 40, 40]);
    // väljad
    const figs = [d.fieldT && { f: d.fieldT, t: 'Temperatuuriväli, °C' }, d.fieldPhi && { f: d.fieldPhi, t: 'Suhteline niiskus φ, %' }].filter(Boolean);
    if (figs.length) {
      const gapX = 6, fw = (a.w - gapX * (figs.length - 1)) / figs.length, fhMax = 76;
      let hUsed = 0;
      figs.forEach((F, i) => {
        const ratio = F.f.h / F.f.w; let w = fw, hh = w * ratio; if (hh > fhMax) { hh = fhMax; w = hh / ratio; }
        const x = a.x + i * (fw + gapX) + (fw - w) / 2;
        text(F.t + ' (mõõtkavata)', a.x + i * (fw + gapX), y + 3, { size: 7.5, bold: true });
        doc.addImage(F.f.url, 'PNG', x, y + 5, w, hh, undefined, 'FAST');
        // legend
        const ly = y + 5 + fhMax + 3;
        const st = F.f.stops; const lw = Math.min(fw, 60), lx = a.x + i * (fw + gapX);
        st.forEach((c, j) => { if (j === st.length - 1) return; const n = 12; for (let q = 0; q < n; q++) { const t = q / n; const col = c.map((v, k) => Math.round(v + (st[j + 1][k] - v) * t)); doc.setFillColor(...col); doc.rect(lx + (j + t) * lw / (st.length - 1), ly, lw / (st.length - 1) / n + 0.05, 2.5, 'F'); } });
        text(F.f.min, lx, ly + 5.8, { size: 6.5 }); text(F.f.max, lx + lw, ly + 5.8, { size: 6.5, align: 'right' });
        text(F.f.iso, lx + lw + 3, ly + 2.3, { size: 6.5, color: GREY, maxW: fw - lw - 3 });
        hUsed = Math.max(hUsed, fhMax + 15);
      });
      y += hUsed + 2;
    }
    // põhitulemused
    const psi = psiOf(d), fr = frsiOf(r), mo = r && r.moist;
    const rsiNote = r ? (isNum(r.fRsi25) ? 'sisepinnal Rsi = 0,25 m²K/W (EN ISO 13788)' : 'piirtingimuste Rs väärtustega') : '';
    const rows = [
      ['Soojusvoog sisepinnalt', r ? num(r.Qin, 3) : '', 'W/m', ''],
      ['Lineaarne soojusläbivus L2D', r ? num(r.L2D, 4) : '', 'W/(m·K)', r ? `ΔT = ${num(r.Ti - r.Te, 1)} K` : ''],
      ['Joonsoojusläbivus ψ', isNum(psi) ? num(psi, 3) : '', 'W/(m·K)', isNum(psi) ? 'ψ = L2D − Σ Uj·lj (EN ISO 10211)' : ''],
      ['Sisepinna min temperatuur θsi,min', r ? num(r.Tsi_min, 2) : '', '°C', rsiNote],
      ['Temperatuuritegur fRsi', isNum(fr) ? num(fr, 3) : '', '–', rsiNote],
      ['Siseõhu kastepunkt', mo ? num(mo.Td, 1) : '', '°C', mo ? `siseõhk ${num(r.Ti, 0)} °C, RH ${numAuto(mo.RHi)} %` : ''],
      ['Hallituse piirtemperatuur (φ = 80 %)', mo ? num(mo.T80, 1) : '', '°C', ''],
      ['Suurim suhteline niiskus tarindis', mo ? (mo.maxPhi >= 1 ? '> 100' : num(mo.maxPhi * 100, 0)) : '', '%', ''],
      ['Kondensatsioonitsooni pindala', mo ? num(mo.condA, 1) : '', 'cm²', mo ? 'Glaseri tüüpi statsionaarne kontroll' : '']
    ];
    let t = table(pg, y, [{ h: 'Näitaja', w: 58 }, { h: 'Väärtus', w: 20, align: 'right' }, { h: 'Ühik', w: 17 }, { h: 'Märkus', w: 0 }], rows, { boldFirst: false });
    pg = t.pg; y = t.y;
    if (r && r.moistMissing && r.moistMissing.length) y = note(pg, y, `Niiskusarvutust ei tehtud, andmed puuduvad: ${r.moistMissing.join(', ')}.`, [200, 40, 40]);
    if ((d.probes || []).length) { ({ pg, y } = ensure(pg, y, 20)); text('Huvipunktid', a.x, y + 2, { size: 9, bold: true }); y += 5; t = probeTable(pg, y, d); pg = t.pg; y = t.y; }
    if (mo) {
      const ts = r.Tsi_min;
      const verdict = ts < mo.Td ? 'sisepinnal tekib kondensaat' : ts < mo.T80 ? 'sisepinnal on hallituse oht (φ ≥ 80 %)' : 'sisepinnal kondensaadi ega hallituse ohtu ei ole';
      y = note(pg, y, `Hinnang sisestatud sise- ja välistingimustel: ${verdict}. ${mo.condA > 0 ? 'Tarindi sees esineb kondensatsioonitsoon.' : 'Tarindi sees kondensatsioonitsooni ei teki.'}`, [0, 0, 0]);
    }
    // ψ lähteandmed
    ({ pg, y } = ensure(pg, y, 20));
    text('ψ arvutuse külgnevad tarindid', a.x, y + 2, { size: 9, bold: true }); y += 5;
    t = table(pg, y, [{ h: 'Tarind', w: 80 }, { h: 'U, W/(m²·K)', w: 30, align: 'right' }, { h: 'l, m', w: 30, align: 'right' }, { h: '', w: 0 }],
      (m.psi || []).map(x => [x.name || '', numAuto(x.U), numAuto(x.l), '']));
    pg = t.pg; y = t.y;
    // piirtingimuste kaupa
    ({ pg, y } = ensure(pg, y, 20));
    text('Tulemused piirtingimuste kaupa', a.x, y + 2, { size: 9, bold: true }); y += 5;
    const bcRows = m.bcs.filter(b => m.bcLines.some(l => l.bc === b.id)).map(b => {
      const p = r ? r.perBC.find(x => x.id === b.id) : null;
      return [b.name || '', numAuto(b.T), numAuto(b.Rs), numAuto(b.RH), p ? num(p.len, 3) : '', p ? num(-p.Q, 3) : '', p && isFinite(p.Tsmin) ? num(p.Tsmin, 2) : ''];
    });
    t = table(pg, y, [{ h: 'Piirtingimus', w: 46 }, { h: 'T, °C', w: 17, align: 'right' }, { h: 'Rs, m²K/W', w: 20, align: 'right' }, { h: 'RH, %', w: 16, align: 'right' }, { h: 'Pikkus, m', w: 20, align: 'right' }, { h: 'Q sisse, W/m', w: 24, align: 'right' }, { h: 'θs,min, °C', w: 0, align: 'right' }], bcRows);
    pg = t.pg; y = t.y;
    // arvutuse parameetrid
    ({ pg, y } = ensure(pg, y, 30));
    text('Arvutuse parameetrid', a.x, y + 2, { size: 9, bold: true }); y += 5;
    t = table(pg, y, [{ h: 'Parameeter', w: 68 }, { h: 'Väärtus', w: 0 }], [
      ['Riigiprofiil (standardid ja nõuded)', opt.profile ? opt.profile.name : ''],
      ['Meetod', r ? (r.methodText || '') : ''],
      ['Arvutusvõrk', r ? (r.meshText || '') : ''],
      ['Iteratsioone / energiabilansi viga', r ? `${r.iterations} / ${num(Math.abs(r.balance), 6)} W/m` : ''],
      ['fRsi eraldi arvutus Rsi = 0,25', r ? (isNum(r.fRsi25) ? 'jah' : 'ei') : ''],
      ['Niiskusarvutus', r ? (r.moist ? 'jah, 2D-veeauru difusioon' : 'ei') : ''],
      ['Arvutusest välja jäetud eraldi osad', r && r.droppedArea ? `${num(r.droppedArea / 100, 0)} cm²` : '']
    ]);
    pg = t.pg; y = t.y;
    y = note(pg, y, 'Viited: EN ISO 10211 (soojussillad), EN ISO 6946 (pinnatakistused), EN ISO 13788 (pinnatemperatuur ja niiskus). Tühi lahter tähendab, et andmed puuduvad – programm ei tuleta puuduvaid väärtusi.');
    note(pg, y, 'Arvutus on tehtud programmiga IsoFlux2D (© KRO BILDCONSULT OÜ). Tulemused on ligikaudsed ja põhinevad koostaja sisestatud andmetel ning mudeli lihtsustustel; nende õigsuse kontrollimise ja kasutamise eest vastutab aruande koostaja. Programmi autor ei vastuta tulemuste kasutamisest tuleneva kahju eest.');
  }

  // ---------- leht: lähteandmed ----------
  function inputPage(d) {
    let pg = newPage('portrait', { detail: d.name, content: 'Lähteandmed' });
    const a = area(pg), m = d.model, mats = usedMats(m);
    let y = heading(pg, 'Lähteandmed', 'Materjalide tehnilised andmed ja piirtingimused nii, nagu need on sisestatud');
    text('Materjalid', a.x, y + 2, { size: 9, bold: true }); y += 5;
    let t = table(pg, y, [{ h: 'Nr', w: 9 }, { h: '', w: 8, swatch: true }, { h: 'Materjal', w: 58 }, { h: 'λ, W/(m·K)', w: 21, align: 'right' }, { h: 'μ, –', w: 21, align: 'right' }, { h: 'sd, m', w: 18, align: 'right' }, { h: 'ρ, kg/m³', w: 18, align: 'right' }, { h: 'Allikas', w: 0 }],
      mats.map((x, i) => [String(i + 1), x.color, x.name || '', numAuto(x.lambda), numAuto(x.mu), sdCell(d, x), numAuto(x.rho), x.libId ? (x.libId.startsWith('std.') ? `Standardraamatukogu${stdVersion ? ' ' + stdVersion : ''}` : x.libId.startsWith('imp.') ? 'Imporditud' : 'Kasutaja raamatukogu') : '']));
    pg = t.pg; y = t.y; y = note(pg, y, 'sd = μ · d joonistatud kihi paksuse järgi; kui materjalil on sd eraldi antud (nt kile), kehtib see kihi paksusest sõltumata.');
    if ((m.vbs || []).length) {
      ({ pg, y } = ensure(pg, y, 20));
      text('Aurutõkked (joonena, soojuslikult arvestamata)', a.x, y + 2, { size: 9, bold: true }); y += 5;
      t = table(pg, y, [{ h: 'Nimetus', w: 80 }, { h: 'sd, m', w: 25, align: 'right' }, { h: 'Pikkus joonisel, mm', w: 35, align: 'right' }, { h: '', w: 0 }],
        m.vbs.map(v => [v.name || '', numAuto(v.sd), num(v.pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - v.pts[i - 1][0], p[1] - v.pts[i - 1][1]) : 0, 0), 0), '']));
      pg = t.pg; y = t.y;
    }
    ({ pg, y } = ensure(pg, y, 20));
    text('Piirtingimused', a.x, y + 2, { size: 9, bold: true }); y += 5;
    t = table(pg, y, [{ h: 'Piirtingimus', w: 70 }, { h: 'T, °C', w: 25, align: 'right' }, { h: 'Rs, m²K/W', w: 25, align: 'right' }, { h: 'RH, %', w: 25, align: 'right' }, { h: '', w: 0 }],
      m.bcs.filter(b => m.bcLines.some(l => l.bc === b.id)).map(b => [b.name || '', numAuto(b.T), numAuto(b.Rs), numAuto(b.RH), b.adiabatic ? 'adiabaatne, q = 0' : '']));
    pg = t.pg; y = t.y;
    note(pg, y, 'Tühi lahter tähendab, et väärtust ei ole sisestatud. Programm ei tuleta puuduvaid andmeid (nt sd väärtust μ ja paksuse kaudu). Piiridel, millel piirtingimust ei ole, on soojusvoog null (adiabaatne).');
  }

  // ---------- Eesti vorm: tarindite liitekoha arvutustabel ----------
  function section(pg, y, title, need = 22) { ({ pg, y } = ensure(pg, y, need)); doc.setFillColor(17, 19, 18); doc.rect(area(pg).x, y, area(pg).w, 6, 'F'); text(title, area(pg).x + 2, y + 4.2, { size: 8, bold: true, color: [184, 245, 208] }); return { pg, y: y + 8 }; }
  function estPages(d) {
    const m = d.model, r = d.result, f = d.form || {}, mats = usedMats(m), pp = psiParts(d), fr = frsiOf(r);
    let pg = newPage('portrait', { detail: d.name, content: 'Liitekoha arvutustabel' });
    const a = area(pg);
    let y = heading(pg, 'Tarindite liitekoha arvutustabel', d.name);
    let t = table(pg, y, [{ h: 'Üldandmed', w: 45 }, { h: '', w: 0 }], [
      ['Tarkvara', `${app.name} ${app.version}`], ['Kuupäev', dateEt(date)], ['Autor', info.author || ''],
      ['Projekt', info.name || ''], ['Aadress', info.address || ''], ['Sõlm', d.name || '']]);
    pg = t.pg; y = t.y;
    const lim = isNum(f.limit) ? +f.limit : null;
    const verdict = (v) => !isNum(v) || lim == null ? '' : (v >= lim ? `vastab (≥ ${num(lim, 2)})` : `ei vasta (< ${num(lim, 2)})`);
    ({ pg, y } = section(pg, y, 'PEAMISED ARVUTUSTULEMUSED'));
    t = table(pg, y, [{ h: 'Näitaja', w: 92 }, { h: 'Väärtus', w: 22, align: 'right' }, { h: 'Ühik', w: 18 }, { h: 'Märkus', w: 0 }], [
      ['Tarindite liitekoha joonsoojusläbivus Ψ', isNum(pp.psi) ? num(pp.psi, 3) : '', 'W/(m·K)', f.measure || ''],
      ['Liitekoha sisepinna minimaalne temperatuuriindeks fRsi', isNum(fr) ? num(fr, 3) : '', '–', verdict(fr)]]);
    pg = t.pg; y = note(pg, t.y + 1, 'Eestis on elamute tarindite liitekohtade temperatuuriindeksi piirsuuruseks fRsi ≥ 0,80 ja akende puhul fRsi ≥ 0,70.');
    ({ pg, y } = section(pg, y + 1, 'ARVUTUSULATUST LÄBIV SOOJUSVOOL (arvutusmudelitest, 1 m sügavuse kohta)'));
    t = table(pg, y, [{ h: 'Näitaja', w: 112 }, { h: 'Väärtus', w: 22, align: 'right' }, { h: 'Ühik', w: 0 }], [
      ['Tarindite liitekoha kogu arvutusulatust läbiv soojusvool ΦK', r ? num(r.Qin, 3) : '', 'W/m'],
      ['Avatäidete arvutusulatust läbiv soojusvool ΦA', isNum(f.PhiA) ? num(f.PhiA, 3) : '', 'W/m'],
      ['Pinnasel põranda arvutusulatust läbiv soojusvool ΦP', isNum(f.PhiP) ? num(f.PhiP, 3) : '', 'W/m'],
      ['Sise- ja välistemperatuuri vahe θi − θe', r ? num(r.Ti - r.Te, 1) : '', 'K']]);
    pg = t.pg; y = t.y;
    ({ pg, y } = section(pg, y, 'LIITUVATE TARINDITE SOOJUSLÄBIVUSED JA ARVUTUSULATUS'));
    t = table(pg, y, [{ h: 'Nr', w: 9 }, { h: 'Liituv tarind', w: 62 }, { h: 'Uj, W/(m²·K)', w: 24, align: 'right' }, { h: 'lj, m', w: 18, align: 'right' }, { h: 'Uj·lj, W/(m·K)', w: 26, align: 'right' }, { h: 'Mõõtmise alus', w: 0 }],
      (m.psi || []).map((x, i) => [String(i + 1), x.name || '', numAuto(x.U), numAuto(x.l), isNum(x.U) && isNum(x.l) ? num(x.U * x.l, 4) : '', f.measure || '']));
    pg = t.pg; y = t.y;
    ({ pg, y } = section(pg, y, 'TARINDITE LIITEKOHA JA SELLE OSADE SOOJUSERIKADU'));
    t = table(pg, y, [{ h: 'Näitaja', w: 92 }, { h: 'Väärtus', w: 22, align: 'right' }, { h: 'Ühik', w: 18 }, { h: 'Allikas', w: 0 }], [
      ['Liitekoha kogu arvutusulatuse soojuserikadu L2D', r ? num(r.L2D, 4) : '', 'W/(m·K)', r ? 'arvutusmudel (2D)' : ''],
      ['Avatäi(de)te arvutusulatuse soojuserikadu L2D,A', isNum(pp.A) ? num(pp.A, 4) : '', 'W/(m·K)', f.srcA || ''],
      ['Pinnasel põranda osamudeli soojuserikadu L2D,P', isNum(pp.P) ? num(pp.P, 4) : '', 'W/(m·K)', f.srcP || ''],
      ['Liituvate tarindite soojuserikadu kokku Σ Uj·lj (1D)', isNum(pp.sumUl) ? num(pp.sumUl, 4) : '', 'W/(m·K)', ''],
      ['Joonsoojusläbivus Ψ = L2D − L2D,A − L2D,P − Σ Uj·lj', isNum(pp.psi) ? num(pp.psi, 4) : '', 'W/(m·K)', f.measure || '']]);
    pg = t.pg; y = t.y;
    ({ pg, y } = section(pg, y, 'KÜLMASILLA KRIITILISUSE HINDAMINE'));
    const vbF = isNum(f.vbMin) && r ? (f.vbMin - r.Te) / (r.Ti - r.Te) : null;
    t = table(pg, y, [{ h: 'Näitaja', w: 92 }, { h: 'Väärtus', w: 22, align: 'right' }, { h: 'Ühik', w: 18 }, { h: 'Märkus', w: 0 }], [
      ['Arvutusmudelis eeldatud siseõhu temperatuur θi', r ? num(r.Ti, 1) : '', '°C', ''],
      ['Arvutusmudelis eeldatud välisõhu temperatuur θe', r ? num(r.Te, 1) : '', '°C', ''],
      ['Madalaim sisepinna temperatuur θsi,min', r ? num(r.Tsi_min, 2) : '', '°C', r ? (isNum(r.fRsi25) ? 'Rsi = 0,25 m²K/W' : 'piirtingimuse Rs') : ''],
      ['Sisepinna minimaalne temperatuuriindeks fRsi', isNum(fr) ? num(fr, 3) : '', '–', verdict(fr)],
      ['Madalaim temperatuur eraldi paikneval aurutõkkekihil', isNum(f.vbMin) ? num(f.vbMin, 2) : '', '°C', f.vbName || ''],
      ['Minimaalne temperatuuriindeks aurutõkkekihil', isNum(vbF) ? num(vbF, 3) : '', '–', '']]);
    pg = t.pg; y = t.y;
    if ((d.probes || []).length) { ({ pg, y } = section(pg, y, 'HUVIPUNKTIDE TEMPERATUURID')); t = probeTable(pg, y, d); pg = t.pg; y = t.y; }
    ({ pg, y } = section(pg, y, 'KOMMENTAARID', 24));
    const ch = Math.max(14, text(f.comments || '', a.x + 2, y + 4, { size: 8, maxW: a.w - 4 }) + 4);
    doc.setDrawColor(200); doc.setLineWidth(0.15); doc.rect(a.x, y, a.w, ch);

    // leht 2: joonised
    const pg2 = newPage('portrait', { detail: d.name, content: 'Liitekoha joonis ja temperatuuriväli' });
    const a2 = area(pg2);
    let y2 = heading(pg2, 'Tarindite liitekoha joonis', 'Materjalid numbritega (vt tabel), piirtingimused värviliste joontega');
    const b = modelBox(m), legH = legendH(m, mats);
    const box = { x: a2.x, y: y2, w: a2.w, h: 108 };
    const fitSc = [5, 10, 20, 25, 50, 100, 200, 500].find(sc => (b[2] - b[0] + 24 * sc) / sc <= box.w && (b[3] - b[1] + 24 * sc) / sc <= box.h) || 500;
    pages[pages.length - 1].scale = fitSc;
    drawModel(m, r, box, fitSc, mats);
    text(`Mõõtkava 1:${fitSc}`, box.x + box.w - 2, box.y + 4, { size: 7, align: 'right', color: GREY });
    y2 = legend(m, mats, a2.x, box.y + box.h + 5, a2.w) + 3;
    if (d.fieldT) {
      const F = d.fieldT, fh = Math.max(40, a2.bottom - y2 - 14);
      text('Temperatuuriväli, °C (mõõtkavata)', a2.x, y2 + 3, { size: 8, bold: true });
      const ratio = F.h / F.w; let w = a2.w, hh = w * ratio; if (hh > fh) { hh = fh; w = hh / ratio; }
      doc.addImage(F.url, 'PNG', a2.x + (a2.w - w) / 2, y2 + 5, w, hh, undefined, 'FAST');
      const ly = y2 + 5 + hh + 3, lw = 60, st = F.stops;
      st.forEach((c, j) => { if (j === st.length - 1) return; const n = 12; for (let q = 0; q < n; q++) { const tt = q / n; const col = c.map((v, k) => Math.round(v + (st[j + 1][k] - v) * tt)); doc.setFillColor(...col); doc.rect(a2.x + (j + tt) * lw / (st.length - 1), ly, lw / (st.length - 1) / n + 0.05, 2.5, 'F'); } });
      text(F.min, a2.x, ly + 5.8, { size: 6.5 }); text(F.max, a2.x + lw, ly + 5.8, { size: 6.5, align: 'right' }); text(F.iso, a2.x + lw + 4, ly + 2.3, { size: 6.5, color: GREY, maxW: a2.w - lw - 4 });
    } else note(pg2, y2 + 3, 'Temperatuurivälja ei ole, sest sõlme ei ole arvutatud.', [200, 40, 40]);

    // leht 3: ääretingimused ja materjalid
    let pg3 = newPage('portrait', { detail: d.name, content: 'Ääretingimused ja materjalid' });
    let y3 = heading(pg3, 'Mudelis kirjeldatud ääretingimused ja materjalid', 'Väärtused nii, nagu need on sisestatud; tühi lahter – andmed puuduvad');
    ({ pg: pg3, y: y3 } = section(pg3, y3, 'ÄÄRETINGIMUSED'));
    t = table(pg3, y3, [{ h: 'Nimetus', w: 70 }, { h: 'θ, °C', w: 22, align: 'right' }, { h: 'Rs, m²K/W', w: 26, align: 'right' }, { h: 'RH, %', w: 20, align: 'right' }, { h: '', w: 0 }],
      m.bcs.filter(x => m.bcLines.some(l => l.bc === x.id)).map(x => [x.name || '', numAuto(x.T), numAuto(x.Rs), numAuto(x.RH), x.adiabatic ? 'adiabaatne, q = 0' : '']).concat(r && isNum(r.fRsi25) ? [['fRsi arvutus: sisepind', numAuto(r.Ti), '0,25', '', 'EN ISO 13788']] : []));
    pg3 = t.pg; y3 = t.y;
    ({ pg: pg3, y: y3 } = section(pg3, y3, 'MATERJALID'));
    t = table(pg3, y3, [{ h: 'Nr', w: 9 }, { h: '', w: 8, swatch: true }, { h: 'Materjal', w: 62 }, { h: 'Paksus, mm', w: 20, align: 'right' }, { h: 'λ, W/(m·K)', w: 21, align: 'right' }, { h: 'μ, –', w: 20, align: 'right' }, { h: 'sd, m', w: 0, align: 'right' }],
      mats.map((x, i) => [String(i + 1), x.color, x.name || '', numAuto((f.thick || {})[x.id]), numAuto(x.lambda), numAuto(x.mu), sdCell(d, x)])
        .concat((m.vbs || []).map(v => ['–', '#c026d3', `${v.name || 'Aurutõke'} (joon)`, '', '', '', numAuto(v.sd)])));
    pg3 = t.pg; y3 = t.y; y3 = note(pg3, y3, 'sd = μ · d joonistatud kihi paksuse järgi; kui materjalil on sd eraldi antud (nt kile), kehtib see kihi paksusest sõltumata.');
    note(pg3, y3, r ? `Arvutus: ${r.methodText || ''} (${r.meshText || ''}), energiabilansi viga ${num(Math.abs(r.balance), 6)} W/m. Viited: EN ISO 10211, EN ISO 6946, EN ISO 13788. Arvutus on tehtud programmiga IsoFlux2D (© KRO BILDCONSULT OÜ). Tulemused on ligikaudsed ja põhinevad koostaja sisestatud andmetel ning mudeli lihtsustustel; nende õigsuse kontrollimise ja kasutamise eest vastutab aruande koostaja. Programmi autor ei vastuta tulemuste kasutamisest tuleneva kahju eest.` : 'Arvutus on tehtud programmiga IsoFlux2D (© KRO BILDCONSULT OÜ). Tulemused on ligikaudsed ja põhinevad koostaja sisestatud andmetel ning mudeli lihtsustustel; nende õigsuse kontrollimise ja kasutamise eest vastutab aruande koostaja. Programmi autor ei vastuta tulemuste kasutamisest tuleneva kahju eest.');
  }

  // ---------- leht: kokkuvõte (projekt) ----------
  function summaryPage() {
    const pg = newPage('portrait', { detail: '', content: 'Kokkuvõte' });
    const a = area(pg);
    let y = heading(pg, info.name || 'Projekt', 'Soojussildade ja niiskustehnilise kontrolli aruanne');
    const meta = [['Projekti aadress', info.address || ''], ['Koostaja', info.author || ''], ['Sõlmi', String(details.length)], ['Eksporditud', dateEt(date)]];
    let t = table(pg, y, [{ h: 'Projekti andmed', w: 50 }, { h: '', w: 0 }], meta); y = t.y;
    text('Sõlmede tulemused', a.x, y + 2, { size: 9, bold: true }); y += 5;
    t = table(t.pg, y, [{ h: 'Nr', w: 9 }, { h: 'Sõlm', w: 55 }, { h: 'L2D, W/(m·K)', w: 24, align: 'right' }, { h: 'ψ, W/(m·K)', w: 22, align: 'right' }, { h: 'fRsi', w: 16, align: 'right' }, { h: 'θsi,min, °C', w: 21, align: 'right' }, { h: 'Kondensatsioon', w: 0 }],
      details.map((d, i) => { const r = d.result, psi = psiOf(d), fr = frsiOf(r); return [String(i + 1), d.name || '', r ? num(r.L2D, 4) : '', isNum(psi) ? num(psi, 3) : '', isNum(fr) ? num(fr, 3) : '', r ? num(r.Tsi_min, 2) : '', r && r.moist ? (r.moist.condA > 0 ? 'tarindi sees' : r.Tsi_min < r.moist.Td ? 'sisepinnal' : 'ei') : '']; }));
    note(t.pg, t.y, 'Iga sõlme kohta järgnevad detaili joonis, arvutustulemused ja lähteandmed.');
  }

  NOTR = opt.format === 'est';
  if (opt.format === 'est') { for (const d of details) estPages(d); }
  else {
    if (details.length > 1) summaryPage();
    for (const d of details) { drawingPage(d); resultsPage(d); inputPage(d); }
  }
  pages.forEach((pg, i) => { doc.setPage(i + 1); titleBlock(pg, i + 1, pages.length); });
  return doc.output('arraybuffer');
}

window.Report = { build, fits };
