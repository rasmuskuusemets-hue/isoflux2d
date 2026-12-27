// Ehitab ühe iseseisva faili dist/index.html (sama fail töötab veebis ja töölauarakenduses).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const cfg = existsSync('isoflux2d.config.json') ? JSON.parse(readFileSync('isoflux2d.config.json', 'utf8')) : {};
const libUrl = process.env.LIB_URL || cfg.libraryUpdateUrl || '';

const platform = await build({ entryPoints: ['src/platform.js'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const hatch = await build({ entryPoints: ['src/hatch.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const licb = await build({ entryPoints: ['src/license.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const i18n = await build({ entryPoints: ['src/i18n.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const prof = await build({ entryPoints: ['src/profiles.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const fem3dSrc = await build({ entryPoints: ['src/fem3d.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const ifcb = await build({ entryPoints: ['src/ifcimport.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const app3d = await build({ entryPoints: ['src/app3d.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const fem = await build({ entryPoints: ['src/fem.mjs'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' });
const report = await build({ entryPoints: ['src/report.js'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020', loader: { '.ttf': 'base64' }, external: ['html2canvas', 'dompurify', 'canvg'] });

function fonts() {
  const want = [['inter', [400, 500, 600]], ['space-grotesk', [500, 700]]];
  let css = '';
  for (const [fam, ws] of want) for (const w of ws) {
    const dir = `node_modules/@fontsource/${fam}`;
    const src = readFileSync(`${dir}/${w}.css`, 'utf8');
    for (const block of src.match(/@font-face\s*{[^}]*}/g) || []) {
      const m = block.match(/url\(\.\/files\/([^)]+?-(latin|latin-ext)-\d+-normal\.woff2)\)/);
      if (!m) continue;
      const data = readFileSync(`${dir}/files/${m[1]}`).toString('base64');
      css += block.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${data}) format('woff2');`) + '\n';
    }
  }
  return css;
}

const parts = {
  '/*FONTS*/': fonts(),
  '/*SOLVER*/': readFileSync('src/solver.js', 'utf8'),
  '/*DXF*/': readFileSync('src/dxf.js', 'utf8'),
  '/*FEM*/': fem.outputFiles[0].text,
  '/*APP3D*/': app3d.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'),
  '/*IFCSRC*/': JSON.stringify(ifcb.outputFiles[0].text).replace(/<\/script/gi, '<\\/script'),
  '/*IFCWASM*/': JSON.stringify(readFileSync('node_modules/web-ifc/web-ifc.wasm').toString('base64')),
  '/*FEM3DSRC*/': JSON.stringify(fem3dSrc.outputFiles[0].text).replace(/<\/script/gi, '<\\/script'),
  '/*HATCH*/': hatch.outputFiles[0].text,
  '/*I18N*/': i18n.outputFiles[0].text,
  '/*PROFILES*/': prof.outputFiles[0].text,
  '/*LICENSE*/': licb.outputFiles[0].text,
  '/*LICCFG*/': JSON.stringify({ url: cfg.licenseUrl || '', pub: process.env.IFX_LIC_PUB || cfg.licensePublicKey || '' }),
  '/*MATLIB*/': readFileSync('src/matlib.js', 'utf8'),
  '/*STDLIB*/': JSON.stringify(JSON.parse(readFileSync('src/materials.json', 'utf8'))),
  '/*VERSION*/': pkg.version,
  '/*LIBURL*/': libUrl,
  '/*PLATFORM*/': platform.outputFiles[0].text,
  '/*REPORT*/': report.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
};
let html = readFileSync('src/app.html', 'utf8');
for (const [k, v] of Object.entries(parts)) {
  if (!html.includes(k)) throw new Error('Puudub kohatäide ' + k);
  html = html.split(k).join(v);
}
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
console.log(`dist/index.html valmis (${(html.length / 1024).toFixed(0)} KB), versioon ${pkg.version}${libUrl ? ', raamatukogu uuendused: ' + libUrl : ''}`);
