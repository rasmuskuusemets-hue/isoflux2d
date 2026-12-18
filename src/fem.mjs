// Kolmnurkvõrk + lõplike elementide meetod (P1) 2D statsionaarse soojusjuhtivuse jaoks.
// Võrk järgib materjalide piire täpselt (piiratud Delaunay), tiheneb nurkades ja õhukestes
// kihtides ning arvutuse käigus veahinnangu järgi (adaptiivne tihendamine).
// Ühikud: geomeetria mm, lahendus SI. Tulemus 1 m sügavuse kohta.
import Delaunator from 'delaunator';
import Constrainautor from '@kninnug/constrainautor';

const pip = (x, y, pts) => {
  let r = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
};
const inShape = (x, y, s) => pip(x, y, s.pts) && !(s.holes && s.holes.some(h => pip(x, y, h)));

// ---------- 1. Joonelõikude graaf (lõikumised ja T-ühendused tükeldatud) ----------
function arrangement(segs, tol) {
  const n = segs.length, cuts = segs.map(() => [0, 1]);
  const bb = segs.map(s => [Math.min(s[0], s[2]) - tol, Math.min(s[1], s[3]) - tol, Math.max(s[0], s[2]) + tol, Math.max(s[1], s[3]) + tol]);
  const order = [...segs.keys()].sort((a, b) => bb[a][0] - bb[b][0]);
  const proj = (P, S, L2) => { const dx = S[2] - S[0], dy = S[3] - S[1]; const t = ((P[0] - S[0]) * dx + (P[1] - S[1]) * dy) / L2; if (t <= 1e-9 || t >= 1 - 1e-9) return null; return Math.hypot(S[0] + t * dx - P[0], S[1] + t * dy - P[1]) < tol ? t : null; };
  for (let oi = 0; oi < n; oi++) {
    const i = order[oi], A = segs[i];
    for (let oj = oi + 1; oj < n; oj++) {
      const j = order[oj]; if (bb[j][0] > bb[i][2]) break;
      if (bb[j][1] > bb[i][3] || bb[j][3] < bb[i][1]) continue;
      const B = segs[j], r = [A[2] - A[0], A[3] - A[1]], s = [B[2] - B[0], B[3] - B[1]];
      const den = r[0] * s[1] - r[1] * s[0], Lr = Math.hypot(...r), Ls = Math.hypot(...s);
      if (Math.abs(den) > 1e-9 * Lr * Ls) {
        const q = [B[0] - A[0], B[1] - A[1]], t = (q[0] * s[1] - q[1] * s[0]) / den, u = (q[0] * r[1] - q[1] * r[0]) / den;
        if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) { cuts[i].push(t); cuts[j].push(u); }
      }
      for (const P of [[B[0], B[1]], [B[2], B[3]]]) { const t = proj(P, A, Lr * Lr); if (t !== null) cuts[i].push(t); }
      for (const P of [[A[0], A[1]], [A[2], A[3]]]) { const t = proj(P, B, Ls * Ls); if (t !== null) cuts[j].push(t); }
    }
  }
  const verts = [], grid = new Map();
  const vid = (x, y) => {
    const gx = Math.round(x / tol), gy = Math.round(y / tol);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get((gx + a) + ',' + (gy + b)); if (l) for (const k of l) if (Math.hypot(verts[k][0] - x, verts[k][1] - y) <= tol) return k; }
    const k = verts.length; verts.push([x, y]); const key = gx + ',' + gy; (grid.get(key) || grid.set(key, []).get(key)).push(k); return k;
  };
  const seen = new Set(), edges = [];
  segs.forEach((s, i) => {
    const ts = [...new Set(cuts[i].map(t => Math.round(t * 1e12) / 1e12))].sort((a, b) => a - b);
    let prev = null;
    for (const t of ts) {
      const v = vid(s[0] + t * (s[2] - s[0]), s[1] + t * (s[3] - s[1]));
      if (prev !== null && prev !== v) { const key = prev < v ? prev + '_' + v : v + '_' + prev; if (!seen.has(key)) { seen.add(key); edges.push([prev, v]); } }
      prev = v;
    }
  });
  return { verts, edges };
}

