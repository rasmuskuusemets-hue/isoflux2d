// DXF (ASCII) lugemine ja tasandigraafi pindade leidmine.
const DXF = (() => {
  const UNIT_MM = {1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 0: 1};

  function pairs(text) {
    const L = text.split(/\r?\n/), out = [];
    for (let i = 0; i + 1 < L.length; i += 2) out.push([parseInt(L[i].trim(), 10), L[i + 1].trim()]);
    return out;
  }

  // Jaota olemiteks: [{type, g:[[code,val],...]}]
  function entitiesFrom(P, i, endMarkers) {
    const list = [];
    while (i < P.length) {
      const [c, v] = P[i];
      if (c === 0 && endMarkers.includes(v)) return {list, i};
      if (c === 0) {
        const e = {type: v, g: []}; i++;
        while (i < P.length && P[i][0] !== 0) { e.g.push(P[i]); i++; }
        list.push(e);
      } else i++;
    }
    return {list, i};
  }

  function parse(text) {
    const P = pairs(text);
    let units = 0;
    const blocks = {}; let ents = [];
    for (let i = 0; i < P.length; i++) {
      if (P[i][0] === 9 && P[i][1] === '$INSUNITS') { const n = P[i + 1]; if (n && n[0] === 70) units = parseInt(n[1], 10); }
      if (P[i][0] === 2 && P[i][1] === 'BLOCKS' && P[i - 1] && P[i - 1][1] === 'SECTION') {
        i++;
        while (i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC')) {
          if (P[i][0] === 0 && P[i][1] === 'BLOCK') {
            const hdr = []; i++;
            while (i < P.length && P[i][0] !== 0) { hdr.push(P[i]); i++; }
            const r = entitiesFrom(P, i, ['ENDBLK']); i = r.i;
            const name = val(hdr, 2) || val(hdr, 3);
            blocks[name] = {base: [num(hdr, 10), num(hdr, 20)], ents: r.list};
            while (i < P.length && P[i][0] !== 0) i++; // ENDBLK
            i++; while (i < P.length && P[i][0] !== 0) i++;
          } else i++;
        }
      }
      if (P[i] && P[i][0] === 2 && P[i][1] === 'ENTITIES' && P[i - 1] && P[i - 1][1] === 'SECTION') {
        const r = entitiesFrom(P, i + 1, ['ENDSEC']); ents = r.list; i = r.i;
      }
    }
    return {units, blocks, ents};
  }
  const val = (g, c) => { const x = g.find(p => p[0] === c); return x ? x[1] : undefined; };
  const num = (g, c, d = 0) => { const x = val(g, c); return x === undefined ? d : parseFloat(x); };

  function arcPts(cx, cy, r, a0, a1, ccw = true) { // radiaanides
    if (!ccw) { const t = a0; a0 = a1; a1 = t; }
    while (a1 <= a0) a1 += 2 * Math.PI;
    const n = Math.max(2, Math.ceil((a1 - a0) / (Math.PI / 18)));
    const out = []; for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return ccw ? out : out.reverse();
  }
  function bulgeSeg(p, q, b) {
    if (!b) return [q];
    const th = 4 * Math.atan(b), dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy);
    if (c < 1e-12) return [q];
    const r = c / (2 * Math.sin(th / 2));
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, h = r * Math.cos(th / 2);
    const nx = -dy / c, ny = dx / c;
    const cx = mx + nx * h, cy = my + ny * h;
    const a0 = Math.atan2(p[1] - cy, p[0] - cx), a1 = Math.atan2(q[1] - cy, q[0] - cx);
    const pts = arcPts(cx, cy, Math.abs(r), a0, a1, b > 0);
    return pts.slice(1);
  }
  function polyWithBulges(vs, closed) {
    if (!vs.length) return [];
    const out = [[vs[0].x, vs[0].y]];
    const n = vs.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) { const a = vs[i], b = vs[(i + 1) % n]; out.push(...bulgeSeg([a.x, a.y], [b.x, b.y], a.b || 0)); }
    if (closed && out.length > 1) { const f = out[0], l = out[out.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) out.pop(); }
    return out;
  }

  function hatchPaths(g) {
    const paths = []; let i = g.findIndex(p => p[0] === 91); if (i < 0) return paths;
    const np = parseInt(g[i][1], 10); i++;
    const at = c => { while (i < g.length && g[i][0] !== c) i++; return i < g.length ? g[i++][1] : undefined; };
    for (let k = 0; k < np && i < g.length; k++) {
      const flags = parseInt(at(92), 10);
      if (flags & 2) {
        const hasB = parseInt(at(72), 10), closed = parseInt(at(73), 10), nv = parseInt(at(93), 10); const vs = [];
        for (let j = 0; j < nv; j++) { const x = parseFloat(at(10)), y = parseFloat(at(20)); let b = 0; if (hasB && g[i] && g[i][0] === 42) { b = parseFloat(g[i][1]); i++; } vs.push({x, y, b}); }
        paths.push(polyWithBulges(vs, true));
      } else {
        const ne = parseInt(at(93), 10); const pts = [];
        for (let j = 0; j < ne; j++) {
          const t = parseInt(at(72), 10);
          if (t === 1) { const x1 = +at(10), y1 = +at(20), x2 = +at(11), y2 = +at(21); if (!pts.length) pts.push([x1, y1]); pts.push([x2, y2]); }
          else if (t === 2) { const cx = +at(10), cy = +at(20), r = +at(40), s = +at(50), e = +at(51), ccw = +at(73); const a = ccw ? arcPts(cx, cy, r, s * Math.PI / 180, e * Math.PI / 180, true) : arcPts(cx, cy, r, -s * Math.PI / 180, -e * Math.PI / 180, false); pts.push(...(pts.length ? a.slice(1) : a)); }
          else if (t === 3) { const cx = +at(10), cy = +at(20), mx = +at(11), my = +at(21), ratio = +at(40), s = +at(50), e = +at(51), ccw = +at(73); const R = Math.hypot(mx, my), rot = Math.atan2(my, mx); let a = arcPts(0, 0, 1, s * Math.PI / 180, e * Math.PI / 180, true); a = a.map(([u, v]) => { u *= R; v *= R * ratio * (ccw ? 1 : -1); return [cx + u * Math.cos(rot) - v * Math.sin(rot), cy + u * Math.sin(rot) + v * Math.cos(rot)]; }); pts.push(...(pts.length ? a.slice(1) : a)); }
          else if (t === 4) { at(94); at(73); at(74); const nk = parseInt(at(95), 10), nc = parseInt(at(96), 10); for (let q = 0; q < nk; q++) at(40); for (let q = 0; q < nc; q++) { const x = +at(10), y = +at(20); if (g[i] && g[i][0] === 42) i++; pts.push([x, y]); } }
        }
        if (pts.length >= 3) { const f = pts[0], l = pts[pts.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) pts.pop(); paths.push(pts); }
      }
      const nsrc = at(97); for (let q = 0; q < parseInt(nsrc || '0', 10); q++) if (g[i] && g[i][0] === 330) i++;
    }
    return paths;
  }

  // Tulemus: {regions:[{layer, pts, holes, src}], segs:[{layer, a, b}], units}
  function extract(doc) {
    const regions = [], lines = [];
    const xf = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2], T[3] * p[0] + T[4] * p[1] + T[5]];
    const mulT = (A, B) => [A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2], A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5]];
    const addPoly = (layer, pts, closed, T, src) => {
      const P = pts.map(p => xf(T, p));
      if (closed && P.length >= 3) regions.push({layer, pts: P, src});
      const n = P.length, m = closed ? n : n - 1;
      for (let k = 0; k < m; k++) lines.push({layer, a: P[k], b: P[(k + 1) % n]});
    };
    function walk(ents, T, depth, parentLayer) {
      for (let k = 0; k < ents.length; k++) {
        const e = ents[k], g = e.g;
        let layer = val(g, 8) || '0'; if (layer === '0' && parentLayer) layer = parentLayer;
        switch (e.type) {
          case 'LINE': addPoly(layer, [[num(g, 10), num(g, 20)], [num(g, 11), num(g, 21)]], false, T, 'LINE'); break;
          case 'LWPOLYLINE': {
            const vs = []; let cur = null;
            for (const [c, v] of g) { if (c === 10) { cur = {x: +v, y: 0, b: 0}; vs.push(cur); } else if (c === 20 && cur) cur.y = +v; else if (c === 42 && cur) cur.b = +v; }
            let closed = (parseInt(val(g, 70) || '0', 10) & 1) === 1;
            if (!closed && vs.length > 2) { const f = vs[0], l = vs[vs.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { vs.pop(); closed = true; } }
            addPoly(layer, polyWithBulges(vs, closed), closed, T, 'LWPOLYLINE'); break;
          }
          case 'POLYLINE': {
            const flags = parseInt(val(g, 70) || '0', 10); if (flags & (16 | 64)) break; // 3D võrgud vahele
            const vs = []; let j = k + 1;
            while (j < ents.length && ents[j].type === 'VERTEX') { const vg = ents[j].g; vs.push({x: num(vg, 10), y: num(vg, 20), b: num(vg, 42)}); j++; }
            k = j; // SEQEND
            let closed = (flags & 1) === 1;
            if (!closed && vs.length > 2) { const f = vs[0], l = vs[vs.length - 1]; if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { vs.pop(); closed = true; } }
            addPoly(layer, polyWithBulges(vs, closed), closed, T, 'POLYLINE'); break;
          }
          case 'CIRCLE': { const p = arcPts(num(g, 10), num(g, 20), num(g, 40), 0, 2 * Math.PI); p.pop(); addPoly(layer, p, true, T, 'CIRCLE'); break; }
          case 'ARC': addPoly(layer, arcPts(num(g, 10), num(g, 20), num(g, 40), num(g, 50) * Math.PI / 180, num(g, 51) * Math.PI / 180), false, T, 'ARC'); break;
          case 'SOLID': case 'TRACE': { const p = [[num(g, 10), num(g, 20)], [num(g, 11), num(g, 21)], [num(g, 13), num(g, 23)], [num(g, 12), num(g, 22)]]; addPoly(layer, p, true, T, 'SOLID'); break; }
          case 'HATCH': {
            const paths = hatchPaths(g).map(p => p.map(q => xf(T, q))).filter(p => p.length >= 3);
            // välimine kontuur + augud (sisemised kontuurid)
            paths.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
            const used = new Array(paths.length).fill(false);
            for (let a = 0; a < paths.length; a++) {
              if (used[a]) continue; used[a] = true;
              const holes = [];
              for (let b = a + 1; b < paths.length; b++) if (!used[b] && inside(paths[b][0], paths[a]) && !holes.some(h => inside(paths[b][0], h))) { holes.push(paths[b]); used[b] = true; }
              regions.push({layer, pts: paths[a], holes, src: 'HATCH'});
              for (const P of [paths[a], ...holes]) for (let q = 0; q < P.length; q++) lines.push({layer, a: P[q], b: P[(q + 1) % P.length]});
            }
            break;
          }
          case 'INSERT': {
            if (depth > 8) break;
            const b = doc.blocks[val(g, 2)]; if (!b) break;
            const sx = num(g, 41, 1), sy = num(g, 42, 1), rot = num(g, 50) * Math.PI / 180, px = num(g, 10), py = num(g, 20);
            const c = Math.cos(rot), s = Math.sin(rot);
            const L = [c * sx, -s * sy, px, s * sx, c * sy, py];
            const Bt = [1, 0, -b.base[0], 0, 1, -b.base[1]];
            walk(b.ents, mulT(T, mulT(L, Bt)), depth + 1, layer);
            break;
          }
        }
      }
    }
    walk(doc.ents, [1, 0, 0, 0, 1, 0], 0, null);
    return {regions, lines, units: doc.units};
  }

  function area(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return -a / 2; }
  function inside(pt, poly) {
    let r = false; const [x, y] = pt;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r; }
    return r;
  }

  // ---------- Tasandigraaf: joonelõigetest suletud pinnad ----------
  function faces(segs, tol) {
    // segs: [[x1,y1,x2,y2],...]
    const n = segs.length;
    const cuts = segs.map(s => [0, 1]);
    // ristumised ja T-ühendused
    const bb = segs.map(s => [Math.min(s[0], s[2]) - tol, Math.min(s[1], s[3]) - tol, Math.max(s[0], s[2]) + tol, Math.max(s[1], s[3]) + tol]);
    const order = [...segs.keys()].sort((a, b) => bb[a][0] - bb[b][0]);
    for (let oi = 0; oi < n; oi++) {
      const i = order[oi], A = segs[i], Bi = bb[i];
      for (let oj = oi + 1; oj < n; oj++) {
        const j = order[oj]; if (bb[j][0] > Bi[2]) break;
        if (bb[j][1] > Bi[3] || bb[j][3] < Bi[1]) continue;
        const B = segs[j];
        const r = [A[2] - A[0], A[3] - A[1]], s = [B[2] - B[0], B[3] - B[1]];
        const den = r[0] * s[1] - r[1] * s[0];
        const Lr = Math.hypot(r[0], r[1]), Ls = Math.hypot(s[0], s[1]);
        if (Math.abs(den) > 1e-12 * Lr * Ls) {
          const qp = [B[0] - A[0], B[1] - A[1]];
          const t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den;
          const et = tol / Lr, eu = tol / Ls;
          if (t > -et && t < 1 + et && u > -eu && u < 1 + eu) { cuts[i].push(Math.min(1, Math.max(0, t))); cuts[j].push(Math.min(1, Math.max(0, u))); }
        }
        // otspunktid teise lõigu peal (ka kollineaarsed)
        const proj = (P, S, Ls2) => { const dx = S[2] - S[0], dy = S[3] - S[1]; const t = ((P[0] - S[0]) * dx + (P[1] - S[1]) * dy) / Ls2; if (t <= 0 || t >= 1) return null; const d = Math.hypot(S[0] + t * dx - P[0], S[1] + t * dy - P[1]); return d < tol ? t : null; };
        for (const P of [[B[0], B[1]], [B[2], B[3]]]) { const t = proj(P, A, Lr * Lr); if (t !== null) cuts[i].push(t); }
        for (const P of [[A[0], A[1]], [A[2], A[3]]]) { const t = proj(P, B, Ls * Ls); if (t !== null) cuts[j].push(t); }
      }
    }
    // tipud (ühendatud tolerantsiga)
    const verts = [], grid = new Map(), q = tol;
    const vid = (x, y) => {
      const gx = Math.round(x / q), gy = Math.round(y / q);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = grid.get((gx + a) + ',' + (gy + b)); if (l) for (const k of l) if (Math.hypot(verts[k][0] - x, verts[k][1] - y) <= tol) return k; }
      const k = verts.length; verts.push([x, y]); const key = gx + ',' + gy; (grid.get(key) || grid.set(key, []).get(key)).push(k); return k;
    };
    const edgeSet = new Set(), edges = [];
    segs.forEach((s, i) => {
      const ts = [...new Set(cuts[i].map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
      let prev = null;
      for (const t of ts) {
        const v = vid(s[0] + t * (s[2] - s[0]), s[1] + t * (s[3] - s[1]));
        if (prev !== null && prev !== v) { const key = prev < v ? prev + '_' + v : v + '_' + prev; if (!edgeSet.has(key)) { edgeSet.add(key); edges.push([prev, v]); } }
        prev = v;
      }
    });
    // pooledged
    const out = verts.map(() => []);
    edges.forEach(([a, b]) => { out[a].push(b); out[b].push(a); });
    const ang = (a, b) => Math.atan2(verts[b][1] - verts[a][1], verts[b][0] - verts[a][0]);
    out.forEach((l, a) => l.sort((p, q) => ang(a, p) - ang(a, q)));
    const visited = new Set(), res = [];
    for (const [a0, b0] of edges) for (const [u0, v0] of [[a0, b0], [b0, a0]]) {
      if (visited.has(u0 + '>' + v0)) continue;
      const loop = []; let u = u0, v = v0, guard = 0;
      while (!visited.has(u + '>' + v) && guard++ < 200000) {
        visited.add(u + '>' + v); loop.push(u);
        const l = out[v], idx = l.indexOf(u);
        const w = l[(idx - 1 + l.length) % l.length];
        u = v; v = w;
      }
      if (loop.length >= 3) { const pts = loop.map(k => verts[k]); const A = area(pts); if (A > tol * tol) res.push({pts, area: A}); }
    }
    return res;
  }

  function interiorPoint(poly) {
    // punkt kindlasti hulknurga sees: horisontaalne kiir läbi keskkõrguse
    let y0 = Infinity, y1 = -Infinity; for (const p of poly) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (const f of [0.5, 0.37, 0.63, 0.21, 0.79, 0.1, 0.9]) {
      const y = y0 + (y1 - y0) * f, xs = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[j], b = poly[i]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
      xs.sort((p, q) => p - q);
      let best = null, bw = 0; for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > bw) { bw = xs[k + 1] - xs[k]; best = [(xs[k] + xs[k + 1]) / 2, y]; }
      if (best) return best;
    }
    return poly[0];
  }

  function simplify(pts, eps = 1e-6) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      if (Math.abs(cr) / L > eps) out.push(b);
    }
    return out.length >= 3 ? out : pts;
  }

  return {parse, extract, faces, interiorPoint, simplify, area, inside, UNIT_MM};
})();
if (typeof module !== 'undefined') module.exports = DXF;
