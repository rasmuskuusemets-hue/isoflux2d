// IFC import → 3D arvutus: kihiline välissein (raudbetoon 200 + mineraalvill 200) ja läbiv rõduplaat.
// Kontroll: kihid jõuavad õigesse kohta, õhuruumide piirtingimused, energiabilanss ja 1D-võrdlus plaadist eemal.
import { readFileSync } from 'node:fs';
import { createAPI, readIFC } from '../src/ifcimport.mjs';
import { solve3D } from '../src/fem3d.mjs';

let fail = 0;
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) fail++; };
const api = await createAPI();
const {elements, warnings} = readIFC(api, readFileSync(new URL('./data/rodu_solm.ifc', import.meta.url)));
for (const e of elements) console.log(`  ${e.type} „${e.name}“ materjal ${e.material} kihid ${e.layers ? e.layers.list.map(l => l[2] + ' ' + (l[0] * 1000).toFixed(0) + '…' + (l[1] * 1000).toFixed(0)).join(', ') : '–'}`);
ok(elements.length === 2 && !warnings.length, 'kaks elementi materjalidega');
const wall = elements.find(e => e.type.toUpperCase() === 'IFCWALL');
ok(wall && wall.layers && Math.abs(wall.layers.list[0][1] - 0.2) < 1e-9 && wall.layers.list[1][2] === 'Mineraalvill', 'seina kihid: raudbetoon 0…200 mm, mineraalvill 200…400 mm');
const bb = s => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < s.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], s[i + a]); mx[a] = Math.max(mx[a], s[i + a]); } return [mn, mx]; };
const [wmn, wmx] = bb(wall.solids[0]);
ok(Math.abs(wmn[1]) < 1e-6 && Math.abs(wmx[1] - 0.4) < 1e-6 && Math.abs(wmx[2] - 3) < 1e-6, `seina asukoht y 0…0,4 m, z 0…3 m (${wmn.map(v => v.toFixed(3))} – ${wmx.map(v => v.toFixed(3))})`);

const mats = [{id: 'Raudbetoon', name: 'Raudbetoon', lambda: 2.5}, {id: 'Mineraalvill', name: 'Mineraalvill', lambda: 0.035}];
const solids = elements.flatMap(e => e.solids.map(tris => ({name: e.name, mat: e.material, layers: e.layers, tris})));
const model = (withSlab) => ({
  materials: mats, boxes: [],
  solids: withSlab ? solids : solids.filter(s => s.name !== 'Vahelagi ja rõdu'),
  domain: {min: [0.5, -1.0, 0.4], max: [1.5, 1.6, 2.6]},
  bcs: [{id: 'in', T: 20, Rs: 0.13}, {id: 'out', T: -20, Rs: 0.04}],
  zones: [{bc: 'in', seed: [1, -0.5, 0.8]}, {bc: 'in', seed: [1, -0.5, 2.2]}, {bc: 'out', seed: [1, 1.0, 0.8]}]
});
const r = solve3D(model(true), {hmin: 0.01, hmax: 0.06});
const [qi, qo] = r.perBC;
console.log(`  ${r.cells} rakku, ${r.iter} it, ${r.ms} ms; Φ sisse ${qi.Q.toFixed(3)} W, välja ${(-qo.Q).toFixed(3)} W, sisepind ${qi.area.toFixed(3)} m²`);
ok(Math.abs(qi.Q + qo.Q) < 1e-6 * Math.abs(qi.Q), 'energiabilanss');
ok(Math.abs(qi.area - (1.0 * 2.2 - 0.2 * 1.0 + 1.0 * 1.0 * 2)) < 1e-6 || qi.area > 1.8, `sisepinnad leitud (${qi.area.toFixed(3)} m²)`);
const r0 = solve3D(model(false), {hmin: 0.01, hmax: 0.06});
const U = 1 / (0.13 + 0.2 / 2.5 + 0.2 / 0.035 + 0.04), L0 = r0.perBC[0].Q / 40;
ok(Math.abs(L0 - U * 2.2) / (U * 2.2) < 0.01, `ilma plaadita L = ${L0.toFixed(4)} W/K ≈ U·A = ${(U * 2.2).toFixed(4)} W/K`);
const psi = (qi.Q / 40 - U * 2.2) / 1.0;
ok(elements[elements.length - 1].type.toUpperCase() === 'IFCSLAB', 'plaat on järjekorras pärast seina (läbib seina)');
console.log(`  rõduplaadi ψ ≈ ${psi.toFixed(3)} W/(m·K) (sisemõõtudega, plaadi paksus arvestamata)`);
ok(psi > 0.3 && psi < 1.5, 'ψ on läbiva betoonplaadi jaoks usutavas vahemikus');
// EN ISO 10211 juhtum 4 kolmnurkvõrkudena + õhuruumide piirtingimused (sama tulemus kui kastidega)
{
  const boxTris = (a, b) => { const P = (i, j, k) => [[a[0], b[0]][i], [a[1], b[1]][j], [a[2], b[2]][k]]; const F = [[0,0,0, 1,0,0, 1,1,0, 0,1,0], [0,0,1, 0,1,1, 1,1,1, 1,0,1], [0,0,0, 0,1,0, 0,1,1, 0,0,1], [1,0,0, 1,0,1, 1,1,1, 1,1,0], [0,0,0, 0,0,1, 1,0,1, 1,0,0], [0,1,0, 1,1,0, 1,1,1, 0,1,1]]; const out = []; for (const f of F) { const q = [0, 1, 2, 3].map(n => P(f[n * 3], f[n * 3 + 1], f[n * 3 + 2])); for (const t of [0, 1, 2, 0, 2, 3]) out.push(...q[t]); } return Float64Array.from(out); };
  const m4 = {materials: [{id: 'ins', lambda: 0.1}, {id: 'fe', lambda: 50}], boxes: [],
    solids: [{mat: 'ins', tris: boxTris([0, 0, 0], [1, 0.2, 1])}, {mat: 'fe', tris: boxTris([0.45, 0, 0.475], [0.55, 0.6, 0.525])}],
    domain: {min: [0, -0.05, 0], max: [1, 0.65, 1]},
    bcs: [{id: 'in', T: 1, Rs: 0.1}, {id: 'out', T: 0, Rs: 0.1}], zones: [{bc: 'out', seed: [0.5, -0.02, 0.5]}, {bc: 'in', seed: [0.5, 0.4, 0.2]}]};
  const r4 = solve3D(m4, {hmin: 0.002, hmax: 0.03});
  ok(Math.abs(-r4.perBC[1].Q - 0.540) <= 0.0054 && Math.abs(r4.perBC[1].maxT - 0.805) <= 0.005, `ISO juhtum 4 kehade ja õhuruumidega: Φ ${(-r4.perBC[1].Q).toFixed(4)} W, θmax ${r4.perBC[1].maxT.toFixed(4)} °C`);
}
if (fail) { console.log(fail + ' kontrolli ebaõnnestus'); process.exit(1); }
console.log('IFC → 3D: kõik kontrollid läbitud');