// ---------- 2. Quadtree suurusväli ----------
function buildMesh(model, o) {
  const shapes = model.shapes;
  const segs = [];
  for (const s of shapes) for (const ring of [s.pts, ...(s.holes || [])]) for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (a[0] !== b[0] || a[1] !== b[1]) segs.push([a[0], a[1], b[0], b[1]]); }
  for (const l of model.bcLines) if (l.a[0] !== l.b[0] || l.a[1] !== l.b[1]) segs.push([l.a[0], l.a[1], l.b[0], l.b[1]]);
  for (const v of (model.vbs || [])) for (let i = 0; i + 1 < (v.pts || []).length; i++) { const a = v.pts[i], b = v.pts[i + 1]; if (a[0] !== b[0] || a[1] !== b[1]) segs.push([a[0], a[1], b[0], b[1]]); }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of segs) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); }
  const D = Math.hypot(x1 - x0, y1 - y0) || 1;
  const tol = Math.max(1e-6 * D, 1e-4);
  const A = arrangement(segs, tol);
  const V = A.verts, E = A.edges;
  const hmax = o.hmax || D / 20, hmin = o.hmin || D / 600;
  const refine = o.refinePts || []; // [x, y, size]
  // juur-ruut
  const S = Math.max(x1 - x0, y1 - y0) * 1.02 + 2 * hmin, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const root = { x: cx - S / 2, y: cy - S / 2, s: S, e: E.map((_, i) => i), r: refine.map((_, i) => i), k: null };
  const ex = c => [c.x - 0.02 * c.s, c.y - 0.02 * c.s, c.x + c.s * 1.02, c.y + c.s * 1.02];
  const segHits = (ei, b) => { // lõik vs ristkülik
    const [a, c] = [V[E[ei][0]], V[E[ei][1]]];
    if (Math.max(a[0], c[0]) < b[0] || Math.min(a[0], c[0]) > b[2] || Math.max(a[1], c[1]) < b[1] || Math.min(a[1], c[1]) > b[3]) return false;
    const f = (x, y) => (c[0] - a[0]) * (y - a[1]) - (c[1] - a[1]) * (x - a[0]);
    const v = [f(b[0], b[1]), f(b[2], b[1]), f(b[0], b[3]), f(b[2], b[3])];
    return !(v.every(q => q > 0) || v.every(q => q < 0));
  };
  const lineKey = ei => { const a = V[E[ei][0]], c = V[E[ei][1]]; let dx = c[0] - a[0], dy = c[1] - a[1]; const L = Math.hypot(dx, dy); dx /= L; dy /= L; if (dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0)) { dx = -dx; dy = -dy; } return [dx, dy, -dy * a[0] + dx * a[1]]; };
  const lk = E.map((_, i) => lineKey(i));
  const distinctLines = es => {
    if (es.length < 2) return es.length;
    const f = lk[es[0]];
    for (const ei of es) { const g = lk[ei]; if (Math.abs(g[0] - f[0]) > 1e-6 || Math.abs(g[1] - f[1]) > 1e-6 || Math.abs(g[2] - f[2]) > tol * 10) return 2; }
    return 1;
  };
  const leaves = [];
  const split = c => {
    const h = c.s / 2; c.k = [];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const ch = { x: c.x + dx * h, y: c.y + dy * h, s: h, k: null, p: c };
      const b = ex(ch);
      ch.e = c.e.filter(ei => segHits(ei, b));
      ch.r = c.r.filter(ri => refine[ri][0] >= b[0] && refine[ri][0] <= b[2] && refine[ri][1] >= b[1] && refine[ri][1] <= b[3]);
      c.k.push(ch);
    }
    c.e = null; c.r = null;
  };
  const need = c => {
    if (c.s > hmax) return true;
    if (c.s <= hmin * 1.0001) return false;
    if (distinctLines(c.e) >= 2) return true;
    for (const ri of c.r) if (refine[ri][2] < c.s) return true;
    return false;
  };
  const stack = [root];
  while (stack.length) { const c = stack.pop(); if (need(c)) { split(c); stack.push(...c.k); } }
  // 2:1 tasakaal
  const find = (x, y) => { let c = root; if (x < c.x || y < c.y || x > c.x + c.s || y > c.y + c.s) return null; while (c.k) { const h = c.s / 2; c = c.k[(x >= c.x + h ? 1 : 0) + (y >= c.y + h ? 2 : 0)]; } return c; };
  let changed = true, guard = 0;
  while (changed && guard++ < 50) {
    changed = false;
    const ls = []; const coll = c => { if (c.k) c.k.forEach(coll); else ls.push(c); }; coll(root);
    for (const c of ls) {
      if (c.k) continue; const e = c.s * 0.01;
      for (const [px, py] of [[c.x - e, c.y + c.s / 2], [c.x + c.s + e, c.y + c.s / 2], [c.x + c.s / 2, c.y - e], [c.x + c.s / 2, c.y + c.s + e], [c.x - e, c.y - e], [c.x + c.s + e, c.y - e], [c.x - e, c.y + c.s + e], [c.x + c.s + e, c.y + c.s + e]]) {
        const nb = find(px, py); if (nb && !nb.k && nb.s > 2.0001 * c.s) { split(nb); changed = true; }
      }
    }
  }
  const allLeaves = []; const coll = c => { if (c.k) c.k.forEach(coll); else allLeaves.push(c); }; coll(root);
  const sizeAt = (x, y) => { const c = find(x, y); return c ? c.s : hmax; };

  // ---------- 3. Punktid ----------
  const P = [], key = new Map(), q = tol * 2;
  const addPt = (x, y) => { const k = Math.round(x / q) + ',' + Math.round(y / q); if (key.has(k)) return key.get(k); key.set(k, P.length); P.push([x, y]); return P.length - 1; };
  V.forEach(v => addPt(v[0], v[1]));
  // piirijooned tükeldatakse kohaliku suuruse järgi
  const cons = [];
  for (const [ia, ib] of E) {
    const a = V[ia], b = V[ib], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ts = [0]; let t = 0;
    while (t < 1) {
      const x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
      const st = Math.min(sizeAt(x, y), sizeAt(a[0] + Math.min(1, t + 0.5 * sizeAt(x, y) / L) * (b[0] - a[0]), a[1] + Math.min(1, t + 0.5 * sizeAt(x, y) / L) * (b[1] - a[1]))) * 0.9;
      t += st / L; if (t < 1 - 0.3 * st / L) ts.push(t); else break;
    }
    ts.push(1);
    let prev = addPt(a[0], a[1]);
    for (let k = 1; k < ts.length; k++) {
      const id = k === ts.length - 1 ? addPt(b[0], b[1]) : addPt(a[0] + ts[k] * (b[0] - a[0]), a[1] + ts[k] * (b[1] - a[1]));
      if (id !== prev) cons.push([prev, id]); prev = id;
    }
  }
  // quadtree nurgad, mis ei ole liiga lähedal piirijoonele
  const segDist = (px, py, ei) => { const a = V[E[ei][0]], b = V[E[ei][1]], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = ((px - a[0]) * dx + (py - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py); };
  for (const c of allLeaves) {
    for (const [px, py] of [[c.x, c.y], [c.x + c.s, c.y], [c.x, c.y + c.s], [c.x + c.s, c.y + c.s], [c.x + c.s / 2, c.y + c.s / 2]]) {
      if (px < x0 - c.s || px > x1 + c.s || py < y0 - c.s || py > y1 + c.s) continue;
      const cells = [find(px - 1e-9, py - 1e-9), find(px + 1e-9, py + 1e-9), find(px - 1e-9, py + 1e-9), find(px + 1e-9, py - 1e-9)].filter(Boolean);
      const loc = Math.min(...cells.map(z => z.s));
      let near = false;
      for (const z of cells) { for (const ei of (z.e || [])) if (segDist(px, py, ei) < 0.45 * loc) { near = true; break; } if (near) break; }
      if (!near) addPt(px, py);
    }
  }
  // ---------- 4. Piiratud Delaunay ----------
  const flat = new Float64Array(P.length * 2); P.forEach((p, i) => { flat[2 * i] = p[0]; flat[2 * i + 1] = p[1]; });
  const del = new Delaunator(flat);
  const con = new Constrainautor(del);
  for (const [a, b] of cons) { try { con.constrainOne(a, b); } catch (e) { /* kollineaarne / juba olemas */ } }
  const T = del.triangles;
  // materjal kolmnurga raskuskeskmes (hiljem joonistatud kujund peal)
  const matIdx = new Map(model.materials.map((m, i) => [m.id, i]));
  const tri = [], tmat = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = P[T[t]], b = P[T[t + 1]], c = P[T[t + 2]];
    const ar = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(ar) < 1e-12) continue;
    const gx = (a[0] + b[0] + c[0]) / 3, gy = (a[1] + b[1] + c[1]) / 3;
    let m = -1;
    for (let si = shapes.length - 1; si >= 0; si--) if (inShape(gx, gy, shapes[si])) { m = matIdx.has(shapes[si].mat) ? matIdx.get(shapes[si].mat) : -1; break; }
    if (m < 0) continue;
    if (ar > 0) tri.push(T[t], T[t + 1], T[t + 2]); else tri.push(T[t], T[t + 2], T[t + 1]);
    tmat.push(m);
  }
  return { P, tri: Int32Array.from(tri), tmat: Int32Array.from(tmat), D, tol, hmin, hmax, bbox: [x0, y0, x1, y1] };
}

