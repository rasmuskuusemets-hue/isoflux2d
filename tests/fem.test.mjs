import { solveFEM, interpolator } from '../src/fem.mjs';
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'VIGA ') + m); if (!c) fail++; };
// 1. ruut, analüütiline lahend
const analytic = (x, y) => { let s = 0; for (let n = 1; n < 200; n += 2) s += 4 / (n * Math.PI) * Math.sin(n * Math.PI * x) * Math.exp(n * Math.PI * (y - 1)) * (1 - Math.exp(-2 * n * Math.PI * y)) / (1 - Math.exp(-2 * n * Math.PI)); return s; };
const L = 1000;
const m1 = { materials: [{ id: 'a', lambda: 1 }], shapes: [{ type: 'rect', mat: 'a', pts: [[0, 0], [L, 0], [L, L], [0, L]] }],
  bcs: [{ id: 'hot', T: 1, Rs: 0 }, { id: 'cold', T: 0, Rs: 0 }],
  bcLines: [{ a: [0, L], b: [L, L], bc: 'hot' }, { a: [0, 0], b: [L, 0], bc: 'cold' }, { a: [0, 0], b: [0, L], bc: 'cold' }, { a: [L, 0], b: [L, L], bc: 'cold' }] };
let t0 = Date.now(); const r1 = solveFEM(m1, { quality: 'fine' }); const ip1 = interpolator(r1);
console.log(`ruut: ${r1.nN} sõlme, ${r1.nT} kolmnurka, ${Date.now() - t0} ms, ajalugu ${JSON.stringify(r1.history.map(h => h.nodes))}`);
let maxE = 0; for (const [x, y] of [[0.5, 0.5], [0.25, 0.75], [0.5, 0.9], [0.1, 0.5], [0.75, 0.25], [0.9, 0.9]]) { const v = ip1(x * L, y * L).v; maxE = Math.max(maxE, Math.abs(v - analytic(x, y))); }
ok(maxE < 0.002, `ruut: suurim viga kontrollpunktides ${maxE.toFixed(5)} (< 0,002)`);
ok(Math.abs(r1.balance) < 1e-6, `ruut: energiabilanss ${r1.balance.toExponential(2)}`);
// 2. kihiline sein
const layers = [[200, 2.3], [150, 0.037], [10, 0.8], [0.2, 0.33]];
let x = 0; const shapes = [], mats = layers.map((l, i) => ({ id: 'm' + i, lambda: l[1] }));
layers.forEach((l, i) => { shapes.push({ type: 'rect', mat: 'm' + i, pts: [[x, 0], [x + l[0], 0], [x + l[0], 1000], [x, 1000]] }); x += l[0]; });
const m2 = { materials: mats, shapes, bcs: [{ id: 'in', T: 20, Rs: 0.13 }, { id: 'out', T: -20, Rs: 0.04 }], bcLines: [{ a: [0, 0], b: [0, 1000], bc: 'in' }, { a: [x, 0], b: [x, 1000], bc: 'out' }] };
const r2 = solveFEM(m2); const U = 1 / (0.13 + 0.04 + layers.reduce((s, l) => s + l[0] / 1000 / l[1], 0));
ok(Math.abs(r2.L2D - U) < 1e-6, `kihiline sein (sh 0,2 mm kile): U ${r2.L2D.toFixed(6)} vs ${U.toFixed(6)}`);
ok(Math.abs(r2.Tsi_min - (20 - 40 * U * 0.13)) < 1e-4, `kihiline sein: sisepinna temperatuur ${r2.Tsi_min.toFixed(4)}`);
// 3. aurutõke joonena: kahekihiline sein, kile kihtide vahel ja kihi sees
for (const [lab, xm] of [['kihtide piiril', 100], ['kihi sees', 160]]) {
  const mv = { materials: [{ id: 'a', lambda: 1 / 10 }, { id: 'b', lambda: 1 / 1.5 }],
    shapes: [{ type: 'rect', mat: 'a', pts: [[0, 0], [100, 0], [100, 1000], [0, 1000]] }, { type: 'rect', mat: 'b', pts: [[100, 0], [300, 0], [300, 1000], [100, 1000]] }],
    bcs: [{ id: 'i', T: 1200, Rs: 0 }, { id: 'e', T: 400, Rs: 0 }], bcLines: [{ a: [0, 0], b: [0, 1000], bc: 'i' }, { a: [300, 0], b: [300, 1000], bc: 'e' }],
    vbs: [{ id: 'v', pts: [[xm, 0], [xm, 1000]], sd: 20 }] };
  const rv = solveFEM(mv, { quality: 'normal', membranes: mv.vbs });
  const want = 800 / (0.1 * 10 + 0.2 * 1.5 + 20);
  ok(Math.abs(rv.Qin - want) / want < 1e-6, `aurutõke ${lab}: voog ${rv.Qin.toFixed(5)} vs ${want.toFixed(5)}`);
}
console.log(fail ? fail + ' testi ebaõnnestus' : 'Kõik FEM testid läbitud'); process.exit(fail ? 1 : 0);
