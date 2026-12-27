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
//   solids:    [{name, mat?, layers?, tris}]  imporditud kehad (IFC): tris = kolmnurgad maailma koordinaatides (m, lame massiiv).
//              layers = {origin:[..], axis:[..], list:[[t0, t1, mat], ...]} – kihiline element (materjal kihi järgi, t m-tes).
//              Kehad tulevad pärast kaste; hilisem kirjutab varasema üle.
//   domain:    {min, max}  arvutuskast – sellest välja jääv geomeetria lõigatakse ära (lõikepinnad on adiabaatsed).
//   zones[].seed: [x,y,z]  õhuruumi tsoon – piirtingimus kõigile pindadele, mis piirnevad selle punkti õhuruumiga
//              (õhk = tühjad rakud arvutuskastis, ühendatud 6 suunas).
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

function solidBBox(so) {
  if (so.bbox) return so.bbox;
  const t = so.tris, mn = [I3, I3, I3], mx = [-I3, -I3, -I3];
  for (let q = 0; q < t.length; q += 3) for (let a = 0; a < 3; a++) { const v = t[q + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  return (so.bbox = {min: mn, max: mx});
}
const I3 = Infinity;
// teljega risti olevate kolmnurkade tasandid (täpsed materjalipiirid võrgujoontena)
function solidPlanes(so, a) {
  const t = so.tris, out = [];
  for (let q = 0; q < t.length; q += 9) {
    const v0 = t[q + a], v1 = t[q + 3 + a], v2 = t[q + 6 + a];
    if (Math.abs(v0 - v1) < 1e-7 && Math.abs(v0 - v2) < 1e-7) out.push(v0);
  }
  return out;
}

export function extent(model) {
  const mn = [I3, I3, I3], mx = [-I3, -I3, -I3];
  for (const b of model.boxes || []) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], b.min[a]); mx[a] = Math.max(mx[a], b.max[a]); }
  for (const so of model.solids || []) { const bb = solidBBox(so); for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], bb.min[a]); mx[a] = Math.max(mx[a], bb.max[a]); } }
  if (model.domain) return {min: [...model.domain.min], max: [...model.domain.max]}; // arvutuskast on antud: kasutatakse seda (õhk sees)
  return {min: mn, max: mx};
}

export function buildGrid(model, opt = {}) {
  const hmin = opt.hmin ?? 0.005, hmax = opt.hmax ?? 0.05, growth = opt.growth ?? 1.25;
  if (!(model.boxes || []).length && !(model.solids || []).length) throw new Error('Mudelis pole geomeetriat');
  const ext = extent(model), g = [];
  for (let a = 0; a < 3; a++) {
    const lo = ext.min[a], hi = ext.max[a];
    if (!(hi > lo)) throw new Error('Arvutuskast ei sisalda geomeetriat');
    const v = [lo, hi], inside = t => t > lo && t < hi;
    for (const b of model.boxes || []) for (const t of [b.min[a], b.max[a]]) if (inside(t)) v.push(t);
    for (const so of model.solids || []) { const bb = solidBBox(so); for (const t of [bb.min[a], bb.max[a], ...solidPlanes(so, a)]) if (inside(t)) v.push(t); }
    for (const z of model.zones || []) if (z.min) for (const t of [z.min[a], z.max[a]]) if (inside(t)) v.push(t);
    g.push(gradedLine(uniqSorted(v, opt.merge ?? 1e-4), hmin, hmax, growth));
  }
  return g;
}