// ---------- 5. FEM lahendus ----------
function solveOn(mesh, model, opt = {}) {
  const { P, tri, tmat } = mesh, nT = tmat.length;
  const k = model.materials.map(m => +m.lambda);
  // kasutatud sõlmed
  const used = new Int32Array(P.length).fill(-1); let nN = 0;
  for (let i = 0; i < tri.length; i++) if (used[tri[i]] < 0) used[tri[i]] = nN++;
  let X = new Float64Array(nN), Y = new Float64Array(nN);
  for (let i = 0; i < P.length; i++) if (used[i] >= 0) { X[used[i]] = P[i][0]; Y[used[i]] = P[i][1]; }
  const t3 = new Int32Array(tri.length); for (let i = 0; i < tri.length; i++) t3[i] = used[tri[i]];
  // ---- õhuke kiht (aurutõke) joonena: sõlmed joonel dubleeritakse, pooled seotakse juhtivusega 1/sd ----
  const ifaces = [];
  const mem = (opt.membranes || []).filter(v => v.pts && v.pts.length >= 2 && +v.sd > 0);
  if (mem.length) {
    const n0 = nN, key0 = (a, b) => a < b ? a * n0 + b : b * n0 + a, e2t = new Map();
    for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const k = key0(t3[3 * t + e], t3[3 * t + (e + 1) % 3]); const l = e2t.get(k); if (l) l.push(t); else e2t.set(k, [t]); }
    const tolM = Math.max(mesh.tol * 20, 2e-4 * mesh.D);
    const segOn = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; if (!L2) return false; const t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2; if (t < -1e-6 || t > 1 + 1e-6) return false; return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y) <= tolM; };
    const memE = [], memKey = new Set(), bnd = new Set();
    for (const [k, ts] of e2t) {
      const a = Math.floor(k / n0), b = k % n0;
      if (ts.length === 1) { bnd.add(a); bnd.add(b); continue; }
      found: for (const v of mem) for (let i = 0; i + 1 < v.pts.length; i++) {
        const p = v.pts[i], q = v.pts[i + 1];
        if (segOn(X[a], Y[a], p, q) && segOn(X[b], Y[b], p, q)) { memE.push({a, b, sd: +v.sd, ts}); memKey.add(k); break found; }
      }
    }
    const deg = new Map(); for (const e of memE) { deg.set(e.a, (deg.get(e.a) || 0) + 1); deg.set(e.b, (deg.get(e.b) || 0) + 1); }
    const split = [...deg.keys()].filter(n => deg.get(n) >= 2 || bnd.has(n));
    const nodeTris = new Map(split.map(n => [n, []]));
    for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) { const l = nodeTris.get(t3[3 * t + e]); if (l) l.push(t); }
    const orig = t3.slice(), xs = Array.from(X), ys = Array.from(Y);
    for (const n of split) {
      const ts = nodeTris.get(n), par = new Map(ts.map(t => [t, t]));
      const f = t => { while (par.get(t) !== t) t = par.get(t); return t; };
      for (const t of ts) for (let e = 0; e < 3; e++) { const m = orig[3 * t + e]; if (m === n || memKey.has(key0(n, m))) continue; for (const u of e2t.get(key0(n, m))) if (u !== t && par.has(u)) par.set(f(u), f(t)); }
      const groups = new Map(); for (const t of ts) { const g = f(t); (groups.get(g) || groups.set(g, []).get(g)).push(t); }
      let first = true;
      for (const g of groups.values()) { if (first) { first = false; continue; } const id = xs.length; xs.push(X[n]); ys.push(Y[n]); for (const t of g) for (let e = 0; e < 3; e++) if (orig[3 * t + e] === n) t3[3 * t + e] = id; }
    }
    const cur = (t, n) => { for (let e = 0; e < 3; e++) if (orig[3 * t + e] === n) return t3[3 * t + e]; return n; };
    for (const e of memE) {
      const [t1, t2] = e.ts, L = Math.hypot(X[e.b] - X[e.a], Y[e.b] - Y[e.a]) / 1000;
      ifaces.push([cur(t1, e.a), cur(t1, e.b), cur(t2, e.a), cur(t2, e.b), L / e.sd / 6]);
    }
    if (xs.length > nN) { nN = xs.length; X = Float64Array.from(xs); Y = Float64Array.from(ys); }
  }
  // servad: piiriservad (üks kolmnurk)
  const edgeMap = new Map();
  for (let t = 0; t < nT; t++) for (let e = 0; e < 3; e++) {
    const a = t3[3 * t + e], b = t3[3 * t + (e + 1) % 3], key = a < b ? a * nN + b : b * nN + a;
    const v = edgeMap.get(key); if (v === undefined) edgeMap.set(key, t); else edgeMap.set(key, -1 - v - 1); // -2.. = kaks
  }
  // piirtingimused: piirisserv peab olema piirijoone peal ja sellega paralleelne
  const bcs = model.bcs, bcById = new Map(bcs.map((b, i) => [b.id, i]));
  const lines = model.bcLines.filter(l => bcById.has(l.bc)).map(l => ({ a: l.a, b: l.b, bi: bcById.get(l.bc) }));
  const tolB = Math.max(mesh.tol * 20, 1e-3 * mesh.D * 0.2);
  const onLine = (x, y, L) => { const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], L2 = dx * dx + dy * dy; const t = ((x - L.a[0]) * dx + (y - L.a[1]) * dy) / L2; if (t < -1e-6 || t > 1 + 1e-6) return false; return Math.hypot(L.a[0] + t * dx - x, L.a[1] + t * dy - y) <= tolB; };
  const bEdges = []; // [a, b, bcIndex, len]
  for (const [key, v] of edgeMap) {
    if (v < 0) continue;
    const a = Math.floor(key / nN), b = key % nN;
    for (const L of lines) {
      if (bcs[L.bi].adiabatic) continue;
      if (onLine(X[a], Y[a], L) && onLine(X[b], Y[b], L)) {
        const ex = X[b] - X[a], ey = Y[b] - Y[a], lx = L.b[0] - L.a[0], ly = L.b[1] - L.a[1];
        if (Math.abs(ex * ly - ey * lx) / (Math.hypot(ex, ey) * Math.hypot(lx, ly)) > 0.2) continue;
        bEdges.push([a, b, L.bi, Math.hypot(ex, ey) / 1000]); break;
      }
    }
  }
  if (!bEdges.length) throw new Error('Ühelegi servale pole määratud temperatuuriga piirtingimust.');
  // sidusad osad ilma piirtingimuseta välja
  const parent = new Int32Array(nN).map((_, i) => i);
  const fnd = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let t = 0; t < nT; t++) { const a = fnd(t3[3 * t]), b = fnd(t3[3 * t + 1]), c = fnd(t3[3 * t + 2]); parent[b] = a; parent[fnd(c)] = a; }
  for (const q of ifaces) { parent[fnd(q[2])] = fnd(q[0]); parent[fnd(q[3])] = fnd(q[1]); }
  const hasBC = new Set(bEdges.map(e => fnd(e[0])));
  const active = new Uint8Array(nT); let droppedArea = 0;
  for (let t = 0; t < nT; t++) {
    const a = t3[3 * t], b = t3[3 * t + 1], c = t3[3 * t + 2];
    const ar = ((X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a])) / 2;
    if (hasBC.has(fnd(a))) active[t] = 1; else droppedArea += ar;
  }
  // koostamine (CSR)
  const dir = new Float64Array(nN).fill(NaN), dirBC = new Int32Array(nN).fill(-1);
  for (const [a, b, bi] of bEdges) if (!(bcs[bi].Rs > 0)) { dir[a] = bcs[bi].T; dir[b] = bcs[bi].T; dirBC[a] = bi; dirBC[b] = bi; }
  const rows = Array.from({ length: nN }, () => new Map());
  const rhs = new Float64Array(nN);
  const add = (i, j, v) => { const r = rows[i]; r.set(j, (r.get(j) || 0) + v); };
  const grads = new Float64Array(nT * 6), areas = new Float64Array(nT);
  for (let t = 0; t < nT; t++) {
    if (!active[t]) continue;
    const n = [t3[3 * t], t3[3 * t + 1], t3[3 * t + 2]];
    const x = n.map(i => X[i] / 1000), y = n.map(i => Y[i] / 1000);
    const A2 = (x[1] - x[0]) * (y[2] - y[0]) - (y[1] - y[0]) * (x[2] - x[0]);
    const b = [y[1] - y[2], y[2] - y[0], y[0] - y[1]], c = [x[2] - x[1], x[0] - x[2], x[1] - x[0]];
    areas[t] = A2 / 2;
    for (let i = 0; i < 3; i++) { grads[6 * t + 2 * i] = b[i] / A2; grads[6 * t + 2 * i + 1] = c[i] / A2; }
    const kk = k[tmat[t]] / (2 * A2);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) add(n[i], n[j], kk * (b[i] * b[j] + c[i] * c[j]));
  }
  for (const [a, b, bi, L] of bEdges) {
    const bc = bcs[bi]; if (!(bc.Rs > 0)) continue;
    const h = 1 / bc.Rs;
    add(a, a, h * L / 3); add(b, b, h * L / 3); add(a, b, h * L / 6); add(b, a, h * L / 6);
    rhs[a] += h * bc.T * L / 2; rhs[b] += h * bc.T * L / 2;
  }
  for (const [a1, b1, a2, b2, c] of ifaces) {
    const A = [a1, b1], B = [a2, b2], w = [[2, 1], [1, 2]];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const v = c * w[i][j]; add(A[i], A[j], v); add(B[i], B[j], v); add(A[i], B[j], -v); add(B[i], A[j], -v); }
  }
  const rowPtr = new Int32Array(nN + 1); for (let i = 0; i < nN; i++) rowPtr[i + 1] = rowPtr[i] + rows[i].size;
  const col = new Int32Array(rowPtr[nN]), val = new Float64Array(rowPtr[nN]);
  for (let i = 0; i < nN; i++) { let p = rowPtr[i]; for (const [j, v] of rows[i]) { col[p] = j; val[p] = v; p++; } }
  // aktiivsed muutujad
  const isFree = new Uint8Array(nN); for (let i = 0; i < nN; i++) isFree[i] = rows[i].size > 0 && isNaN(dir[i]) ? 1 : 0;
  const T = new Float64Array(nN); let Tavg = 0, cnt = 0;
  for (const [a, b, bi] of bEdges) { Tavg += bcs[bi].T; cnt++; }
  Tavg /= cnt; for (let i = 0; i < nN; i++) T[i] = isNaN(dir[i]) ? Tavg : dir[i];
  const b = new Float64Array(nN);
  for (let i = 0; i < nN; i++) { if (!isFree[i]) continue; let s = rhs[i]; for (let p = rowPtr[i]; p < rowPtr[i + 1]; p++) { const j = col[p]; if (!isFree[j] && !isNaN(dir[j])) s -= val[p] * dir[j]; } b[i] = s; }
  const diag = new Float64Array(nN);
  for (let i = 0; i < nN; i++) for (let p = rowPtr[i]; p < rowPtr[i + 1]; p++) if (col[p] === i) diag[i] = val[p];
  const mul = (x, y) => { for (let i = 0; i < nN; i++) { if (!isFree[i]) { y[i] = 0; continue; } let s = 0; for (let p = rowPtr[i]; p < rowPtr[i + 1]; p++) { const j = col[p]; if (isFree[j]) s += val[p] * x[j]; } y[i] = s; } };
  const r = new Float64Array(nN), z = new Float64Array(nN), pv = new Float64Array(nN), Ap = new Float64Array(nN);
  mul(T, Ap); let bn = 0;
  for (let i = 0; i < nN; i++) if (isFree[i]) { r[i] = b[i] - Ap[i]; bn += b[i] * b[i]; }
  bn = Math.sqrt(bn) || 1;
  let rz = 0; for (let i = 0; i < nN; i++) { z[i] = isFree[i] ? r[i] / diag[i] : 0; pv[i] = z[i]; rz += r[i] * z[i]; }
  let it = 0, res = 1; const maxIt = opt.maxIt || 50000, tolCG = opt.tol || 1e-11;
  for (; it < maxIt; it++) {
    mul(pv, Ap); let pAp = 0; for (let i = 0; i < nN; i++) pAp += pv[i] * Ap[i];
    const al = rz / pAp; let rr = 0;
    for (let i = 0; i < nN; i++) { if (!isFree[i]) continue; T[i] += al * pv[i]; r[i] -= al * Ap[i]; rr += r[i] * r[i]; }
    res = Math.sqrt(rr) / bn; if (res < tolCG) break;
    let rzn = 0; for (let i = 0; i < nN; i++) { z[i] = isFree[i] ? r[i] / diag[i] : 0; rzn += r[i] * z[i]; }
    const be = rzn / rz; rz = rzn; for (let i = 0; i < nN; i++) pv[i] = z[i] + be * pv[i];
  }
  // ---------- järeltöötlus ----------
  const perBC = bcs.map(bc => ({ id: bc.id, name: bc.name, T: bc.T, Q: 0, Tsmin: Infinity, Tsmax: -Infinity, minAt: null, len: 0 }));
  const usedBC = new Set();
  for (const [a, b, bi, L] of bEdges) {
    const bc = bcs[bi], R = perBC[bi]; usedBC.add(bi);
    R.len += L;
    if (bc.Rs > 0) R.Q += (1 / bc.Rs) * L * ((T[a] + T[b]) / 2 - bc.T);
    for (const n of [a, b]) { if (T[n] < R.Tsmin) { R.Tsmin = T[n]; R.minAt = [X[n], Y[n]]; } if (T[n] > R.Tsmax) R.Tsmax = T[n]; }
  }
  // Dirichlet: reaktsioonid
  if (bEdges.some(e => !(bcs[e[2]].Rs > 0))) {
    for (let i = 0; i < nN; i++) {
      if (dirBC[i] < 0) continue; let s = -rhs[i];
      for (let p = rowPtr[i]; p < rowPtr[i + 1]; p++) s += val[p] * T[col[p]];
      perBC[dirBC[i]].Q -= s;
    }
  }
  const usedB = perBC.filter((p, i) => usedBC.has(i) && !bcs[i].adiabatic);
  const Ti = Math.max(...usedB.map(b => b.T)), Te = Math.min(...usedB.map(b => b.T));
  const Qin = usedB.filter(b => b.T === Ti).reduce((s, b) => s - b.Q, 0);
  const out = { method: 'fem', X, Y, t3, tmat, active, T, nN, nT: active.reduce((s, v) => s + v, 0), iterations: it, residual: res, perBC: usedB, Ti, Te, Qin,
    L2D: Ti > Te ? Qin / (Ti - Te) : NaN, balance: usedB.reduce((s, b) => s + b.Q, 0), droppedArea, grads, areas, bEdges };
  const inside = usedB.filter(b => b.T === Ti);
  if (inside.length && Ti > Te) { const ts = Math.min(...inside.map(b => b.Tsmin)); out.Tsi_min = ts; out.minAt = inside.find(b => b.Tsmin === ts).minAt; out.fRsi = (ts - Te) / (Ti - Te); }
  let Tmin = Infinity, Tmax = -Infinity; for (let t = 0; t < nT; t++) if (active[t]) for (let e = 0; e < 3; e++) { const v = T[t3[3 * t + e]]; if (v < Tmin) Tmin = v; if (v > Tmax) Tmax = v; }
  out.Tmin = Tmin; out.Tmax = Tmax;
  return out;
}

