// IsoFlux3D – 3D statsionaarne soojusjuhtivus (EN ISO 10211, 3D).
// Geomeetria: teljesihilised risttahukad (kastid) materjaliga; hilisem kast kirjutab varasema üle.
// Meetod: rakukeskne lõplike mahtude meetod mitteühtlasel ristvõrgul, mille jooned langevad kokku kõigi
// kastide ja piirtsoonide servadega (materjalipiirid on täpselt võrgujoontel) ning tihenevad nende lähedal
// geomeetrilise kasvuga. Lahendaja: eeltingimustatud kaasgradientide meetod (IC(0), 7-punktiline mall).
//
// Mudel:
//   materials: [{id, lambda}]
//   boxes:     [{mat, min:[x,y,z], max:[x,y,z]}]            (meetrites)
//   bcs:       [{id, T, Rs}]                                  (°C, m²K/W)
//   zones:     [{bc, min:[..], max:[..], normals?:['-x','+y',...]}]
//              Välispinna tahk saab esimese tsooni piirtingimuse, mille kasti sees on tahu keskpunkt
//              (ja mille normaalide loendis on tahu välisnormaal, kui loend on antud). Muu välispind on adiabaatne.
// Valikud: {hmin, hmax, growth, tol, maxIter}

const AX = ['x', 'y', 'z'];

function gradedLine(lines, hmin, hmax, growth) {
  const out = [lines[0]];
  for (let k = 0; k + 1 < lines.length; k++) {
    const a = lines[k], b = lines[k + 1], L = b - a;
    // sammud otstest keskele: hmin, hmin*g, ... kuni hmax; sümmeetriline
    const half = [];
    let h = Math.min(hmin, L / 2), s = 0;
    while (s + h < L / 2 - 1e-12) { half.push(h); s += h; h = Math.min(h * growth, hmax); }
    // ülejäänud keskosa jagatakse ühtlaselt (samm ≤ hmax)
    const rest = L - 2 * s;
    const nMid = Math.max(1, Math.ceil(rest / Math.min(hmax, Math.max(h, 1e-9)) - 1e-9));
    const steps = [...half, ...Array(nMid).fill(rest / nMid), ...half.slice().reverse()];
    let x = a;
    for (let i = 0; i < steps.length - 1; i++) { x += steps[i]; out.push(x); }
    out.push(b);
  }
  return Float64Array.from(out);
}

function uniqSorted(v, eps = 1e-9) {
  const s = [...v].filter(Number.isFinite).sort((a, b) => a - b), o = [];
  for (const x of s) if (!o.length || x - o[o.length - 1] > eps) o.push(x);
  return o;
}

export function buildGrid(model, opt = {}) {
  const hmin = opt.hmin ?? 0.005, hmax = opt.hmax ?? 0.05, growth = opt.growth ?? 1.25;
  if (!model.boxes || !model.boxes.length) throw new Error('Mudelis pole kaste');
  const g = [];
  for (let a = 0; a < 3; a++) {
    const v = [];
    for (const b of model.boxes) v.push(b.min[a], b.max[a]);
    const lo = Math.min(...model.boxes.map(b => b.min[a])), hi = Math.max(...model.boxes.map(b => b.max[a]));
    for (const z of model.zones || []) for (const t of [z.min[a], z.max[a]]) if (t > lo && t < hi) v.push(t);
    g.push(gradedLine(uniqSorted(v), hmin, hmax, growth));
  }
  return g;
}

