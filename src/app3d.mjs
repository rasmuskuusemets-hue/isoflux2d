// IsoFlux3D (prototüüp): 3D-sõlmede modelleerimine kastidest, arvutus (Web Worker) ja 3D-vaade.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { voxelize } from './fem3d.mjs';

const I = Infinity;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const loc = () => (window.I18N && window.I18N.locale) || 'et-EE';
const fmt = (v, d = 2) => v == null || !Number.isFinite(v) ? '–' : v.toLocaleString(loc(), {minimumFractionDigits: d, maximumFractionDigits: d});
const mm = v => Number.isFinite(v) ? Math.round(v * 10000) / 10 : '';
const PAL = ['#9aa3ad', '#f2d16b', '#c9a27a', '#7fa7c9', '#b7c97f', '#e39a7a', '#a58fc9', '#7fc9b8', '#d9d9d9', '#c97f9e'];
const NORM = ['-x', '+x', '-y', '+y', '-z', '+z'];
let uid = 1; const nid = p => p + Date.now().toString(36) + (uid++);

// ---------- näidismudelid ----------
export const TEMPLATES = {
  console: () => ({
    name: 'Teraskonsool läbi soojustuse',
    materials: [{id: 'rb', name: 'Raudbetoon', lambda: 2.5, color: PAL[0]}, {id: 'eps', name: 'EPS soojustus', lambda: 0.035, color: PAL[1]}, {id: 'st', name: 'Teras', lambda: 50, color: PAL[3]}],
    boxes: [
      {id: nid('b'), name: 'Sein', mat: 'rb', min: [0, 0, 0], max: [1, 0.2, 1]},
      {id: nid('b'), name: 'Soojustus', mat: 'eps', min: [0, -0.2, 0], max: [1, 0, 1]},
      {id: nid('b'), name: 'Konsool', mat: 'st', min: [0.45, -0.3, 0.45], max: [0.55, 0.1, 0.46], bridge: true}
    ],
    bcs: [{id: 'in', name: 'Sisemine', T: 20, Rs: 0.13}, {id: 'out', name: 'Välimine', T: -20, Rs: 0.04}],
    zones: [
      {id: nid('z'), bc: 'in', min: [-I, 0.2, -I], max: [I, I, I], normals: ['+y']},
      {id: nid('z'), bc: 'out', min: [-I, -I, -I], max: [I, -0.2, I], normals: []}
    ]
  }),
  iso4: () => ({
    name: 'EN ISO 10211 juhtum 4 (raudvarras)',
    materials: [{id: 'ins', name: 'Soojustus', lambda: 0.1, color: PAL[1]}, {id: 'fe', name: 'Raud', lambda: 50, color: PAL[3]}],
    boxes: [
      {id: nid('b'), name: 'Soojustuskiht', mat: 'ins', min: [0, 0, 0], max: [1, 0.2, 1]},
      {id: nid('b'), name: 'Raudvarras', mat: 'fe', min: [0.45, 0, 0.475], max: [0.55, 0.6, 0.525]}
    ],
    bcs: [{id: 'in', name: 'Sisemine', T: 1, Rs: 0.1}, {id: 'out', name: 'Välimine', T: 0, Rs: 0.1}],
    zones: [
      {id: nid('z'), bc: 'out', min: [-I, -I, -I], max: [I, 0, I], normals: ['-y']},
      {id: nid('z'), bc: 'in', min: [-I, 0.2, -I], max: [I, I, I], normals: []}
    ]
  }),
  iso3: () => {
    const H = 2.15;
    return {
      name: 'EN ISO 10211 juhtum 3 (vahelagi)',
      materials: [{id: 'aac', name: 'Sisesein', lambda: 0.7, color: PAL[2]}, {id: 'ins', name: 'Soojustus', lambda: 0.04, color: PAL[1]}, {id: 'brick', name: 'Telliskivi', lambda: 1.0, color: PAL[5]}, {id: 'conc', name: 'Betoon', lambda: 2.5, color: PAL[0]}, {id: 'floor', name: 'Põrandakate', lambda: 1.0, color: PAL[4]}],
      boxes: [
        {id: nid('b'), name: 'Välissein 1', mat: 'brick', min: [-0.1, -0.1, 0], max: [1.2, 0.2, H]},
        {id: nid('b'), name: 'Välissein 2', mat: 'brick', min: [-0.1, -0.1, 0], max: [0.2, 1.2, H]},
        {id: nid('b'), name: 'Sisesein 1', mat: 'aac', min: [0.05, 0.05, 0], max: [1.2, 0.2, H]},
        {id: nid('b'), name: 'Sisesein 2', mat: 'aac', min: [0.05, 0.05, 0], max: [0.2, 1.2, H]},
        {id: nid('b'), name: 'Soojustus 1', mat: 'ins', min: [0, 0, 0], max: [1.2, 0.05, H]},
        {id: nid('b'), name: 'Soojustus 2', mat: 'ins', min: [0, 0, 0], max: [0.05, 1.2, H]},
        {id: nid('b'), name: 'Vahelagi', mat: 'conc', min: [0.05, -0.7, 1], max: [1.2, 1.2, 1.15]},
        {id: nid('b'), name: 'Põrand', mat: 'floor', min: [0.2, 0.2, 1.15], max: [1.2, 1.2, 1.2]}
      ],
      bcs: [{id: 'a', name: 'Alumine korrus', T: 20, Rs: 0.2}, {id: 'b', name: 'Ülemine korrus', T: 15, Rs: 0.2}, {id: 'g', name: 'Välimine', T: 0, Rs: 0.05}],
      zones: [
        {id: nid('z'), bc: 'g', min: [-I, -I, -I], max: [-0.1, I, I], normals: ['-x']},
        {id: nid('z'), bc: 'g', min: [-I, -I, -I], max: [I, -0.1, I], normals: ['-x', '-y', '+z', '-z']},
        {id: nid('z'), bc: 'a', min: [0.2, 0.2, -I], max: [I, I, 1], normals: ['+x', '+y', '-z']},
        {id: nid('z'), bc: 'b', min: [0.2, 0.2, 1.2], max: [I, I, I], normals: ['+x', '+y', '+z']}
      ]
    };
  }
};
const ACC = {norm: {hmin: 0.005, hmax: 0.05}, fine: {hmin: 0.003, hmax: 0.035}, coarse: {hmin: 0.01, hmax: 0.08}};