// ---------- 6. Veahinnang (vookiiruse hüpped servadel) ----------
function errorIndicator(sol, model) {
  const { t3, T, X, Y, tmat, active, grads } = sol, nT = tmat.length, nN = sol.nN;
  const k = model.materials.map(m => +m.lambda);
  const q = new Float64Array(nT * 2);
  for (let t = 0; t < nT; t++) { if (!active[t]) continue; let gx = 0, gy = 0; for (let i = 0; i < 3; i++) { gx += grads[6 * t + 2 * i] * T[t3[3 * t + i]]; gy += grads[6 * t + 2 * i + 1] * T[t3[3 * t + i]]; } q[2 * t] = -k[tmat[t]] * gx; q[2 * t + 1] = -k[tmat[t]] * gy; }
  const eta = new Float64Array(nT), em = new Map();
  for (let t = 0; t < nT; t++) if (active[t]) for (let e = 0; e < 3; e++) {
    const a = t3[3 * t + e], b = t3[3 * t + (e + 1) % 3], key = a < b ? a * nN + b : b * nN + a;
    const o = em.get(key);
    if (o === undefined) { em.set(key, t); continue; }
    const nx = (Y[b] - Y[a]) / 1000, ny = -(X[b] - X[a]) / 1000, L = Math.hypot(nx, ny);
    const jump = ((q[2 * t] - q[2 * o]) * nx + (q[2 * t + 1] - q[2 * o + 1]) * ny) / L;
    const v = L * L * jump * jump; eta[t] += v / 2; eta[o] += v / 2;
  }
  return eta;
}