export function solve3D(model, opt = {}) {
  const t0 = Date.now();
  const [gx, gy, gz] = buildGrid(model, opt);
  const nx = gx.length - 1, ny = gy.length - 1, nz = gz.length - 1, N = nx * ny * nz;
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const dx = Float64Array.from({length: nx}, (_, i) => gx[i + 1] - gx[i]);
  const dy = Float64Array.from({length: ny}, (_, j) => gy[j + 1] - gy[j]);
  const dz = Float64Array.from({length: nz}, (_, k) => gz[k + 1] - gz[k]);
  const lamOf = new Map(model.materials.map(m => [m.id, m.lambda]));
  for (const b of model.boxes) { const l = lamOf.get(b.mat); if (!(l > 0)) throw new Error(`Materjalil „${b.mat}“ puudub λ`); }
  // raku materjal: viimane kast, mille sees on raku keskpunkt
  const lam = new Float64Array(N), mat = new Int16Array(N).fill(-1);
  const matIndex = new Map(model.materials.map((m, i) => [m.id, i]));
  const range = (g, lo, hi) => { let a = 0; while (a < g.length - 1 && (g[a] + g[a + 1]) / 2 < lo) a++; let b = g.length - 2; while (b >= 0 && (g[b] + g[b + 1]) / 2 > hi) b--; return [a, b]; };
  for (const b of model.boxes) {
    const [i0, i1] = range(gx, b.min[0], b.max[0]), [j0, j1] = range(gy, b.min[1], b.max[1]), [k0, k1] = range(gz, b.min[2], b.max[2]);
    const l = lamOf.get(b.mat), mi = matIndex.get(b.mat);
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = idx(i, j, k); lam[c] = l; mat[c] = mi; }
  }
  // maatriks: diagonaal + kolm positiivse suuna sidet (sümmeetriline)
  const D = new Float64Array(N), Ax = new Float64Array(N), Ay = new Float64Array(N), Az = new Float64Array(N), rhs = new Float64Array(N);
  const bcs = model.bcs || [], zones = model.zones || [];
  // välispinna tahud: [rakk, telg, suund(±1), pindala, juhtivus rakk→pind, bc indeks]
  const faces = [];
  const bcIndex = new Map(bcs.map((b, i) => [b.id, i]));
  const findBC = (cx, cy, cz, nrm) => {
    const p = [cx, cy, cz], e = 1e-9;
    for (const z of zones) {
      if (z.normals && z.normals.length && !z.normals.includes(nrm)) continue;
      if (p.every((v, a) => v >= z.min[a] - e && v <= z.max[a] + e)) return bcIndex.get(z.bc) ?? -1;
    }
    return -1;
  };
  const cen = (g, i) => (g[i] + g[i + 1]) / 2;
  const addFace = (c, a, s, area, half, i, j, k) => {
    const x = a === 0 ? (s > 0 ? gx[i + 1] : gx[i]) : cen(gx, i), y = a === 1 ? (s > 0 ? gy[j + 1] : gy[j]) : cen(gy, j), z = a === 2 ? (s > 0 ? gz[k + 1] : gz[k]) : cen(gz, k);
    const b = findBC(x, y, z, (s > 0 ? '+' : '-') + AX[a]);
    const gc = lam[c] / half; // rakk → pind
    if (b >= 0) {
      const bc = bcs[b], G = 1 / (1 / gc + (bc.Rs || 0));
      D[c] += G * area; rhs[c] += G * area * bc.T;
      faces.push({c, a, s, area, gc, b, x, y, z, i, j, k});
    } else faces.push({c, a, s, area, gc, b: -1, x, y, z, i, j, k});
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = idx(i, j, k); if (mat[c] < 0) continue;
    const ax = dy[j] * dz[k], ay = dx[i] * dz[k], az = dx[i] * dy[j];
    // +x
    if (i + 1 < nx && mat[c + 1] >= 0) { const G = ax / (dx[i] / 2 / lam[c] + dx[i + 1] / 2 / lam[c + 1]); Ax[c] = -G; D[c] += G; D[c + 1] += G; }
    else addFace(c, 0, 1, ax, dx[i] / 2, i, j, k);
    if (!(i > 0 && mat[c - 1] >= 0)) addFace(c, 0, -1, ax, dx[i] / 2, i, j, k);
    if (j + 1 < ny && mat[c + nx] >= 0) { const G = ay / (dy[j] / 2 / lam[c] + dy[j + 1] / 2 / lam[c + nx]); Ay[c] = -G; D[c] += G; D[c + nx] += G; }
    else addFace(c, 1, 1, ay, dy[j] / 2, i, j, k);
    if (!(j > 0 && mat[c - nx] >= 0)) addFace(c, 1, -1, ay, dy[j] / 2, i, j, k);
    const nxy = nx * ny;
    if (k + 1 < nz && mat[c + nxy] >= 0) { const G = az / (dz[k] / 2 / lam[c] + dz[k + 1] / 2 / lam[c + nxy]); Az[c] = -G; D[c] += G; D[c + nxy] += G; }
    else addFace(c, 2, 1, az, dz[k] / 2, i, j, k);
    if (!(k > 0 && mat[c - nxy] >= 0)) addFace(c, 2, -1, az, dz[k] / 2, i, j, k);
  }
  // tühjad rakud: T = 0, ei osale
  let active = 0; for (let c = 0; c < N; c++) if (mat[c] < 0) D[c] = 1; else active++;
  if (!faces.some(f => f.b >= 0)) throw new Error('Ühelgi välispinnal pole piirtingimust');
  const {T, iter, res} = pcg(N, nx, ny, D, Ax, Ay, Az, rhs, opt.tol ?? 1e-10, opt.maxIter ?? 20000);
  // tulemused
  const perBC = bcs.map(b => ({id: b.id, T: b.T, Q: 0, area: 0, minT: Infinity, maxT: -Infinity, minAt: null, maxAt: null}));
  for (const f of faces) {
    if (f.b < 0) continue;
    const bc = bcs[f.b], G = 1 / (1 / f.gc + (bc.Rs || 0));
    const q = G * (bc.T - T[f.c]); // W/m², sisse
    const Ts = T[f.c] + q / f.gc;   // pinna temperatuur
    f.Ts = Ts;
    const r = perBC[f.b]; r.Q += q * f.area; r.area += f.area;
    if (Ts < r.minT) { r.minT = Ts; r.minAt = [f.x, f.y, f.z]; }
    if (Ts > r.maxT) { r.maxT = Ts; r.maxAt = [f.x, f.y, f.z]; }
  }
  const sumQ = perBC.reduce((s, r) => s + r.Q, 0);
  return {
    grid: {gx, gy, gz, nx, ny, nz}, mat, T, faces, perBC, iter, res,
    cells: active, balance: sumQ, ms: Date.now() - t0,
    tempAt(p) { // raku temperatuur punkti asukohas
      const f = (g, v) => { let lo = 0, hi = g.length - 1; if (v < g[0] || v > g[hi]) return -1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g[m] <= v) lo = m; else hi = m; } return lo; };
      const i = f(gx, p[0]), j = f(gy, p[1]), k = f(gz, p[2]); if (i < 0 || j < 0 || k < 0) return null;
      const c = idx(i, j, k); return mat[c] < 0 ? null : T[c];
    }
  };
}

