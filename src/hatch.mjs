// Materjalide viirutused (ehitusjoonise tingmärgid). Geomeetria mm, väljund primitiividena,
// mida joonistab nii lõuend kui PDF (kujundi kontuuriga lõigatuna).
export const HATCHES = [
  ['none', 'Puudub'],
  ['concrete', 'Betoon'],
  ['rc', 'Raudbetoon'],
  ['brick', 'Tellis / müüritis'],
  ['block', 'Plokk (kergbetoon, CMU)'],
  ['batts', 'Mineraalvill (mati)'],
  ['rigid', 'Jäik soojustus (EPS, PIR)'],
  ['woodX', 'Puit – pidev (prus, karkass)'],
  ['woodDiag', 'Puit – katkendlik / kiil'],
  ['woodFinish', 'Puit – viimistlus, laudis'],
  ['plywood', 'Vineer, OSB, plaat'],
  ['gypsum', 'Kips, krohv'],
  ['metal', 'Metall (teras, alumiinium)'],
  ['stone', 'Kivi – viimistlus'],
  ['gravel', 'Kruus, killustik, drenaaž'],
  ['earth', 'Pinnas'],
  ['diag', 'Kaldviirutus'],
  ['cross', 'Ristviirutus'],
];

const KEYS = [
  [/raudbetoon|r\/b|rc\b/i, 'rc'], [/betoon(?!plokk)|tasandus|concrete/i, 'concrete'],
  [/tellis|müüritis|brick|klinker/i, 'brick'], [/plokk|kergbetoon|silikaat|block|cmu|poorbetoon|aeroc/i, 'block'],
  [/mineraal|kivivill|klaasvill|puistevill|vill|batt|tselluvill|puitkiud/i, 'batts'],
  [/kile|membraan|tõke|membrane|foil/i, 'none'],
  [/eps|xps|pir|pur|vahtpol|polüst|polyst|soojustusplaat|rigid/i, 'rigid'],
  [/kips|krohv|gypsum|plaster|pahtel/i, 'gypsum'],
  [/vineer|osb|plywood|tuuletõkkeplaat|plaat/i, 'plywood'],
  [/teras|alumiin|metall|steel|alum|vask|tsink/i, 'metal'],
  [/kruus|killustik|drenaa|gravel/i, 'gravel'], [/pinnas|muld|liiv|savi|earth|soil/i, 'earth'],
  [/kivi|graniit|paas|stone/i, 'stone'], [/voodri|laudis|parkett|põrandalaud/i, 'woodFinish'],
  [/puit|prus|karkass|okaspuu|lehtpuu|liimpuit|wood|timber|lvl/i, 'woodX'],
];
export function guessHatch(name) { for (const [re, h] of KEYS) if (re.test(name || '')) return h; return 'none'; }

// deterministlik pseudojuhuslik arv [0,1)
const rnd = (i, j, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return ((h >>> 0) % 100000) / 100000; };

function bboxOf(pts) { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of pts) { a[0] = Math.min(a[0], p[0]); a[1] = Math.min(a[1], p[1]); a[2] = Math.max(a[2], p[0]); a[3] = Math.max(a[3], p[1]); } return a; }

// paralleelsed jooned nurga ang (rad) all, vahega sp, katavad ristküliku b
function parallel(out, b, ang, sp, off = 0) {
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, R = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + sp;
  const tx = Math.cos(ang), ty = Math.sin(ang), nx = -ty, ny = tx;
  // ankurdus globaalse nullpunkti järgi, et naaberkujundite jooned klapiksid
  const d0 = cx * nx + cy * ny, k0 = Math.ceil((d0 - R - off) / sp), k1 = Math.floor((d0 + R - off) / sp);
  for (let k = k0; k <= k1; k++) { const d = k * sp + off - d0, px = cx + nx * d, py = cy + ny * d; out.push({ l: [px - tx * R, py - ty * R, px + tx * R, py + ty * R] }); }
}