// ---------- 7. Peafunktsioon ----------
export function solveFEM(model, opts = {}) {
  if (!model.shapes.length) throw new Error('Mudelis pole ühtegi kujundit.');
  const lvl = { normal: { div: 400, passes: 2 }, fine: { div: 1000, passes: 3 }, ultra: { div: 2500, passes: 4 } }[opts.quality || 'normal'] || { div: 400, passes: 2 };
  let mesh = opts.mesh || null, sol = null, refinePts = [], hist = [];
  const t0 = Date.now();
  if (mesh) sol = solveOn(mesh, model, opts);
  else {
    let D = 0; { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const s of model.shapes) for (const p of s.pts) { a[0] = Math.min(a[0], p[0]); a[1] = Math.min(a[1], p[1]); a[2] = Math.max(a[2], p[0]); a[3] = Math.max(a[3], p[1]); } D = Math.hypot(a[2] - a[0], a[3] - a[1]); }
    const hmin0 = D / lvl.div, hminAbs = Math.max(D / 20000, 0.02);
    for (let pass = 0; pass <= lvl.passes; pass++) {
      mesh = buildMesh(model, { hmin: hmin0, hmax: D / 15, refinePts });
      sol = solveOn(mesh, model, opts);
      hist.push({ nodes: sol.nN, tris: sol.nT, Q: sol.Qin });
      if (pass === lvl.passes) break;
      if (pass > 0 && Math.abs(hist[pass].Q - hist[pass - 1].Q) / Math.abs(hist[pass].Q || 1) < (opts.qTol || 2e-4)) break;
      // tihenda 15 % suurima veaga kolmnurkadest
      const eta = errorIndicator(sol, model), idx = [...eta.keys()].filter(t => sol.active[t]).sort((a, b) => eta[b] - eta[a]);
      const nMark = Math.max(10, Math.floor(idx.length * 0.15));
      for (let m = 0; m < nMark; m++) {
        const t = idx[m], a = sol.t3[3 * t], b = sol.t3[3 * t + 1], c = sol.t3[3 * t + 2];
        const h = Math.max(Math.hypot(sol.X[a] - sol.X[b], sol.Y[a] - sol.Y[b]), Math.hypot(sol.X[b] - sol.X[c], sol.Y[b] - sol.Y[c]), Math.hypot(sol.X[c] - sol.X[a], sol.Y[c] - sol.Y[a]));
        refinePts.push([(sol.X[a] + sol.X[b] + sol.X[c]) / 3, (sol.Y[a] + sol.Y[b] + sol.Y[c]) / 3, Math.max(hminAbs, h / 2)]);
      }
    }
  }
  sol.mesh = mesh; sol.history = hist; sol.ms = Date.now() - t0;
  return sol;
}