// IC(0)-eeltingimustusega kaasgradientide meetod 7-punktilisele sümmeetrilisele maatriksile
function pcg(N, nx, ny, D, Ax, Ay, Az, b, tol, maxIter) {
  const nxy = nx * ny;
  const mv = (x, y) => {
    for (let c = 0; c < N; c++) y[c] = D[c] * x[c];
    for (let c = 0; c < N; c++) {
      const a = Ax[c]; if (a) { y[c] += a * x[c + 1]; y[c + 1] += a * x[c]; }
      const e = Ay[c]; if (e) { y[c] += e * x[c + nx]; y[c + nx] += e * x[c]; }
      const f = Az[c]; if (f) { y[c] += f * x[c + nxy]; y[c + nxy] += f * x[c]; }
    }
  };
  // IC(0): L = (P + Lstrict) P^-1 (P + Lstrict)^T, P diagonaal
  const P = new Float64Array(N);
  for (let c = 0; c < N; c++) {
    let d = D[c];
    if (c >= 1 && Ax[c - 1]) d -= Ax[c - 1] * Ax[c - 1] / P[c - 1];
    if (c >= nx && Ay[c - nx]) d -= Ay[c - nx] * Ay[c - nx] / P[c - nx];
    if (c >= nxy && Az[c - nxy]) d -= Az[c - nxy] * Az[c - nxy] / P[c - nxy];
    P[c] = d > 1e-30 ? d : D[c];
  }
  const prec = (r, z) => {
    // (P + L) w = r
    for (let c = 0; c < N; c++) {
      let s = r[c];
      if (c >= 1) s -= Ax[c - 1] * z[c - 1];
      if (c >= nx) s -= Ay[c - nx] * z[c - nx];
      if (c >= nxy) s -= Az[c - nxy] * z[c - nxy];
      z[c] = s / P[c];
    }
    for (let c = 0; c < N; c++) z[c] *= P[c];
    // (P + L)^T z = P w
    for (let c = N - 1; c >= 0; c--) {
      let s = z[c];
      if (c + 1 < N) s -= Ax[c] * z[c + 1];
      if (c + nx < N) s -= Ay[c] * z[c + nx];
      if (c + nxy < N) s -= Az[c] * z[c + nxy];
      z[c] = s / P[c];
    }
  };
  const x = new Float64Array(N), r = Float64Array.from(b), z = new Float64Array(N), p = new Float64Array(N), q = new Float64Array(N);
  // algväärtus: piirtingimuste keskmine
  let bn = 0; for (let c = 0; c < N; c++) bn += b[c] * b[c]; bn = Math.sqrt(bn) || 1;
  prec(r, z); p.set(z);
  let rz = 0; for (let c = 0; c < N; c++) rz += r[c] * z[c];
  let it = 0, rn = bn;
  for (; it < maxIter; it++) {
    mv(p, q);
    let pq = 0; for (let c = 0; c < N; c++) pq += p[c] * q[c];
    const al = rz / pq;
    rn = 0;
    for (let c = 0; c < N; c++) { x[c] += al * p[c]; r[c] -= al * q[c]; rn += r[c] * r[c]; }
    rn = Math.sqrt(rn);
    if (rn / bn < tol) { it++; break; }
    prec(r, z);
    let rz2 = 0; for (let c = 0; c < N; c++) rz2 += r[c] * z[c];
    const be = rz2 / rz; rz = rz2;
    for (let c = 0; c < N; c++) p[c] = z[c] + be * p[c];
  }
  return {T: x, iter: it, res: rn / bn};
}

