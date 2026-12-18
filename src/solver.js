// 2D statsionaarne soojusjuhtivus, lõplike mahtude meetod ühtlasel ruutvõrgul.
// Ühikud: geomeetria mm, lahendus SI (m, W/mK, m²K/W, °C). Tulemused 1 m sügavuse kohta.
function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = a[0] + t * dx, cy = a[1] + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function solve(model, opts = {}) {
  const { shapes, materials, bcs, bcLines } = model;
  if (!shapes.length) throw new Error('Mudelis pole ühtegi kujundit.');
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of shapes) for (const p of s.pts) {
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  const W = maxX - minX, H = maxY - minY;
  let h = opts.h;
  if (!h) {
    const target = opts.maxCells || 160000;
    h = Math.sqrt((W * H) / target);
    // väikseim detail (nt õhuke kiht) peab mahtuma vähemalt kahte rakku
    let minF = Infinity;
    for (const s of shapes) {
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const p of s.pts) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
      // hulknurga väga lühikesed servad (nt kaare jaotus) ei määra võrgu sammu
      const skip = s.type === 'rect' ? 0 : 0.03 * Math.hypot(bx1 - bx0, by1 - by0);
      minF = Math.min(minF, bx1 - bx0, by1 - by0);
      for (let i = 0; i < s.pts.length; i++) {
        const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > Math.max(1e-9, skip)) minF = Math.min(minF, L);
      }
    }
    h = Math.min(h, minF / 2);
    const nice = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50];
    h = [...nice].reverse().find(v => v <= h) || 0.25;
    while ((W / h) * (H / h) > (opts.hardMax || 900000)) h = nice.find(v => v > h) || h * 2;
  }
  const nx = Math.max(1, Math.ceil(W / h - 1e-9)), ny = Math.max(1, Math.ceil(H / h - 1e-9));
  const N = nx * ny;
  const matIdx = new Int32Array(N).fill(-1);
  const matById = new Map(materials.map((m, i) => [m.id, i]));
  // Rasterdamine: hiljem joonistatud kujund on peal
  for (let si = 0; si < shapes.length; si++) {
    const s = shapes[si];
    const mi = matById.get(s.mat);
    if (mi === undefined) continue;
    let sx0 = Infinity, sy0 = Infinity, sx1 = -Infinity, sy1 = -Infinity;
    for (const p of s.pts) { sx0 = Math.min(sx0, p[0]); sx1 = Math.max(sx1, p[0]); sy0 = Math.min(sy0, p[1]); sy1 = Math.max(sy1, p[1]); }
    const i0 = Math.max(0, Math.floor((sx0 - minX) / h)), i1 = Math.min(nx - 1, Math.ceil((sx1 - minX) / h));
    const j0 = Math.max(0, Math.floor((sy0 - minY) / h)), j1 = Math.min(ny - 1, Math.ceil((sy1 - minY) / h));
    const isRect = s.type === 'rect';
    for (let j = j0; j <= j1; j++) {
      const y = minY + (j + 0.5) * h;
      for (let i = i0; i <= i1; i++) {
        const x = minX + (i + 0.5) * h;
        if (isRect ? (x > sx0 && x < sx1 && y > sy0 && y < sy1) : (pointInPoly(x, y, s.pts) && !(s.holes && s.holes.some(hh => pointInPoly(x, y, hh))))) matIdx[j * nx + i] = mi;
      }
    }
  }
  const k = new Float64Array(materials.map(m => m.lambda));
  const hm = h / 1000;
  // Piirtingimused
  const bcById = new Map(bcs.map((b, i) => [b.id, i]));
  const tol = 0.75 * h;
  function findBC(fx, fy) {
    let best = -1, bd = Infinity;
    for (const L of bcLines) {
      const d = segDist(fx, fy, L.a, L.b);
      if (d <= tol && d < bd) { bd = d; best = bcById.has(L.bc) ? bcById.get(L.bc) : -1; }
    }
    return best;
  }
  const diag = new Float64Array(N), rhs = new Float64Array(N);
  const gE = new Float64Array(N), gN = new Float64Array(N); // ühendus ida- ja põhjanaabriga
  const faces = []; // piirtahud: [cell, bcIndex, G, Rs-osa, fx, fy]
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i, m = matIdx[c];
    if (m < 0) continue;
    for (let d = 0; d < 4; d++) {
      const ii = i + dirs[d][0], jj = j + dirs[d][1];
      const inside = ii >= 0 && ii < nx && jj >= 0 && jj < ny;
      const n = inside ? jj * nx + ii : -1;
      if (n >= 0 && matIdx[n] >= 0) {
        if (d === 0 || d === 2) {
          const k1 = k[m], k2 = k[matIdx[n]];
          const G = (2 * k1 * k2) / (k1 + k2);
          if (d === 0) gE[c] = G; else gN[c] = G;
          diag[c] += G; diag[n] += G;
        }
      } else {
        const fx = minX + (i + 0.5 + dirs[d][0] * 0.5) * h, fy = minY + (j + 0.5 + dirs[d][1] * 0.5) * h;
        const b = findBC(fx, fy);
        if (b < 0) continue;
        const bc = bcs[b];
        if (bc.adiabatic) continue;
        const Rcell = hm / 2 / k[m];
        const G = hm / (Rcell + bc.Rs);
        diag[c] += G; rhs[c] += G * bc.T;
        faces.push({ c, b, G, Rcell, fx, fy, horiz: dirs[d][1] !== 0 });
      }
    }
  }
  if (!faces.length) throw new Error('Ühelegi servale pole määratud temperatuuriga piirtingimust.');
  // Aktiivsed rakud
  const idx = new Int32Array(N).fill(-1); let nA = 0;
  for (let c = 0; c < N; c++) if (matIdx[c] >= 0) idx[c] = nA++;
  // Kontrolli, et igal sidusal osal oleks piirtingimus
  const comp = new Int32Array(N).fill(-1); const hasBC = [];
  const faceCell = new Uint8Array(N); for (const f of faces) faceCell[f.c] = 1;
  let nc = 0; const stack = [];
  for (let c = 0; c < N; c++) {
    if (matIdx[c] < 0 || comp[c] >= 0) continue;
    comp[c] = nc; stack.push(c); let ok = false;
    while (stack.length) {
      const q = stack.pop(); if (faceCell[q]) ok = true;
      const qi = q % nx, qj = (q / nx) | 0;
      for (const [dx, dy] of dirs) {
        const ii = qi + dx, jj = qj + dy;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
        const n = jj * nx + ii; if (matIdx[n] >= 0 && comp[n] < 0) { comp[n] = nc; stack.push(n); }
      }
    }
    hasBC.push(ok); nc++;
  }
  // Eraldi osad, millel pole ühtegi temperatuuriga piirtingimust, jäetakse arvutusest välja
  let dropped = 0;
  if (hasBC.some(v => !v)) {
    for (let c = 0; c < N; c++) if (matIdx[c] >= 0 && !hasBC[comp[c]]) {
      // eemalda ühendused naabritega
      const i = c % nx, j = (c / nx) | 0;
      if (i > 0 && gE[c - 1]) { diag[c - 1] -= gE[c - 1]; gE[c - 1] = 0; }
      if (j > 0 && gN[c - nx]) { diag[c - nx] -= gN[c - nx]; gN[c - nx] = 0; }
      if (gE[c]) { diag[c + 1] -= gE[c]; gE[c] = 0; }
      if (gN[c]) { diag[c + nx] -= gN[c]; gN[c] = 0; }
      matIdx[c] = -1; dropped++;
    }
    if (dropped === nA) throw new Error('Ühelgi materjaliosal pole temperatuuriga piirtingimust.');
  }
  // Eeltingimustatud kaasgradientmeetod, Jacobi
  const T = new Float64Array(N);
  let Tavg = 0, Gs = 0; for (const f of faces) { Tavg += f.G * bcs[f.b].T; Gs += f.G; } Tavg /= Gs;
  for (let c = 0; c < N; c++) if (matIdx[c] >= 0) T[c] = Tavg;
  function mul(x, y) {
    for (let c = 0; c < N; c++) {
      if (matIdx[c] < 0) { y[c] = 0; continue; }
      y[c] = diag[c] * x[c];
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i;
      if (gE[c]) { const n = c + 1; y[c] -= gE[c] * x[n]; y[n] -= gE[c] * x[c]; }
      if (gN[c]) { const n = c + nx; y[c] -= gN[c] * x[n]; y[n] -= gN[c] * x[c]; }
    }
  }
  const r = new Float64Array(N), z = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N);
  mul(T, Ap);
  let bnorm = 0;
  for (let c = 0; c < N; c++) if (matIdx[c] >= 0) { r[c] = rhs[c] - Ap[c]; bnorm += rhs[c] * rhs[c]; }
  bnorm = Math.sqrt(bnorm) || 1;
  for (let c = 0; c < N; c++) { z[c] = matIdx[c] >= 0 ? r[c] / diag[c] : 0; p[c] = z[c]; }
  let rz = 0; for (let c = 0; c < N; c++) rz += r[c] * z[c];
  const tolCG = opts.tol || 1e-9, maxIt = opts.maxIt || 20000;
  let it = 0, res = 1;
  for (; it < maxIt; it++) {
    mul(p, Ap);
    let pAp = 0; for (let c = 0; c < N; c++) pAp += p[c] * Ap[c];
    const alpha = rz / pAp;
    let rr = 0;
    for (let c = 0; c < N; c++) { T[c] += alpha * p[c]; r[c] -= alpha * Ap[c]; rr += r[c] * r[c]; }
    res = Math.sqrt(rr) / bnorm;
    if (res < tolCG) break;
    let rzn = 0;
    for (let c = 0; c < N; c++) { z[c] = matIdx[c] >= 0 ? r[c] / diag[c] : 0; rzn += r[c] * z[c]; }
    const beta = rzn / rz; rz = rzn;
    for (let c = 0; c < N; c++) p[c] = z[c] + beta * p[c];
  }
  // Järeltöötlus
  const result0 = {};
  const perBC = bcs.map(b => ({ id: b.id, name: b.name, T: b.T, Q: 0, Tsmin: Infinity, Tsmax: -Infinity, minAt: null, len: 0 }));
  for (const f of faces) {
    const bc = bcs[f.b];
    const q = f.G * (T[f.c] - bc.T); // W/m, positiivne = soojus läheb välja
    const qd = (T[f.c] - bc.T) / (f.Rcell + bc.Rs); // W/m²
    const Ts = bc.T + qd * bc.Rs;
    const R = perBC[f.b];
    R.Q += q; R.len += hm;
    if (Ts < R.Tsmin) { R.Tsmin = Ts; R.minAt = [f.fx, f.fy]; }
    if (opts.keepFaces) (result0.faces || (result0.faces = [])).push([f.fx, f.fy, Ts, f.b]);
    if (Ts > R.Tsmax) R.Tsmax = Ts;
  }
  let Tmin = Infinity, Tmax = -Infinity;
  for (let c = 0; c < N; c++) if (matIdx[c] >= 0) { Tmin = Math.min(Tmin, T[c]); Tmax = Math.max(Tmax, T[c]); }
  const used = perBC.filter(b => b.len > 0 && !bcs.find(x => x.id === b.id).adiabatic);
  const Ti = Math.max(...used.map(b => b.T)), Te = Math.min(...used.map(b => b.T));
  const Qin = used.filter(b => b.T === Ti).reduce((s, b) => s - b.Q, 0);
  const result = {
    faces: result0.faces,
    grid: { nx, ny, h, minX, minY }, T, matIdx, droppedArea: dropped * h * h, perBC: used, Tmin, Tmax, iterations: it, residual: res,
    Ti, Te, Qin, L2D: Ti > Te ? Qin / (Ti - Te) : NaN,
    balance: used.reduce((s, b) => s + b.Q, 0)
  };
  const inside = used.filter(b => b.T === Ti);
  if (inside.length && Ti > Te) {
    const tsi = Math.min(...inside.map(b => b.Tsmin));
    result.Tsi_min = tsi;
    result.minAt = inside.find(b => b.Tsmin === tsi).minAt;
    result.fRsi = (tsi - Te) / (Ti - Te);
  }
  result.sample = function (x, y) {
    const i = Math.floor((x - minX) / h), j = Math.floor((y - minY) / h);
    if (i < 0 || j < 0 || i >= nx || j >= ny) return null;
    const c = j * nx + i; return matIdx[c] >= 0 ? { T: T[c], mat: matIdx[c] } : null;
  };
  return result;
}

if (typeof module !== 'undefined') module.exports = { solve, pointInPoly };