// Väärtus punktis (x, y) mm: leiab kolmnurga ja interpoleerib
export function interpolator(sol) {
  const { X, Y, t3, active } = sol, nT = active.length;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < sol.nN; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const G = 128, cw = (x1 - x0) / G || 1, ch = (y1 - y0) / G || 1, bins = Array.from({ length: G * G }, () => []);
  for (let t = 0; t < nT; t++) {
    if (!active[t]) continue; const a = t3[3 * t], b = t3[3 * t + 1], c = t3[3 * t + 2];
    const i0 = Math.max(0, Math.floor((Math.min(X[a], X[b], X[c]) - x0) / cw)), i1 = Math.min(G - 1, Math.floor((Math.max(X[a], X[b], X[c]) - x0) / cw));
    const j0 = Math.max(0, Math.floor((Math.min(Y[a], Y[b], Y[c]) - y0) / ch)), j1 = Math.min(G - 1, Math.floor((Math.max(Y[a], Y[b], Y[c]) - y0) / ch));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * G + i].push(t);
  }
  return (x, y, field = sol.T) => {
    const i = Math.floor((x - x0) / cw), j = Math.floor((y - y0) / ch);
    if (i < 0 || j < 0 || i >= G || j >= G) return null;
    for (const t of bins[j * G + i]) {
      const a = t3[3 * t], b = t3[3 * t + 1], c = t3[3 * t + 2];
      const d = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c]);
      const l1 = ((Y[b] - Y[c]) * (x - X[c]) + (X[c] - X[b]) * (y - Y[c])) / d, l2 = ((Y[c] - Y[a]) * (x - X[c]) + (X[a] - X[c]) * (y - Y[c])) / d, l3 = 1 - l1 - l2;
      if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return { v: l1 * field[a] + l2 * field[b] + l3 * field[c], t, mat: sol.tmat[t] };
    }
    return null;
  };
}

