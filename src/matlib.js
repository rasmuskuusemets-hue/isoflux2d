// Materjalide raamatukogu: standardraamatukogu + kasutaja materjalid + imporditud materjalid.
const MatLib = (() => {
  // ---------- Lihtne XML-lugeja (töötab ka ilma brauserita) ----------
  function parseXML(text) {
    const root = { tag: '#root', attrs: {}, children: [], text: '' };
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[\s\S]*?>|<\/([^\s>]+)\s*>|<([^\s>/]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) top.text += m[1];
      else if (m[2]) { if (stack.length > 1) stack.pop(); }
      else if (m[3]) {
        const el = { tag: m[3].replace(/^.*:/, ''), attrs: {}, children: [], text: '' };
        const ar = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g; let a;
        while ((a = ar.exec(m[4] || ''))) el.attrs[a[1].replace(/^.*:/, '')] = decode(a[3] ?? a[4] ?? a[5] ?? '');
        top.children.push(el);
        if (!m[5]) stack.push(el);
      } else if (m[6]) top.text += decode(m[6]);
    }
    return root;
  }
  function decode(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&'); }
  function enc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  const norm = k => String(k).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zλμ0-9]/g, '');
  const KEYS = {
    name: ['name', 'nimi', 'nimetus', 'materialname', 'material', 'materjal', 'title'],
    lambda: ['lambda', 'λ', 'lambdad', 'lambdadesign', 'conductivity', 'thermalconductivity', 'k', 'soojuserijuhtivus', 'soojusjuhtivus', 'thermalconductivitydry', 'conductivitydry'],
    mu: ['mu', 'μ', 'vapourdiffusionresistancefactor', 'vapordiffusionresistancefactor', 'diffusionresistancefactor', 'vapordiffusionresistance', 'vapourresistancefactor', 'vaporresistancefactor', 'diffusionresistance', 'difusioonitakistustegur', 'mudry'],
    sd: ['sd', 'sdvalue', 'sdvaartus'],
    thick: ['thickness', 'paksus', 'd'],
    rho: ['rho', 'density', 'tihedus', 'ρ'],
    color: ['color', 'colour', 'varv', 'rgb'],
    category: ['category', 'kategooria', 'group', 'grupp', 'materialgroup', 'class']
  };
  const keyOf = k => { const n = norm(k); for (const [key, list] of Object.entries(KEYS)) if (list.includes(n)) return key; return null; };
  const num = v => { if (v === undefined || v === null) return NaN; const s = String(v).trim().replace(/\s/g, '').replace(',', '.'); return parseFloat(s); };

  function color(v, seed) {
    if (v) {
      const s = String(v).trim();
      let m = s.match(/^(?:#|0x)([0-9a-f]{6})$/i); if (m) return '#' + m[1].toLowerCase();
      m = s.match(/^(?:#|0x)[0-9a-f]{2}([0-9a-f]{6})$/i); if (m) return '#' + m[1].toLowerCase();
      m = s.match(/^(\d+)[,; ]+(\d+)[,; ]+(\d+)$/); if (m) return '#' + [m[1], m[2], m[3]].map(x => Math.min(255, +x).toString(16).padStart(2, '0')).join('');
      if (/^\d+$/.test(s)) return '#' + (+s & 0xffffff).toString(16).padStart(6, '0');
    }
    let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `hsl(${h % 360} 45% 70%)`.replace(/hsl\((\d+) 45% 70%\)/, (_, d) => hsl2hex(+d, 0.45, 0.70));
  }
  function hsl2hex(h, s, l) { const a = s * Math.min(l, 1 - l); const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); }

  // Andmeid ei tuletata: μ ja sd salvestatakse ainult siis, kui need on failis olemas.
  function toMaterial(p) {
    const name = String(p.name || '').trim();
    const lambda = num(p.lambda);
    if (!name || !(lambda > 0)) return null;
    const mu = num(p.mu), sd = num(p.sd), rho = num(p.rho);
    return { name, lambda, mu: mu > 0 ? mu : null, ...(sd > 0 ? { sd } : {}), ...(rho > 0 ? { rho } : {}), color: color(p.color, name), category: p.category ? String(p.category).trim() : 'Imporditud', ...(mu > 0 ? {} : { muMissing: true }) };
  }

  function fromXML(text) {
    const root = parseXML(text), out = [];
    const props = el => {
      const p = {};
      for (const [k, v] of Object.entries(el.attrs)) { const key = keyOf(k); if (key && p[key] === undefined) p[key] = v; }
      for (const c of el.children) {
        const key = keyOf(c.tag);
        if (key && p[key] === undefined && !c.children.length) p[key] = c.text.trim() || c.attrs.value || c.attrs.Value;
        else if (key && p[key] === undefined && c.attrs.value !== undefined) p[key] = c.attrs.value;
      }
      // kuni kolm taset sügavamale (nt THERM: <Solid><HygroThermal><ThermalConductivityDry>)
      const deep = (e, d) => { for (const g of e.children) { const key = keyOf(g.tag); if (key && key !== 'name' && p[key] === undefined && !g.children.length && g.text.trim()) p[key] = g.text.trim(); if (d < 3) deep(g, d + 1); } };
      for (const c of el.children) deep(c, 1);
      return p;
    };
    const walk = el => {
      const p = props(el);
      if (p.name !== undefined && p.lambda !== undefined) { const m = toMaterial(p); if (m) { out.push(m); return; } }
      el.children.forEach(walk);
    };
    walk(root);
    return out;
  }
  function fromCSV(text) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length) return [];
    const sep = [';', '\t', ','].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
    const split = l => l.split(sep).map(s => s.trim().replace(/^"(.*)"$/, '$1'));
    const head = split(lines[0]).map(keyOf);
    const hasHead = head.includes('name') && head.includes('lambda');
    const cols = hasHead ? head : ['name', 'lambda', 'mu', 'category', 'rho', 'color'];
    return lines.slice(hasHead ? 1 : 0).map(l => { const c = split(l), p = {}; cols.forEach((k, i) => { if (k) p[k] = c[i]; }); return toMaterial(p); }).filter(Boolean);
  }
  function fromJSON(text) {
    const d = JSON.parse(text);
    const list = Array.isArray(d) ? d : (d.materials || d.Materials || []);
    return list.map(o => { const p = {}; for (const [k, v] of Object.entries(o)) { const key = keyOf(k); if (key) p[key] = v; } return toMaterial(p); }).filter(Boolean);
  }
  function parseAny(fileName, text) {
    const ext = (fileName.split('.').pop() || '').toLowerCase();
    const t = text.trim();
    if (ext === 'json' || t.startsWith('{') || t.startsWith('[')) return fromJSON(t);
    if (ext === 'xml' || t.startsWith('<')) return fromXML(t);
    return fromCSV(t);
  }

  function toXML(list) {
    const rows = list.map(m => `  <Material id="${enc(m.id)}" category="${enc(m.category || '')}">\n    <Name>${enc(m.name)}</Name>\n    <Lambda unit="W/(m·K)">${m.lambda}</Lambda>${m.mu != null ? `\n    <Mu>${m.mu}</Mu>` : ''}${m.sd != null ? `\n    <Sd unit="m">${m.sd}</Sd>` : ''}${m.rho ? `\n    <Density unit="kg/m3">${m.rho}</Density>` : ''}\n    <Color>${enc(m.color)}</Color>\n  </Material>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<IsoFluxMaterials version="1">\n${rows}\n</IsoFluxMaterials>\n`;
  }

  const cmpVer = (a, b) => { const p = String(a).split('.').map(Number), q = String(b).split('.').map(Number); for (let i = 0; i < Math.max(p.length, q.length); i++) { const d = (p[i] || 0) - (q[i] || 0); if (d) return d; } return 0; };
  const slug = s => norm(s).slice(0, 40) || 'm';

  // ---------- Raamatukogu ----------
  function create(builtin, store) {
    const lib = { std: builtin, user: [] };
    async function load() {
      try { const t = await store.readData('std-library.json'); if (t) { const d = JSON.parse(t); if (d && Array.isArray(d.materials) && cmpVer(d.version, builtin.version) > 0) lib.std = d; } } catch (e) {}
      try { const t = await store.readData('user-materials.json'); if (t) { const d = JSON.parse(t); if (Array.isArray(d.materials)) lib.user = d.materials; } } catch (e) {}
    }
    const saveUser = () => store.writeData('user-materials.json', JSON.stringify({ version: 1, materials: lib.user }, null, 1));
    function all() {
      const u = new Map(lib.user.map(m => [m.id, m]));
      const std = lib.std.materials.filter(m => !u.has(m.id)).map(m => ({ ...m, source: 'std' }));
      return [...std, ...lib.user];
    }
    function upsertUser(m, source, file) {
      const same = lib.user.find(x => x.id === m.id) || lib.user.find(x => x.name.toLowerCase() === m.name.toLowerCase() && x.source === source);
      if (same) { Object.assign(same, m, { id: same.id, source, ...(file ? { file } : {}) }); return 'updated'; }
      let id = m.id || (source === 'import' ? 'imp.' : 'usr.') + slug(m.name);
      while (lib.user.some(x => x.id === id) || lib.std.materials.some(x => x.id === id && source !== 'std')) id += '_';
      lib.user.push({ ...m, id, source, ...(file ? { file } : {}) });
      return 'added';
    }
    return {
      get stdVersion() { return lib.std.version; },
      get stdNote() { return lib.std.note; },
      load, all,
      categories() { return [...new Set(all().map(m => m.category || 'Muud'))]; },
      async addUser(m) { const r = upsertUser({ ...m, id: m.libId || undefined }, 'user'); await saveUser(); return r; },
      async removeUser(id) { lib.user = lib.user.filter(m => m.id !== id); await saveUser(); },
      async importText(fileName, text) {
        const list = parseAny(fileName, text);
        let added = 0, updated = 0, noMu = 0;
        for (const m of list) { const r = upsertUser(m, 'import', fileName); r === 'added' ? added++ : updated++; if (m.muMissing) noMu++; }
        await saveUser();
        return { found: list.length, added, updated, noMu };
      },
      exportXML(filter) { return toXML(all().filter(filter || (() => true))); },
      // Standardraamatukogu uuendus internetist
      async checkRemote(url) {
        const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const d = await r.json();
        if (!d || !Array.isArray(d.materials) || !d.version) throw new Error('Vigane raamatukogu fail');
        return cmpVer(d.version, lib.std.version) > 0 ? d : null;
      },
      async applyRemote(d) { lib.std = d; await store.writeData('std-library.json', JSON.stringify(d)); }
    };
  }

  return { create, parseAny, parseXML, toXML, cmpVer };
})();
if (typeof module !== 'undefined') module.exports = MatLib;