// Rakkude materjal ja omanik (kast / keha) antud võrgul
export function discretize(model, grid) {
  const [gx, gy, gz] = grid, nx = gx.length - 1, ny = gy.length - 1, nz = gz.length - 1, N = nx * ny * nz;
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const matIndex = new Map(model.materials.map((m, i) => [m.id, i]));
  const mat = new Int16Array(N).fill(-1), owner = new Int32Array(N).fill(-1);
  const cx = Float64Array.from({length: nx}, (_, i) => (gx[i] + gx[i + 1]) / 2);
  const cy = Float64Array.from({length: ny}, (_, j) => (gy[j] + gy[j + 1]) / 2);
  const cz = Float64Array.from({length: nz}, (_, k) => (gz[k] + gz[k + 1]) / 2);
  const range = (c, lo, hi) => { let a = 0; while (a < c.length && c[a] < lo) a++; let b = c.length - 1; while (b >= 0 && c[b] > hi) b--; return [a, b]; };
  const boxes = model.boxes || [];
  boxes.forEach((b, bi) => {
    const mi = matIndex.has(b.mat) ? matIndex.get(b.mat) : -1; if (mi < 0) return;
    const [i0, i1] = range(cx, b.min[0], b.max[0]), [j0, j1] = range(cy, b.min[1], b.max[1]), [k0, k1] = range(cz, b.min[2], b.max[2]);
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = idx(i, j, k); mat[c] = mi; owner[c] = bi; }
  });
  // kehad: kiir +x suunas iga (y, z) rea kohta, paarsusreegel; väike nihe väldib servatabamusi
  const ey = 1.3e-7, ez = 0.7e-7;
  (model.solids || []).forEach((so, si) => {
    const bb = solidBBox(so), t = so.tris;
    const [j0, j1] = range(cy, bb.min[1], bb.max[1]), [k0, k1] = range(cz, bb.min[2], bb.max[2]);
    if (j1 < j0 || k1 < k0) return;
    const L = so.layers, single = so.mat != null && matIndex.has(so.mat) ? matIndex.get(so.mat) : -1;
    const lmat = L ? L.list.map(l => matIndex.has(l[2]) ? matIndex.get(l[2]) : -1) : null;
    // kolmnurgad, mis lõikuvad ridade vahemikku
    const ntri = t.length / 9;
    for (let k = k0; k <= k1; k++) {
      const z = cz[k] + ez;
      const rowTris = [];
      for (let q = 0; q < ntri; q++) { const o = q * 9, a = t[o + 2], b = t[o + 5], c = t[o + 8]; if (Math.min(a, b, c) <= z && Math.max(a, b, c) >= z) rowTris.push(o); }
      if (!rowTris.length) continue;
      for (let j = j0; j <= j1; j++) {
        const y = cy[j] + ey, xs = [];
        for (const o of rowTris) {
          const x0 = t[o], y0 = t[o + 1], z0 = t[o + 2], x1 = t[o + 3], y1 = t[o + 4], z1 = t[o + 5], x2 = t[o + 6], y2 = t[o + 7], z2 = t[o + 8];
          const d = (y1 - y0) * (z2 - z0) - (y2 - y0) * (z1 - z0); if (Math.abs(d) < 1e-18) continue;
          const u = ((y - y0) * (z2 - z0) - (y2 - y0) * (z - z0)) / d, v = ((y1 - y0) * (z - z0) - (y - y0) * (z1 - z0)) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          xs.push(x0 + u * (x1 - x0) + v * (x2 - x0));
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let p = 0; p + 1 < xs.length; p += 2) {
          const [i0, i1] = range(cx, xs[p], xs[p + 1]);
          for (let i = i0; i <= i1; i++) {
            let mi = single;
            if (L) { const tt = (cx[i] - L.origin[0]) * L.axis[0] + (cy[j] - L.origin[1]) * L.axis[1] + (cz[k] - L.origin[2]) * L.axis[2]; mi = -1; for (let q = 0; q < L.list.length; q++) if (tt >= L.list[q][0] - 1e-9 && tt <= L.list[q][1] + 1e-9) { mi = lmat[q]; break; } if (mi < 0) mi = lmat[tt < L.list[0][0] ? 0 : lmat.length - 1]; }
            if (mi < 0) continue;
            const c = idx(i, j, k); mat[c] = mi; owner[c] = boxes.length + si;
          }
        }
      }
    }
  });
  return {mat, owner, nx, ny, nz};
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
  const used = new Set([...(model.boxes || []).map(b => b.mat), ...(model.solids || []).flatMap(so => so.layers ? so.layers.list.map(l => l[2]) : [so.mat])]);
  for (const id of used) { const l = lamOf.get(id); if (!(l > 0)) { const m = model.materials.find(x => x.id === id); throw new Error(`Materjalil „${m ? m.name || id : id}“ puudub λ`); } }
  const dsc = discretize(model, [gx, gy, gz]), mat = dsc.mat, owner = dsc.owner;
  const lam = new Float64Array(N);
  for (let c = 0; c < N; c++) if (mat[c] >= 0) lam[c] = model.materials[mat[c]].lambda;
  // õhuruumid (tühjad rakud, 6-sidusus) õhutsoonide jaoks
  const airZones = (model.zones || []).filter(z => z.seed);
  let air = null; const airBC = new Map();
  if (airZones.length) {
    air = new Int32Array(N).fill(-1); let comp = 0; const st = new Int32Array(N);
    for (let c0 = 0; c0 < N; c0++) {
      if (mat[c0] >= 0 || air[c0] >= 0) continue;
      let sp = 0; st[sp++] = c0; air[c0] = comp;
      while (sp) {
        const c = st[--sp], i = c % nx, j = ((c - i) / nx) % ny, k = Math.floor(c / (nx * ny));
        const nb = [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, j > 0 ? c - nx : -1, j < ny - 1 ? c + nx : -1, k > 0 ? c - nx * ny : -1, k < nz - 1 ? c + nx * ny : -1];
        for (const d of nb) if (d >= 0 && mat[d] < 0 && air[d] < 0) { air[d] = comp; st[sp++] = d; }
      }
      comp++;
    }
    const locate = (g, v) => { if (v < g[0] || v > g[g.length - 1]) return -1; let lo = 0, hi = g.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g[m] <= v) lo = m; else hi = m; } return lo; };
    for (const z of airZones) {
      const i = locate(gx, z.seed[0]), j = locate(gy, z.seed[1]), k = locate(gz, z.seed[2]);
      if (i < 0 || j < 0 || k < 0) continue;
      const c = idx(i, j, k); if (air[c] >= 0 && !airBC.has(air[c])) airBC.set(air[c], z.bc);
    }
  }
  // maatriks: diagonaal + kolm positiivse suuna sidet (sümmeetriline)
  const D = new Float64Array(N), Ax = new Float64Array(N), Ay = new Float64Array(N), Az = new Float64Array(N), rhs = new Float64Array(N);
  const bcs = model.bcs || [], zones = model.zones || [];
  // välispinna tahud: [rakk, telg, suund(±1), pindala, juhtivus rakk→pind, bc indeks]
  const faces = [];
  const bcIndex = new Map(bcs.map((b, i) => [b.id, i]));
  const findBC = (cx, cy, cz, nrm, nbCell) => {
    const p = [cx, cy, cz], e = 1e-9;
    for (const z of zones) {
      if (z.seed) continue;
      if (z.normals && z.normals.length && !z.normals.includes(nrm)) continue;
      if (p.every((v, a) => v >= z.min[a] - e && v <= z.max[a] + e)) return bcIndex.get(z.bc) ?? -1;
    }
    if (air && nbCell >= 0 && air[nbCell] >= 0 && airBC.has(air[nbCell])) return bcIndex.get(airBC.get(air[nbCell])) ?? -1;
    return -1;
  };
  const cen = (g, i) => (g[i] + g[i + 1]) / 2;
  const addFace = (c, a, s, area, half, i, j, k) => {
    const x = a === 0 ? (s > 0 ? gx[i + 1] : gx[i]) : cen(gx, i), y = a === 1 ? (s > 0 ? gy[j + 1] : gy[j]) : cen(gy, j), z = a === 2 ? (s > 0 ? gz[k + 1] : gz[k]) : cen(gz, k);
    const I3c = [i, j, k]; I3c[a] += s; const n3 = [nx, ny, nz];
    const nbCell = I3c[a] >= 0 && I3c[a] < n3[a] ? idx(I3c[0], I3c[1], I3c[2]) : -1;
    const b = findBC(x, y, z, (s > 0 ? '+' : '-') + AX[a], nbCell);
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
    grid: {gx, gy, gz, nx, ny, nz}, mat, owner, T, faces, perBC, iter, res,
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

// Ainult geomeetria (kuvamiseks): võrk geomeetria servadest, rakkude materjal ja omanik
export function voxelize(model) {
  const g = buildGrid(model, {hmin: Infinity, hmax: Infinity});
  const d = discretize(model, g);
  return {grid: {gx: g[0], gy: g[1], gz: g[2], nx: d.nx, ny: d.ny, nz: d.nz}, mat: d.mat, owner: d.owner};
}

const G3 = typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : null;
if (G3) G3.FEM3D = {solve3D, buildGrid, voxelize, discretize, extent};
