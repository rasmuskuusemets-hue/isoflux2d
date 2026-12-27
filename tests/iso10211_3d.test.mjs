// EN ISO 10211:2017 3D-valideerimisjuhtumid 3 ja 4 (IsoFlux3D lahendaja).
// Viiteväärtused: standardi lisa C, avaldatud COMSOLi valideerimisdokumentides (thermal_bridge_3d_two_floors,
// thermal_bridge_3d_iron_bar). Geomeetria on võetud samadest dokumentidest.
import { solve3D } from '../src/fem3d.mjs';

let fail = 0;
const check = (name, v, ref, tol, unit) => {
  const ok = Math.abs(v - ref) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${v.toFixed(4)} ${unit} (viide ${ref}, lubatud ±${tol})`);
};
const I = Infinity;

// ---- Juhtum 4: raudvarras läbi soojustuskihi ----
// soojustus 1 × 0,2 × 1 m (λ 0,1), raudvarras 0,1 × 0,6 × 0,05 m (λ 50), varras ulatub siseküljel 0,4 m välja.
// Rs = 0,10 m²K/W mõlemal pool; sees 1 °C, väljas 0 °C. Nõue: θmax väliskülg ±0,005 °C, soojusvoog ±1 %.
{
  const model = {
    materials: [{id: 'ins', lambda: 0.1}, {id: 'fe', lambda: 50}],
    boxes: [
      {mat: 'ins', min: [0, 0, 0], max: [1, 0.2, 1]},
      {mat: 'fe', min: [0.45, 0, 0.475], max: [0.55, 0.6, 0.525]}
    ],
    bcs: [{id: 'in', T: 1, Rs: 0.1}, {id: 'out', T: 0, Rs: 0.1}],
    zones: [
      {bc: 'out', min: [-I, -I, -I], max: [I, 0, I], normals: ['-y']},
      {bc: 'in', min: [-I, 0.2, -I], max: [I, I, I]}
    ]
  };
  for (const [hmin, hmax] of [[0.004, 0.05], [0.002, 0.03]]) {
    const r = solve3D(model, {hmin, hmax});
    const out = r.perBC[1];
    console.log(`Juhtum 4 (hmin ${hmin * 1000} mm): ${r.cells} rakku, ${r.iter} iteratsiooni, ${r.ms} ms, bilanss ${r.balance.toExponential(2)} W`);
    check('  θmax väliskülg', out.maxT, 0.805, 0.005, '°C');
    check('  soojusvoog', -out.Q, 0.540, 0.0054, 'W');
  }
}

// ---- Juhtum 3: vahelagi läbi välisseina nurga lähedal (kaks korrust) ----
// Mõõdud COMSOLi mudelist: L-kujuline sein 0,3 m (telliskivi 0,1 + soojustus 0,05 + sisesein 0,15), kõrgus 2,15 m;
// betoonplaat 0,15 m z = 1…1,15 (ulatub 0,6 m välja), põrandakate 0,05 m. λ: sisesein 0,7; soojustus 0,04;
// telliskivi 1,0; betoon 2,5; põrandakate 1,0. α: alumine korrus 20 °C, Rs 0,2; β: ülemine 15 °C, Rs 0,2; γ: väljas 0 °C, Rs 0,05.
// Nõue: θmin ±0,1 K, soojusvood ±1 % (viide: α 46,09 W, β 13,89 W, γ 59,98 W; θmin α 11,32 °C, β 11,11 °C).
{
  const H = 2.15;
  const model = {
    materials: [{id: 'aac', lambda: 0.7}, {id: 'ins', lambda: 0.04}, {id: 'brick', lambda: 1.0}, {id: 'conc', lambda: 2.5}, {id: 'floor', lambda: 1.0}],
    boxes: [
      {mat: 'brick', min: [-0.1, -0.1, 0], max: [1.2, 0.2, H]},
      {mat: 'brick', min: [-0.1, -0.1, 0], max: [0.2, 1.2, H]},
      {mat: 'aac', min: [0.05, 0.05, 0], max: [1.2, 0.2, H]},
      {mat: 'aac', min: [0.05, 0.05, 0], max: [0.2, 1.2, H]},
      {mat: 'ins', min: [0, 0, 0], max: [1.2, 0.05, H]},
      {mat: 'ins', min: [0, 0, 0], max: [0.05, 1.2, H]},
      {mat: 'conc', min: [0.05, -0.7, 1], max: [1.2, 1.2, 1.15]},
      {mat: 'floor', min: [0.2, 0.2, 1.15], max: [1.2, 1.2, 1.2]}
    ],
    bcs: [{id: 'a', T: 20, Rs: 0.2}, {id: 'b', T: 15, Rs: 0.2}, {id: 'g', T: 0, Rs: 0.05}],
    zones: [
      // väljas: seinte välispinnad ja rõduplaadi väljaulatuv osa (lõikepind x = 1,2 on adiabaatne)
      {bc: 'g', min: [-I, -I, -I], max: [-0.1, I, I], normals: ['-x']},
      {bc: 'g', min: [-I, -I, -I], max: [I, -0.1, I], normals: ['-x', '-y', '+z', '-z']},
      // alumine korrus (z < 1): toapoolsed seinapinnad ja plaadi alapind
      {bc: 'a', min: [0.2, 0.2, -I], max: [I, I, 1], normals: ['+x', '+y', '-z']},
      // ülemine korrus (z > 1,2): toapoolsed seinapinnad ja põranda pealispind
      {bc: 'b', min: [0.2, 0.2, 1.2], max: [I, I, I], normals: ['+x', '+y', '+z']}
    ]
  };
  // tihedam võrk (≈0,9 milj rakku, ~15 s) ainult FULL=1 korral
  for (const [hmin, hmax] of process.env.FULL ? [[0.005, 0.06], [0.0025, 0.04]] : [[0.005, 0.06]]) {
    const r = solve3D(model, {hmin, hmax});
    const [a, b, g] = r.perBC;
    console.log(`Juhtum 3 (hmin ${hmin * 1000} mm): ${r.cells} rakku, ${r.iter} iteratsiooni, ${r.ms} ms, bilanss ${r.balance.toExponential(2)} W`);
    check('  θmin α (alumine)', a.minT, 11.32, 0.1, '°C');
    check('  θmin β (ülemine)', b.minT, 11.11, 0.1, '°C');
    check('  Φ α', a.Q, 46.09, 0.4609, 'W');
    check('  Φ β', b.Q, 13.89, 0.1389, 'W');
    check('  Φ γ', -g.Q, 59.98, 0.5998, 'W');
  }
}
if (fail) { console.log(`${fail} kontrolli ebaõnnestus`); process.exit(1); }
console.log('EN ISO 10211 3D-juhtumid 3 ja 4: kõik kontrollid läbitud');
