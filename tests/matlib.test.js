const MatLib = require('../src/matlib.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'VIGA ') + m); if (!c) fail++; };
const therm7 = `<?xml version="1.0"?><Materials version="1">
 <Material><Name>Aluminum (Anodized)</Name><Type>Solid</Type><Protected>True</Protected><Color>0x00C0C0</Color><Conductivity>160</Conductivity><Emissivity>0.84</Emissivity></Material>
 <Material><Name>Frame Cavity</Name><Type>Cavity</Type><Color>0xFF8000</Color></Material>
 <Material><Name>EPDM &amp; seal</Name><Conductivity>0.25</Conductivity><Color>0x202020</Color></Material></Materials>`;
let r = MatLib.parseAny('Materials.xml', therm7);
ok(r.length === 2, 'THERM 7 XML: 2 tahket materjali (õõnsus jäeti välja) – ' + r.length);
ok(r[0].lambda === 160 && r[0].color === '#00c0c0', 'THERM 7: λ ja värv');
ok(r[1].name === 'EPDM & seal', 'XML olemid dekodeeritud');
const therm8 = `<Materials><Material><UUID>x</UUID><Name>Wood</Name><Color>0xC08040</Color><Solid><HygroThermal><ThermalConductivityDry>0.14</ThermalConductivityDry></HygroThermal></Solid></Material></Materials>`;
r = MatLib.parseAny('m.xml', therm8); ok(r.length === 1 && r[0].lambda === 0.14, 'THERM 8 sügav struktuur');
const own = MatLib.toXML([{ id: 'a', name: 'Test <1>', lambda: 0.035, mu: 1, rho: 20, color: '#aabbcc', category: 'Soojustus' }]);
r = MatLib.parseAny('x.xml', own); ok(r.length === 1 && r[0].name === 'Test <1>' && r[0].mu === 1 && r[0].rho === 20 && r[0].category === 'Soojustus', 'oma XML edasi-tagasi');
r = MatLib.parseAny('a.csv', 'Nimi;λ;μ;Kategooria\nEPS 100;0,036;60;Soojustus\nPuit;0,13;50;Puit\nVigane;;;\n');
ok(r.length === 2 && r[0].lambda === 0.036 && r[1].mu === 50, 'CSV eesti päisega ja komakohaga');
r = MatLib.parseAny('a.json', JSON.stringify({ materials: [{ name: 'Kile', lambda: 0.33, sd: 100, thickness: 0.2 }] }));
ok(r.length === 1 && r[0].mu === null && r[0].sd === 100 && r[0].muMissing, 'JSON: sd säilib, μ-d ei tuletata');
(async () => {
  const mem = {}; const store = { readData: async k => mem[k] || null, writeData: async (k, v) => { mem[k] = v; return true; } };
  const std = require('../src/materials.json');
  const lib = MatLib.create(std, store); await lib.load();
  const n0 = lib.all().length;
  const res = await lib.importText('Materials.xml', therm7);
  ok(res.added === 2 && lib.all().length === n0 + 2, 'import lisab kasutaja raamatukokku');
  const res2 = await lib.importText('Materials.xml', therm7);
  ok(res2.updated === 2 && lib.all().length === n0 + 2, 'korduv import uuendab, ei dubleeri');
  await lib.addUser({ name: 'Minu plokk', lambda: 0.09, mu: 8, color: '#ccc', category: 'Müüritis' });
  const lib2 = MatLib.create(std, store); await lib2.load();
  ok(lib2.all().some(m => m.name === 'Minu plokk' && m.source === 'user'), 'kasutaja materjal püsib');
  await lib2.applyRemote({ ...std, version: '2099.1.1', materials: [...std.materials, { id: 'std.uus', name: 'Uus', lambda: 1, mu: 1, color: '#fff', category: 'Muud' }] });
  const lib3 = MatLib.create(std, store); await lib3.load();
  ok(lib3.stdVersion === '2099.1.1' && lib3.all().some(m => m.id === 'std.uus') && lib3.all().some(m => m.name === 'Minu plokk'), 'standardraamatukogu uuendus säilitab kasutaja materjalid');
  ok(MatLib.cmpVer('2026.12.10', '2026.12.9') > 0, 'versioonide võrdlus');
  console.log(fail ? fail + ' testi ebaõnnestus' : 'Kõik raamatukogu testid läbitud'); process.exit(fail ? 1 : 0);
})();