// primitiivid: {l:[x1,y1,x2,y2]} joon, {p:[[x,y],...]} murdjoon, {c:[x,y,r]} ring, {d:[x,y,r]} täidetud täpp
export function hatchPrims(shape, type, u) {
  const out = []; if (!type || type === 'none' || !shape || !shape.pts || shape.pts.length < 3) return out;
  const b = bboxOf(shape.pts), W = b[2] - b[0], H = b[3] - b[1], horiz = W >= H, L = horiz ? W : H, S = horiz ? H : W;
  const Q = Math.PI / 4;
  // kohalik telg: piki pikemat külge
  const along = (s, t) => horiz ? [b[0] + s, b[1] + t] : [b[0] + t, b[1] + s];
  switch (type) {
    case 'diag': case 'brick': parallel(out, b, Q, u); break;
    case 'metal': parallel(out, b, Q, u * 0.4); break;
    case 'cross': case 'block': parallel(out, b, Q, u); parallel(out, b, -Q, u); break;
    case 'rc': parallel(out, b, Q, u * 1.4); // + betooni täpid
    // falls through
    case 'concrete': {
      const g = u * 0.9, i0 = Math.floor(b[0] / g), i1 = Math.ceil(b[2] / g), j0 = Math.floor(b[1] / g), j1 = Math.ceil(b[3] / g);
      if ((i1 - i0) * (j1 - j0) > 40000) break;
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
        const x = (i + rnd(i, j)) * g, y = (j + rnd(i, j, 1)) * g;
        out.push({ d: [x, y, u * 0.035] });
        if (rnd(i, j, 2) < 0.3) { const r = u * (0.1 + 0.1 * rnd(i, j, 3)), a = rnd(i, j, 4) * 6.28; out.push({ p: [0, 1, 2, 3].map(k => [x + r * Math.cos(a + k * 2.094), y + r * Math.sin(a + k * 2.094)]) }); }
      }
      break;
    }
    case 'gypsum': {
      const g = u * 0.55, i0 = Math.floor(b[0] / g), i1 = Math.ceil(b[2] / g), j0 = Math.floor(b[1] / g), j1 = Math.ceil(b[3] / g);
      if ((i1 - i0) * (j1 - j0) > 60000) break;
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) out.push({ d: [(i + rnd(i, j)) * g, (j + rnd(i, j, 1)) * g, u * 0.03] });
      break;
    }
    case 'plywood': {
      const g = u * 0.3, i0 = Math.floor(b[0] / g), i1 = Math.ceil(b[2] / g), j0 = Math.floor(b[1] / g), j1 = Math.ceil(b[3] / g);
      if ((i1 - i0) * (j1 - j0) > 80000) break;
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) out.push({ d: [(i + (j % 2) * 0.5) * g, j * g, u * 0.035] });
      break;
    }
    case 'gravel': {
      const g = u * 1.3, i0 = Math.floor(b[0] / g), i1 = Math.ceil(b[2] / g), j0 = Math.floor(b[1] / g), j1 = Math.ceil(b[3] / g);
      if ((i1 - i0) * (j1 - j0) > 20000) break;
      for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) out.push({ c: [(i + 0.5 + (rnd(i, j) - 0.5) * 0.3) * g, (j + 0.5 + (rnd(i, j, 1) - 0.5) * 0.3) * g, g * (0.28 + 0.14 * rnd(i, j, 2))] });
      break;
    }
    case 'earth': {
      const g = u * 0.8, j0 = Math.floor(b[1] / g), j1 = Math.ceil(b[3] / g), i0 = Math.floor(b[0] / g), i1 = Math.ceil(b[2] / g);
      if ((i1 - i0) * (j1 - j0) > 40000) break;
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const x = (i + (j % 2) * 0.5) * g, y = j * g; out.push({ l: [x, y, x + g * 0.55, y] }); if ((i + j) % 3 === 0) out.push({ l: [x + g * 0.2, y + g * 0.15, x + g * 0.2, y + g * 0.45] }); }
      break;
    }
    case 'stone': { const n = Math.max(1, Math.round(S / (u * 1.5))); for (let k = 1; k < n + 1; k++) { const t = S * k / (n + 1), a = along(0, t), c = along(L, t); out.push({ l: [a[0], a[1], c[0], c[1]] }); } break; }
    case 'rigid': {
      const st = Math.max(u * 0.7, Math.min(S, u * 3)) * 0.6, n = Math.ceil(L / st);
      for (let k = 0; k <= n; k++) { const a = along(k * st, 0), c = along(k * st, S); out.push({ l: [a[0], a[1], c[0], c[1]] }); }
      const a = along(0, S / 2), c = along(L, S / 2); out.push({ l: [a[0], a[1], c[0], c[1]] });
      break;
    }
    case 'batts': {
      // silmuskõver (trohhoid) piki pikemat külge, silmuse kõrgus = kihi paksus
      const h = S, P = h * 0.55, r = h * 0.46, A = P / (2 * Math.PI), pts = [];
      const tmax = (L + 2 * r) / A;
      if (tmax / 0.12 > 60000) break;
      for (let t = -r / A; t <= tmax; t += 0.12) { const s = A * t - r * Math.sin(t) * 0.55, q = h / 2 - r * Math.cos(t); pts.push(along(s, q)); }
      out.push({ p: pts });
      break;
    }
    case 'woodX': out.push({ l: [b[0], b[1], b[2], b[3]] }, { l: [b[0], b[3], b[2], b[1]] }); break;
    case 'woodDiag': out.push({ l: [b[0], b[1], b[2], b[3]] }); break;
    case 'woodFinish': {
      const sp = u * 1.1, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, R = Math.hypot(W, H) / 2 + sp;
      const tx = Math.cos(Q), ty = Math.sin(Q), nx = -ty, ny = tx, d0 = cx * nx + cy * ny;
      for (let k = Math.ceil((d0 - R) / sp); k <= Math.floor((d0 + R) / sp); k++) {
        const d = k * sp - d0, pts = [];
        for (let s = -R; s <= R; s += sp * 0.25) { const w = Math.sin(s / sp * 2.2 + k) * sp * 0.18; pts.push([cx + nx * (d + w) + tx * s, cy + ny * (d + w) + ty * s]); }
        out.push({ p: pts });
      }
      break;
    }
  }
  return out;
}

// sobiv viirutuse samm (mm) mudeli suuruse järgi
export function hatchUnit(D) { const t = D / 70, e = Math.pow(10, Math.floor(Math.log10(t))); for (const k of [1, 2, 2.5, 5, 10]) if (k * e >= t) return k * e; return 10 * e; }

if (typeof window !== 'undefined') window.Hatch = { HATCHES, guessHatch, hatchPrims, hatchUnit };
