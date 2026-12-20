// EN ISO 10211:2017 – 2D valideerimisjuhtumid 1 ja 2. Nõue kehtib kolmnurkvõrgu (FEM) meetodile;
// ruutvõrgu tulemus trükitakse vaid teadmiseks (ei vasta õhukeste kihtide korral).
import { solveFEM, interpolator } from '../src/fem.mjs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { solve } = require('../src/solver.js');
let fail = 0; const out = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'VIGA ') + m); if (!c) fail++; };

// ---------- Juhtum 1: pool ruutsambast, λ = 1, pinnatemperatuurid antud ----------
// x 0…400 mm (x = 400 sümmeetriatelg), y 0…800 mm; vasak ja alumine serv 0 °C, ülemine 20 °C
const c1ref = [[.1,.1,.3],[.2,.1,.6],[.3,.1,.8],[.4,.1,.9],[.1,.2,.7],[.2,.2,1.4],[.3,.2,1.8],[.4,.2,1.9],[.1,.3,1.3],[.2,.3,2.3],[.3,.3,3.0],[.4,.3,3.2],
  [.1,.4,2.0],[.2,.4,3.6],[.3,.4,4.7],[.4,.4,5.0],[.1,.5,3.2],[.2,.5,5.6],[.3,.5,7.0],[.4,.5,7.5],[.1,.6,5.3],[.2,.6,8.6],[.3,.6,10.3],[.4,.6,10.8],[.1,.7,9.7],[.2,.7,13.4],[.3,.7,14.7],[.4,.7,15.1]];
const case1 = { materials: [{ id: 'k', lambda: 1 }], shapes: [{ type: 'rect', mat: 'k', pts: [[0, 0], [400, 0], [400, 800], [0, 800]] }],
  bcs: [{ id: 'c', T: 0, Rs: 0 }, { id: 'w', T: 20, Rs: 0 }],
  bcLines: [{ a: [0, 0], b: [0, 800], bc: 'c' }, { a: [0, 0], b: [400, 0], bc: 'c' }, { a: [0, 800], b: [400, 800], bc: 'w' }] };
// ---------- Juhtum 2: soojustatud sein alumiiniumi ja puitliistuga ----------
const case2 = { materials: [{ id: 'bet', lambda: 1.15 }, { id: 'puit', lambda: 0.12 }, { id: 'sooj', lambda: 0.029 }, { id: 'al', lambda: 230 }],
  shapes: [
    { type: 'rect', mat: 'sooj', pts: [[0, 0], [500, 0], [500, 41.5], [0, 41.5]] },
    { type: 'rect', mat: 'bet', pts: [[0, 41.5], [500, 41.5], [500, 47.5], [0, 47.5]] },
    { type: 'rect', mat: 'puit', pts: [[0, 36.5], [15, 36.5], [15, 41.5], [0, 41.5]] },
    { type: 'rect', mat: 'al', pts: [[0, 0], [500, 0], [500, 1.5], [0, 1.5]] },
    { type: 'rect', mat: 'al', pts: [[0, 0], [1.5, 0], [1.5, 36.5], [0, 36.5]] },
    { type: 'rect', mat: 'al', pts: [[0, 35], [15, 35], [15, 36.5], [0, 36.5]] }],
  bcs: [{ id: 'e', T: 0, Rs: 0.06 }, { id: 'i', T: 20, Rs: 0.11 }],
  bcLines: [{ a: [0, 47.5], b: [500, 47.5], bc: 'e' }, { a: [0, 0], b: [500, 0], bc: 'i' }] };
const c2ref = [['A', 0, 47.5, 7.1], ['B', 500, 47.5, 0.8], ['C', 0, 41.5, 7.9], ['D', 15, 41.5, 6.3], ['E', 500, 41.5, 0.8], ['F', 0, 36.5, 16.4], ['G', 15, 36.5, 16.3], ['H', 0, 0, 16.8], ['I', 500, 0, 18.3]];
const c2Q = 9.5;

const runs = [];
for (const q of ['normal', 'fine', 'ultra']) runs.push({ name: 'FEM ' + q, f: m => { const r = solveFEM(m, { quality: q }); const ip = interpolator(r); return { r, T: (x, y) => { const e = 1e-6; for (const [dx, dy] of [[e, e], [-e, e], [e, -e], [-e, -e], [0, 0]]) { const v = ip(x + dx, y + dy); if (v) return v.v; } return NaN; }, Q: r.Qin, n: `${r.nN} sõlme` }; } });
for (const h of [2, 1, 0.5]) runs.push({ name: `Ruutvõrk h=${h} mm (juhtum 2)`, only2: true, f: m => { const r = solve(m, { h }); return { r, T: (x, y) => { const s = r.sample(Math.min(Math.max(x, 1e-3), 499.999), Math.min(Math.max(y, 1e-3), 47.499)); return s ? s.T : NaN; }, Q: r.Qin, n: `${r.grid.nx}×${r.grid.ny}` }; } });

const res = {};
for (const R of runs) {
  if (!R.only2) {
    const a = R.f(case1); let mx = 0, worst = null;
    for (const [x, y, t] of c1ref) { const v = a.T(x * 1000, y * 1000), d = Math.abs(v - t); if (d > mx) { mx = d; worst = [x, y, v, t]; } }
    ok(mx <= 0.1, `Juhtum 1, ${R.name} (${a.n}): suurim erinevus 28 punktis ${mx.toFixed(3)} K (lubatud 0,1 K)`);
    res[R.name + '|1'] = mx;
  }
  const b = R.f(case2); let mx = 0; const row = [];
  for (const [n, x, y, t] of c2ref) { const v = b.T(x, y); row.push(`${n} ${v.toFixed(2)}`); mx = Math.max(mx, Math.abs(v - t)); }
  (R.only2 ? (c, m) => console.log((c ? 'info ' : 'info (ei vasta) ') + m) : ok)(mx <= 0.1 && Math.abs(b.Q - c2Q) <= 0.1, `Juhtum 2, ${R.name} (${b.n}): Φ ${b.Q.toFixed(3)} W/m (viide 9,5; lubatud ±0,1), temperatuurid max erinevus ${mx.toFixed(3)} K | ${row.join(', ')}`);
  res[R.name + '|2'] = { Q: b.Q, mx };
}
// võrgusõltumatus: Φ muutus täpse ja väga täpse vahel < 1 %
const q1 = res['FEM fine|2'].Q, q2 = res['FEM ultra|2'].Q;
ok(Math.abs(q1 - q2) / q2 < 0.01, `Võrgusõltumatus (juhtum 2): Φ täpne ${q1.toFixed(4)} vs väga täpne ${q2.toFixed(4)} W/m, erinevus ${(Math.abs(q1 - q2) / q2 * 100).toFixed(3)} % (< 1 %)`);
console.log(fail ? fail + ' kontrolli ebaõnnestus' : 'EN ISO 10211 lisa C juhtumid 1 ja 2 läbitud'); process.exit(fail ? 1 : 0);