// Rasterdab FEM lahenduse ühtlasele võrgule (kuvamine, isotermid, niiskusväli) – sama kuju mis ruutvõrgu lahendajal
export function rasterize(sol, model, fields = [sol.T], maxCells = 250000) {
  const { X, Y, t3, active } = sol;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of model.shapes) for (const p of s.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const W = x1 - x0, H = y1 - y0; const h = Math.sqrt(W * H / maxCells);
  const nx = Math.max(1, Math.ceil(W / h)), ny = Math.max(1, Math.ceil(H / h)), N = nx * ny;
  const matIdx = new Int32Array(N).fill(-1), outs = fields.map(() => new Float64Array(N));
  for (let t = 0; t < active.length; t++) {
    if (!active[t]) continue; const a = t3[3 * t], b = t3[3 * t + 1], c = t3[3 * t + 2];
    const i0 = Math.max(0, Math.floor((Math.min(X[a], X[b], X[c]) - x0) / h)), i1 = Math.min(nx - 1, Math.floor((Math.max(X[a], X[b], X[c]) - x0) / h));
    const j0 = Math.max(0, Math.floor((Math.min(Y[a], Y[b], Y[c]) - y0) / h)), j1 = Math.min(ny - 1, Math.floor((Math.max(Y[a], Y[b], Y[c]) - y0) / h));
    const d = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c]);
    for (let j = j0; j <= j1; j++) { const y = y0 + (j + 0.5) * h; for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * h;
      const l1 = ((Y[b] - Y[c]) * (x - X[c]) + (X[c] - X[b]) * (y - Y[c])) / d, l2 = ((Y[c] - Y[a]) * (x - X[c]) + (X[a] - X[c]) * (y - Y[c])) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const q = j * nx + i; matIdx[q] = sol.tmat[t];
      fields.forEach((f, fi) => { outs[fi][q] = l1 * f[a] + l2 * f[b] + l3 * f[c]; });
    } }
  }
  return { grid: { nx, ny, h, minX: x0, minY: y0 }, matIdx, fields: outs };
}

if (typeof window !== 'undefined') window.FEM = { solveFEM, interpolator, rasterize };