// ---------- olek ----------
let M = null, R = null, RB = null, hooks = {}, tab = 'box', selBox = null, view = 'mat', cut = {axis: '', pos: 0.5};
let renderer, scene, camera, controls, group, raf = 0, worker = null, busy = false;

function fromJSON(o) { // ±∞ salvestatakse null-ina
  const fix = a => a.map((v, i) => v == null ? (i < 0 ? -I : v) : v);
  o.zones = (o.zones || []).map(z => ({...z, min: z.min.map(v => v == null ? -I : v), max: z.max.map(v => v == null ? I : v)}));
  o.boxes = (o.boxes || []).map(b => ({...b, min: fix(b.min), max: fix(b.max)}));
  return o;
}
function toJSON(m) { return JSON.parse(JSON.stringify(m, (k, v) => v === I || v === -I ? null : v)); }
const save = () => { hooks.save && hooks.save(toJSON(M)); };
const stale = () => { R = null; RB = null; renderRes(); rebuild(); };

// ---------- liides ----------
function ensureDom() {
  if ($('v3d')) return;
  const d = document.createElement('div');
  d.id = 'v3d';
  d.innerHTML = `
  <div class="v3top">
    <b>IsoFlux3D</b><span class="v3tag">prototüüp</span>
    <select id="v3tpl"><option value="">Näidis…</option><option value="console">Teraskonsool läbi soojustuse</option><option value="iso4">EN ISO 10211 juhtum 4 (raudvarras)</option><option value="iso3">EN ISO 10211 juhtum 3 (vahelagi)</option><option value="empty">Tühi mudel</option></select>
    <span style="flex:1"></span>
    <label class="v3inl">Täpsus <select id="v3acc"><option value="coarse">Kiire</option><option value="norm" selected>Normaalne</option><option value="fine">Täpne</option></select></label>
    <button id="v3calc" class="pri">Arvuta</button>
    <button id="v3close">Sulge</button>
  </div>
  <div class="v3body">
    <div class="v3side">
      <div class="v3tabs"><button data-t="box">Kastid</button><button data-t="mat">Materjalid</button><button data-t="bc">Piirid</button><button data-t="res">Tulemused</button></div>
      <div id="v3panel"></div>
    </div>
    <div class="v3view">
      <div id="v3canvas"></div>
      <div class="v3ov">
        <label>Vaade <select id="v3mode"><option value="mat">Materjalid</option><option value="T">Temperatuur</option></select></label>
        <label>Lõige <select id="v3cax"><option value="">puudub</option><option value="0">x</option><option value="1">y</option><option value="2">z</option></select></label>
        <input id="v3cpos" type="range" min="0" max="1" step="0.005" value="0.5">
        <div id="v3leg"></div>
      </div>
      <div id="v3msg" class="v3msg"></div>
    </div>
  </div>`;
  document.body.appendChild(d);
  d.querySelectorAll('.v3tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; renderPanel(); });
  $('v3close').onclick = close;
  $('v3calc').onclick = calc;
  $('v3tpl').onchange = e => { const v = e.target.value; e.target.value = ''; if (!v) return; M = v === 'empty' ? {name: 'Uus 3D-sõlm', materials: [], boxes: [], bcs: [{id: 'in', name: 'Sisemine', T: 20, Rs: 0.13}, {id: 'out', name: 'Välimine', T: -20, Rs: 0.04}], zones: []} : TEMPLATES[v](); selBox = null; save(); stale(); renderPanel(); fit(); };
  $('v3mode').onchange = e => { view = e.target.value; rebuild(); };
  $('v3cax').onchange = e => { cut.axis = e.target.value; rebuild(); };
  $('v3cpos').oninput = e => { cut.pos = +e.target.value; rebuild(); };
}

function open(model, h) {
  hooks = h || {};
  ensureDom();
  M = model ? fromJSON(JSON.parse(JSON.stringify(model))) : TEMPLATES.console();
  R = null; RB = null; selBox = null;
  $('v3d').style.display = 'flex';
  initGL(); renderPanel(); rebuild(); fit();
}
function close() { $('v3d').style.display = 'none'; cancelAnimationFrame(raf); raf = 0; if (worker) { worker.terminate(); worker = null; busy = false; } }

function renderPanel() {
  document.querySelectorAll('#v3d .v3tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const p = $('v3panel');
  const matOpts = sel => M.materials.map(m => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.name)}</option>`).join('');
  const num = (v, cls, attr) => `<input class="${cls}" ${attr} value="${v === '' ? '' : esc(v)}" inputmode="decimal">`;
  if (tab === 'box') {
    p.innerHTML = `<p class="note">Sõlm koosneb risttahukatest (mm). Allpool olev kast kirjutab ülalolevad üle (nt läbiviik soojustusest). „χ“ märgib punktsilla elemendi: χ arvutatakse vahena mudeliga, kus neid kaste pole.</p>
      ${M.boxes.map((b, i) => `<div class="v3box${b.id === selBox ? ' sel' : ''}" data-i="${i}">
        <div class="flex"><input class="bn" value="${esc(b.name)}"><select class="bm">${matOpts(b.mat)}</select>
        <label class="v3chk" title="Punktsilla element (χ)"><input type="checkbox" class="bb"${b.bridge ? ' checked' : ''}>χ</label>
        <button class="bu" title="Üles">↑</button><button class="bd" title="Kustuta">✕</button></div>
        <div class="v3xyz"><span>x</span>${num(mm(b.min[0]), 'bc0', 'data-a="0" data-e="min"')}${num(mm(b.max[0]), 'bc1', 'data-a="0" data-e="max"')}
        <span>y</span>${num(mm(b.min[1]), 'bc0', 'data-a="1" data-e="min"')}${num(mm(b.max[1]), 'bc1', 'data-a="1" data-e="max"')}
        <span>z</span>${num(mm(b.min[2]), 'bc0', 'data-a="2" data-e="min"')}${num(mm(b.max[2]), 'bc1', 'data-a="2" data-e="max"')}</div></div>`).join('')}
      <button id="v3addb">+ Lisa kast</button>`;
    p.querySelectorAll('.v3box').forEach(el => {
      const b = M.boxes[+el.dataset.i];
      el.onclick = e => { if (selBox !== b.id) { selBox = b.id; p.querySelectorAll('.v3box').forEach(x => x.classList.toggle('sel', x === el)); rebuild(); } };
      el.querySelector('.bn').onchange = e => { b.name = e.target.value; save(); };
      el.querySelector('.bm').onchange = e => { b.mat = e.target.value; save(); stale(); };
      el.querySelector('.bb').onchange = e => { b.bridge = e.target.checked; save(); RB = null; renderRes(); };
      el.querySelector('.bd').onclick = e => { e.stopPropagation(); M.boxes.splice(+el.dataset.i, 1); save(); stale(); renderPanel(); };
      el.querySelector('.bu').onclick = e => { e.stopPropagation(); const i = +el.dataset.i; if (i > 0) { [M.boxes[i - 1], M.boxes[i]] = [M.boxes[i], M.boxes[i - 1]]; save(); stale(); renderPanel(); } };
      el.querySelectorAll('.v3xyz input').forEach(inp => inp.onchange = e => {
        const v = parseFloat(String(e.target.value).replace(',', '.')); if (!Number.isFinite(v)) { renderPanel(); return; }
        b[inp.dataset.e][+inp.dataset.a] = v / 1000;
        if (b.max[+inp.dataset.a] <= b.min[+inp.dataset.a]) { hint('Kasti suurus peab igas suunas olema positiivne.'); }
        save(); stale();
      });
    });
    $('v3addb').onclick = () => {
      if (!M.materials.length) M.materials.push({id: nid('m'), name: 'Materjal', lambda: 1, color: PAL[0]});
      const last = M.boxes[M.boxes.length - 1];
      M.boxes.push({id: nid('b'), name: 'Kast ' + (M.boxes.length + 1), mat: (last || {}).mat || M.materials[0].id, min: last ? [...last.min] : [0, 0, 0], max: last ? [...last.max] : [1, 0.2, 1]});
      selBox = M.boxes[M.boxes.length - 1].id; save(); stale(); renderPanel();
    };
  } else if (tab === 'mat') {
    const lib = (hooks.materials && hooks.materials()) || [];
    p.innerHTML = `<table class="v3t"><tr><th></th><th>Nimetus</th><th>λ, W/(m·K)</th><th></th></tr>
      ${M.materials.map((m, i) => `<tr data-i="${i}"><td><input type="color" class="mc" value="${esc(m.color || PAL[i % PAL.length])}"></td><td><input class="mn" value="${esc(m.name)}"></td><td><input class="ml" value="${m.lambda ?? ''}" inputmode="decimal"></td><td><button class="md">✕</button></td></tr>`).join('')}</table>
      <div class="flex" style="margin-top:8px"><button id="v3addm">+ Lisa materjal</button>
      ${lib.length ? `<select id="v3libm"><option value="">Lisa 2D-projektist…</option>${lib.map((m, i) => `<option value="${i}">${esc(m.name)} (λ ${m.lambda ?? '–'})</option>`).join('')}</select>` : ''}</div>`;
    p.querySelectorAll('tr[data-i]').forEach(tr => {
      const m = M.materials[+tr.dataset.i];
      tr.querySelector('.mn').onchange = e => { m.name = e.target.value; save(); };
      tr.querySelector('.mc').oninput = e => { m.color = e.target.value; save(); rebuild(); };
      tr.querySelector('.ml').onchange = e => { const v = parseFloat(String(e.target.value).replace(',', '.')); m.lambda = Number.isFinite(v) && v > 0 ? v : null; save(); stale(); };
      tr.querySelector('.md').onclick = () => { if (M.boxes.some(b => b.mat === m.id)) { hint('Materjali kasutatakse kastis, seda ei saa kustutada.'); return; } M.materials.splice(+tr.dataset.i, 1); save(); renderPanel(); };
    });
    $('v3addm').onclick = () => { M.materials.push({id: nid('m'), name: 'Uus materjal', lambda: null, color: PAL[M.materials.length % PAL.length]}); save(); renderPanel(); };
    if ($('v3libm')) $('v3libm').onchange = e => { const m = lib[+e.target.value]; if (m) { M.materials.push({id: nid('m'), name: m.name, lambda: m.lambda ?? null, color: m.color || PAL[M.materials.length % PAL.length]}); save(); renderPanel(); } };
  } else if (tab === 'bc') {
    const bcOpts = sel => M.bcs.map(b => `<option value="${esc(b.id)}"${b.id === sel ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
    const zv = (v) => Number.isFinite(v) ? mm(v) : '';
    p.innerHTML = `<h4>Piirtingimused</h4><table class="v3t"><tr><th>Nimetus</th><th>θ, °C</th><th>R<sub>s</sub>, m²K/W</th><th></th></tr>
      ${M.bcs.map((b, i) => `<tr data-i="${i}"><td><input class="cn" value="${esc(b.name)}"></td><td><input class="ct" value="${b.T}" inputmode="decimal"></td><td><input class="cr" value="${b.Rs}" inputmode="decimal"></td><td><button class="cd">✕</button></td></tr>`).join('')}</table>
      <button id="v3addc">+ Lisa piirtingimus</button>
      <h4>Piirtsoonid</h4><p class="note">Välispinna tahk saab esimese tsooni piirtingimuse, mille kasti sees on tahu keskpunkt (mm; tühi lahter = piiramata). Kui suunad on märgitud, arvestatakse ainult nende välisnormaaliga tahke. Tsoonita välispind on adiabaatne (lõikepind).</p>
      ${M.zones.map((z, i) => `<div class="v3box" data-i="${i}"><div class="flex"><select class="zb">${bcOpts(z.bc)}</select><span style="flex:1"></span><button class="zu" title="Üles">↑</button><button class="zd">✕</button></div>
        <div class="v3xyz"><span>x</span>${num(zv(z.min[0]), '', 'data-a="0" data-e="min"')}${num(zv(z.max[0]), '', 'data-a="0" data-e="max"')}<span>y</span>${num(zv(z.min[1]), '', 'data-a="1" data-e="min"')}${num(zv(z.max[1]), '', 'data-a="1" data-e="max"')}<span>z</span>${num(zv(z.min[2]), '', 'data-a="2" data-e="min"')}${num(zv(z.max[2]), '', 'data-a="2" data-e="max"')}</div>
        <div class="v3norm">${NORM.map(n => `<label><input type="checkbox" data-n="${n}"${(z.normals || []).includes(n) ? ' checked' : ''}>${n}</label>`).join('')}</div></div>`).join('')}
      <button id="v3addz">+ Lisa piirtsoon</button>`;
    p.querySelectorAll('tr[data-i]').forEach(tr => {
      const b = M.bcs[+tr.dataset.i];
      tr.querySelector('.cn').onchange = e => { b.name = e.target.value; save(); };
      const nv = (e, k) => { const v = parseFloat(String(e.target.value).replace(',', '.')); if (Number.isFinite(v)) { b[k] = v; save(); stale(); } };
      tr.querySelector('.ct').onchange = e => nv(e, 'T');
      tr.querySelector('.cr').onchange = e => nv(e, 'Rs');
      tr.querySelector('.cd').onclick = () => { if (M.zones.some(z => z.bc === b.id)) { hint('Piirtingimust kasutatakse tsoonis, seda ei saa kustutada.'); return; } M.bcs.splice(+tr.dataset.i, 1); save(); renderPanel(); };
    });
    $('v3addc').onclick = () => { M.bcs.push({id: nid('c'), name: 'Uus piirtingimus', T: 20, Rs: 0.13}); save(); renderPanel(); };
    p.querySelectorAll('.v3box').forEach(el => {
      const z = M.zones[+el.dataset.i];
      el.querySelector('.zb').onchange = e => { z.bc = e.target.value; save(); stale(); };
      el.querySelector('.zd').onclick = () => { M.zones.splice(+el.dataset.i, 1); save(); stale(); renderPanel(); };
      el.querySelector('.zu').onclick = () => { const i = +el.dataset.i; if (i > 0) { [M.zones[i - 1], M.zones[i]] = [M.zones[i], M.zones[i - 1]]; save(); stale(); renderPanel(); } };
      el.querySelectorAll('.v3xyz input').forEach(inp => inp.onchange = e => {
        const t = String(e.target.value).trim(), a = +inp.dataset.a, end = inp.dataset.e;
        const v = parseFloat(t.replace(',', '.'));
        z[end][a] = t === '' || !Number.isFinite(v) ? (end === 'min' ? -I : I) : v / 1000; save(); stale();
      });
      el.querySelectorAll('.v3norm input').forEach(cb => cb.onchange = () => { z.normals = [...el.querySelectorAll('.v3norm input:checked')].map(x => x.dataset.n); save(); stale(); });
    });
    $('v3addz').onclick = () => { if (!M.bcs.length) return; M.zones.push({id: nid('z'), bc: M.bcs[0].id, min: [-I, -I, -I], max: [I, I, I], normals: []}); save(); renderPanel(); };
  } else renderRes();
}

function hint(t) { const m = $('v3msg'); m.textContent = t; m.style.display = t ? 'block' : 'none'; clearTimeout(hint.t); if (t) hint.t = setTimeout(() => { m.style.display = 'none'; }, 6000); }

function renderRes() {
  if (tab !== 'res') return;
  const p = $('v3panel');
  if (!R) { p.innerHTML = `<p class="note">Vajuta „Arvuta“. Arvutus toimub taustal; tihedas võrgus võib see võtta kuni mõne minuti.</p>`; return; }
  const temps = M.bcs.map(b => b.T), Ti = Math.max(...temps), Te = Math.min(...temps), dT = Ti - Te;
  const warm = R.perBC.filter(r => r.T === Ti && r.area > 0);
  const tmin = Math.min(...warm.map(r => r.minT));
  const Qout = -R.perBC.filter(r => r.T === Te).reduce((s, r) => s + r.Q, 0);
  const two = new Set(temps).size === 2;
  const L3D = two && dT > 0 ? Qout / dT : null;
  const hasBridge = M.boxes.some(b => b.bridge);
  let chi = null;
  if (RB && two && dT > 0) chi = L3D - (-RB.perBC.filter(r => r.T === Te).reduce((s, r) => s + r.Q, 0)) / dT;
  p.innerHTML = `<div class="v3cards">
      ${two ? `<div class="card hl"><span>L<sub>3D</sub>, W/K</span><b>${fmt(L3D, 4)}</b></div>` : ''}
      ${hasBridge && two ? `<div class="card hl"><span>χ, W/K</span><b>${chi == null ? '…' : fmt(chi, 4)}</b></div>` : ''}
      <div class="card"><span>θ<sub>si,min</sub>, °C</span><b>${fmt(tmin, 2)}</b></div>
      <div class="card"><span>f<sub>Rsi</sub></span><b>${dT > 0 ? fmt((tmin - Te) / dT, 3) : '–'}</b></div>
    </div>
    <table class="v3t"><tr><th>Piir</th><th>θ, °C</th><th>Pind, m²</th><th>Φ sisse, W</th><th>θ<sub>s,min</sub></th><th>θ<sub>s,max</sub></th></tr>
    ${R.perBC.map((r, i) => `<tr><td>${esc(M.bcs[i].name)}</td><td>${fmt(r.T, 1)}</td><td>${fmt(r.area, 3)}</td><td>${fmt(r.Q, 3)}</td><td>${r.area ? fmt(r.minT, 2) : '–'}</td><td>${r.area ? fmt(r.maxT, 2) : '–'}</td></tr>`).join('')}</table>
    <p class="note">${two ? 'L<sub>3D</sub> = Φ / Δθ. ' : ''}${hasBridge ? (two ? 'χ = L<sub>3D</sub> − L<sub>3D</sub>(ilma „χ“ kastideta) – punktsilla lisasoojusläbivus. ' : 'χ arvutatakse, kui piirtingimusi on kahel temperatuuril. ') : 'χ arvutamiseks märgi punktsilla kastid („χ“). '}f<sub>Rsi</sub> = (θ<sub>si,min</sub> − θ<sub>e</sub>) / (θ<sub>i</sub> − θ<sub>e</sub>) sisestatud R<sub>s</sub> väärtustega; kondensatsiooni kontrolliks kasuta sisepinnal R<sub>si</sub> = 0,25.</p>
    <p class="note">Lõplike mahtude meetod mitteühtlasel ristvõrgul: ${R.cells.toLocaleString(loc())} rakku, ${R.iter} iteratsiooni, energiabilansi viga ${R.balance.toExponential(1)} W, ${fmt(R.ms / 1000, 1)} s. Meetod läbib EN ISO 10211:2017 3D-valideerimisjuhtumid 3 ja 4.</p>`;
}

// ---------- arvutus (Web Worker) ----------
function calc() {
  if (busy) return;
  const err = check(); if (err) { hint(err); return; }
  const opt = ACC[$('v3acc').value] || ACC.norm;
  busy = true; $('v3calc').disabled = true; hint('Arvutan…');
  const model = JSON.parse(JSON.stringify(M, (k, v) => v === I ? 1e9 : v === -I ? -1e9 : v)); // ±∞ → suur arv (JSON)
  run(model, opt).then(r => {
    R = r; tab = 'res'; renderPanel(); view = 'T'; $('v3mode').value = 'T'; rebuild(); hint('');
    if (M.boxes.some(b => b.bridge) && new Set(M.bcs.map(b => b.T)).size === 2) {
      hint('Arvutan võrdlusmudelit ilma „χ“ kastideta…');
      const ref = {...model, boxes: model.boxes.filter(b => !b.bridge)};
      return run(ref, opt).then(rb => { RB = rb; renderRes(); hint(''); });
    }
  }).catch(e => hint('Arvutus ebaõnnestus: ' + (e && e.message || e))).finally(() => { busy = false; $('v3calc').disabled = false; });
}
function check() {
  if (!M.boxes.length) return 'Lisa vähemalt üks kast.';
  for (const b of M.boxes) {
    const m = M.materials.find(x => x.id === b.mat);
    if (!m) return `Kastil „${b.name}“ puudub materjal.`;
    if (!(m.lambda > 0)) return `Materjalil „${m.name}“ puudub λ.`;
    if ([0, 1, 2].some(a => !(b.max[a] > b.min[a]))) return `Kasti „${b.name}“ mõõdud on vigased.`;
  }
  if (!M.zones.length) return 'Lisa vähemalt üks piirtsoon (paneel „Piirid“).';
  return '';
}
function run(model, opt) {
  return new Promise((resolve, reject) => {
    if (!worker) {
      const src = (window.FEM3D_SRC || '') + `\nself.onmessage=e=>{try{const r=self.FEM3D.solve3D(e.data.model,e.data.opt);postMessage({ok:true,r:{grid:r.grid,mat:r.mat,T:r.T,faces:r.faces.map(f=>[f.a,f.s,f.i,f.j,f.k,f.b,f.Ts==null?r.T[f.c]:f.Ts]),perBC:r.perBC,iter:r.iter,res:r.res,cells:r.cells,balance:r.balance,ms:r.ms}})}catch(err){postMessage({ok:false,error:String(err&&err.message||err)})}};`;
      worker = new Worker(URL.createObjectURL(new Blob([src], {type: 'text/javascript'})));
    }
    worker.onmessage = e => e.data.ok ? resolve(e.data.r) : reject(new Error(e.data.error));
    worker.onerror = e => reject(new Error(e.message || 'worker'));
    worker.postMessage({model, opt});
  });
}

// ---------- 3D-vaade ----------
function initGL() {
  if (renderer) { loop(); return; }
  const host = $('v3canvas');
  renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  renderer.setClearColor(0xf4f5f7);
  host.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(3, -4, 6); scene.add(dl);
  const dl2 = new THREE.DirectionalLight(0xffffff, 0.5); dl2.position.set(-4, 3, -2); scene.add(dl2);
  new ResizeObserver(resize).observe(host);
  resize(); loop();
}
function resize() { const h = $('v3canvas'); if (!h || !renderer) return; const w = h.clientWidth || 1, hh = h.clientHeight || 1; renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix(); }
function loop() { cancelAnimationFrame(raf); const f = () => { raf = requestAnimationFrame(f); controls.update(); renderer.render(scene, camera); }; f(); }
function bounds() {
  if (!M.boxes.length) return {min: [0, 0, 0], max: [1, 1, 1]};
  return {min: [0, 1, 2].map(a => Math.min(...M.boxes.map(b => b.min[a]))), max: [0, 1, 2].map(a => Math.max(...M.boxes.map(b => b.max[a])))};
}
function fit() {
  if (!camera) return;
  const b = bounds(), c = b.min.map((v, a) => (v + b.max[a]) / 2), s = Math.max(...b.max.map((v, a) => v - b.min[a]));
  controls.target.set(...c);
  camera.position.set(c[0] + s * 1.7, c[1] + s * 2.1, c[2] + s * 1.3); // sisekülje poolt (+y)
  camera.near = s / 100; camera.far = s * 100; camera.updateProjectionMatrix();
}
function tColor(t, lo, hi) { // sinine → punane (nagu 2D-vaates)
  const u = hi > lo ? Math.min(1, Math.max(0, (t - lo) / (hi - lo))) : 0.5;
  const c = new THREE.Color(); c.setHSL((1 - u) * 0.66, 0.85, 0.5); return c;
}
function rebuild() {
  if (!scene) return;
  if (group) { scene.remove(group); group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  group = new THREE.Group(); scene.add(group);
  const useT = view === 'T' && R;
  const src = useT ? R : (() => { try { return voxelize(M); } catch (e) { return null; } })();
  const b = bounds();
  const plane = cut.axis !== '' ? (() => { const a = +cut.axis, p = b.min[a] + (b.max[a] - b.min[a]) * cut.pos; const n = new THREE.Vector3(); n.setComponent(a, -1); return {a, p, pl: new THREE.Plane(n, p)}; })() : null;
  const temps = M.bcs.map(x => x.T), lo = Math.min(...temps), hi = Math.max(...temps);
  $('v3leg').innerHTML = useT ? `<div class="v3bar"></div><div class="flex" style="justify-content:space-between"><span>${fmt(lo, 0)} °C</span><span>${fmt(hi, 0)} °C</span></div>` : '';
  if (!src) return;
  const {gx, gy, gz, nx, ny, nz} = src.grid, mat = src.mat, G = [gx, gy, gz];
  const pos = [], col = [];
  const quad = (a, s, i, j, k, color) => {
    const I3 = [i, j, k], u = (a + 1) % 3, v = (a + 2) % 3;
    const w = G[a][I3[a] + (s > 0 ? 1 : 0)];
    const u0 = G[u][I3[u]], u1 = G[u][I3[u] + 1], v0 = G[v][I3[v]], v1 = G[v][I3[v] + 1];
    const P = (uu, vv) => { const p = [0, 0, 0]; p[a] = w; p[u] = uu; p[v] = vv; return p; };
    const q = s > 0 ? [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)] : [P(u0, v0), P(u0, v1), P(u1, v1), P(u1, v0)];
    for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(...q[t]); col.push(color.r, color.g, color.b); }
  };
  const matCol = M.materials.map((m, i) => new THREE.Color(m.color || PAL[i % PAL.length]));
  const idx = (i, j, k) => i + nx * (j + ny * k);
  if (useT) {
    for (const f of R.faces) quad(f[0], f[1], f[2], f[3], f[4], tColor(f[6], lo, hi));
  } else {
    const solid = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && mat[idx(i, j, k)] >= 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = mat[idx(i, j, k)]; if (m < 0) continue;
      const c = matCol[m] || new THREE.Color(0x999999);
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const n = [i, j, k]; n[a] += s; if (!solid(...n)) quad(a, s, i, j, k, c); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mt = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide, clippingPlanes: plane ? [plane.pl] : []});
  group.add(new THREE.Mesh(geo, mt));
  // lõikepind
  if (plane) {
    const a = plane.a, g = G[a]; let s = 0; while (s < g.length - 2 && g[s + 1] < plane.p) s++;
    const sp = [], sc = [], u = (a + 1) % 3, v = (a + 2) % 3, n = [nx, ny, nz];
    for (let iu = 0; iu < n[u]; iu++) for (let iv = 0; iv < n[v]; iv++) {
      const I3 = [0, 0, 0]; I3[a] = s; I3[u] = iu; I3[v] = iv;
      const c = idx(...I3), m = mat[c]; if (m < 0) continue;
      const color = useT ? tColor(R.T[c], lo, hi) : (matCol[m] || new THREE.Color(0x999999));
      const P = (uu, vv) => { const p = [0, 0, 0]; p[a] = plane.p; p[u] = uu; p[v] = vv; return p; };
      const q = [P(G[u][iu], G[v][iv]), P(G[u][iu + 1], G[v][iv]), P(G[u][iu + 1], G[v][iv + 1]), P(G[u][iu], G[v][iv + 1])];
      for (const t of [0, 1, 2, 0, 2, 3]) { sp.push(...q[t]); sc.push(color.r, color.g, color.b); }
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    g2.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    group.add(new THREE.Mesh(g2, new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide})));
  }
  // kastide servad; valitud kast esile
  for (const bx of M.boxes) {
    const sz = [0, 1, 2].map(a => bx.max[a] - bx.min[a]); if (sz.some(v => !(v > 0))) continue;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...sz)), new THREE.LineBasicMaterial({color: bx.id === selBox ? 0x0a7d5a : 0x2c3440, transparent: true, opacity: bx.id === selBox ? 1 : 0.35, clippingPlanes: plane ? [plane.pl] : []}));
    e.position.set(...[0, 1, 2].map(a => (bx.min[a] + bx.max[a]) / 2));
    group.add(e);
  }
  // teljed
  const s = Math.max(...b.max.map((v, a) => v - b.min[a])) * 0.15;
  const ax = new THREE.AxesHelper(s); ax.position.set(...b.min); group.add(ax);
}

window.IFX3D = {open, close, TEMPLATES};
