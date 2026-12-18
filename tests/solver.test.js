const { solve } = require('../src/solver.js');
let fail = 0;
function check(name, got, exp, tol) {
  const ok = Math.abs(got - exp) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'VIGA'} ${name}: ${got.toFixed(4)} (oodatud ${exp.toFixed(4)}, lubatud ±${tol})`);
}
// Test 1: ruut 1x1 m, ülaserv 1 °C, teised 0 °C, Rs=0 -> analüütiline lahend
function analytic(x, y) {
  let s = 0;
  for (let n = 1; n < 400; n += 2) s += 4 / (n * Math.PI) * Math.sin(n * Math.PI * x) * Math.sinh(n * Math.PI * (y - 1)) / Math.sinh(n * Math.PI) ;
  return s; // kasutame sinh(nπy)/sinh(nπ) asemel stabiilsemat kuju allpool
}
function analytic2(x, y) {
  let s = 0;
  for (let n = 1; n < 200; n += 2) s += 4 / (n * Math.PI) * Math.sin(n * Math.PI * x) * Math.exp(n * Math.PI * (y - 1)) * (1 - Math.exp(-2 * n * Math.PI * y)) / (1 - Math.exp(-2 * n * Math.PI));
  return s;
}
const L = 1000;
const m1 = {
  materials: [{ id: 'a', lambda: 1 }],
  shapes: [{ type: 'rect', mat: 'a', pts: [[0, 0], [L, 0], [L, L], [0, L]] }],
  bcs: [{ id: 'hot', T: 1, Rs: 0 }, { id: 'cold', T: 0, Rs: 0 }],
  bcLines: [{ a: [0, L], b: [L, L], bc: 'hot' }, { a: [0, 0], b: [L, 0], bc: 'cold' }, { a: [0, 0], b: [0, L], bc: 'cold' }, { a: [L, 0], b: [L, L], bc: 'cold' }]
};
const t0 = Date.now();
const r1 = solve(m1, { h: 5 });
console.log(`Ruut: ${r1.grid.nx}x${r1.grid.ny} rakku, ${r1.iterations} iteratsiooni, ${Date.now() - t0} ms`);
for (const [x, y] of [[0.5, 0.5], [0.25, 0.75], [0.5, 0.9], [0.1, 0.5]]) {
  const h = r1.grid.h, cx = (Math.floor(x * L / h) + 0.5) * h / L, cy = (Math.floor(y * L / h) + 0.5) * h / L;
  check(`ruut T(${x},${y})`, r1.sample(x * L, y * L).T, analytic2(cx, cy), 0.002);
}
// Test 2: kihiline sein, 1D, U = 1/(Rsi + Σd/λ + Rse)
const layers = [[200, 2.3], [150, 0.037], [10, 0.8]];
const mats = layers.map((l, i) => ({ id: 'm' + i, lambda: l[1] }));
let x = 0; const shapes = [];
layers.forEach((l, i) => { shapes.push({ type: 'rect', mat: 'm' + i, pts: [[x, 0], [x + l[0], 0], [x + l[0], 1000], [x, 1000]] }); x += l[0]; });
const m2 = {
  materials: mats, shapes,
  bcs: [{ id: 'in', T: 20, Rs: 0.13 }, { id: 'out', T: -20, Rs: 0.04 }],
  bcLines: [{ a: [0, 0], b: [0, 1000], bc: 'in' }, { a: [x, 0], b: [x, 1000], bc: 'out' }]
};
const r2 = solve(m2, { h: 5 });
const Uexp = 1 / (0.13 + 0.04 + layers.reduce((s, l) => s + l[0] / 1000 / l[1], 0));
check('kihiline sein U (W/m²K)', r2.L2D / 1.0, Uexp, 0.0005);
check('energiabilanss (W/m)', r2.balance, 0, 1e-6);
const tsiExp = 20 - 40 * Uexp * 0.13;
check('sisepinna temperatuur (°C)', r2.Tsi_min, tsiExp, 0.01);
console.log(fail ? `${fail} testi ebaõnnestus` : 'Kõik testid läbitud');
process.exit(fail ? 1 : 0);