// Ainult geomeetria (kuvamiseks): võrk kastide servadest ja rakkude materjal
export function voxelize(model) {
  const g = buildGrid(model, {hmin: Infinity, hmax: Infinity});
  const [gx, gy, gz] = g, nx = gx.length - 1, ny = gy.length - 1, nz = gz.length - 1;
  const mat = new Int16Array(nx * ny * nz).fill(-1), matIndex = new Map(model.materials.map((m, i) => [m.id, i]));
  const range = (g, lo, hi) => { let a = 0; while (a < g.length - 1 && (g[a] + g[a + 1]) / 2 < lo) a++; let b = g.length - 2; while (b >= 0 && (g[b] + g[b + 1]) / 2 > hi) b--; return [a, b]; };
  for (const b of model.boxes) {
    const mi = matIndex.has(b.mat) ? matIndex.get(b.mat) : -1; if (mi < 0) continue;
    const [i0, i1] = range(gx, b.min[0], b.max[0]), [j0, j1] = range(gy, b.min[1], b.max[1]), [k0, k1] = range(gz, b.min[2], b.max[2]);
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) mat[i + nx * (j + ny * k)] = mi;
  }
  return {grid: {gx, gy, gz, nx, ny, nz}, mat};
}

const G3 = typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : null;
if (G3) G3.FEM3D = {solve3D, buildGrid, voxelize};
