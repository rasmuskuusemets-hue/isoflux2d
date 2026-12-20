// Keeled. Lähtekeel on eesti; teiste keelte sõnastikud on kujul {"eestikeelne tekst": "tõlge"}.
// "{}" võtmes tähistab muutuvat osa (arv, nimi), tõlkes asendatakse see samas järjekorras ({0}, {1} – kindel järjekord).
// Tõlge tehakse DOM-i tekstisõlmedele (sh hiljem lisatud) ja aruande tekstidele; kasutaja sisestatud väljade väärtusi ei tõlgita.
import en from './i18n/en.json';

const DICTS = { en };
export const LANGS = [{ code: 'et', name: 'Eesti', locale: 'et-EE' }, { code: 'en', name: 'English', locale: 'en-GB' }];
const KEY = 'isoflux2d.lang';

function detect() {
  try { const s = localStorage.getItem(KEY); if (s && LANGS.some(l => l.code === s)) return s; } catch (e) { /* ignore */ }
  try { if (localStorage.getItem('isoflux2d.recent.v1') || localStorage.getItem('s2d.data.license') || localStorage.getItem('isoflux2d.p')) return 'et'; } catch (e) { /* ignore */ } // olemasolev kasutaja
  const n = (typeof navigator !== 'undefined' && (navigator.language || '')).toLowerCase();
  return !n || n.startsWith('et') ? 'et' : 'en';
}
export const lang = detect();
export const locale = (LANGS.find(l => l.code === lang) || LANGS[0]).locale;
export const chosen = (() => { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } })();

const norm = s => s.replace(/\s+/g, ' ').trim();
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let D = null, PAT = [];
(function compile() {
  const src = DICTS[lang]; if (!src) return;
  D = new Map();
  for (const [k, v] of Object.entries(src)) {
    const nk = norm(k);
    if (nk.includes('{}')) PAT.push([new RegExp('^' + nk.split('{}').map(esc).join('([\\s\\S]*?)') + '$'), v, nk.replace(/\{\}/g, '').length]);
    else D.set(nk, v);
  }
  PAT.sort((a, b) => b[2] - a[2]);
})();

function fill(v, args) { let i = 0; return v.replace(/\{(\d*)\}/g, (m, n) => { const a = args[n === '' ? i++ : +n]; return a == null ? '' : tr(a); }); }
function one(n) {
  const r = D.get(n); if (r != null) return r;
  for (const [re, v] of PAT) { const m = re.exec(n); if (m) return fill(v, m.slice(1)); }
  return n;
}
/** Tõlgi tekst (tühikud alguses ja lõpus säilivad). Tundmatu tekst jääb muutmata. */
export function tr(s) {
  if (!D || s == null) return s;
  s = String(s); const n = norm(s); if (!n || !/[A-Za-zÀ-ž]/.test(n)) return s;
  let r = one(n);
  if (r === n) { // lause kaupa
    const parts = n.split(/(?<=[.!?])\s+(?=[A-ZÕÄÖÜ„(])/);
    if (parts.length > 1) { // ahne: pikim järjestikuste lausete jada, mis on sõnastikus
      const o = []; let ch = false;
      for (let i = 0; i < parts.length;) {
        let j = parts.length, q = null;
        for (; j > i; j--) { const k = parts.slice(i, j).join(' '), v = one(k); if (v !== k) { q = v; break; } }
        if (q != null) { o.push(q); ch = true; i = j; } else { o.push(parts[i]); i++; }
      }
      if (ch) r = o.join(' ');
    }
  }
  if (r === n) return s;
  return s.match(/^\s*/)[0] + r + s.match(/\s*$/)[0];
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'svg']);
function skipped(el) { for (let e = el; e; e = e.parentElement) { if (SKIP.has(e.tagName) || (e.hasAttribute && e.hasAttribute('data-noi18n'))) return true; } return false; }
function doText(n) { if (!n.parentElement || skipped(n.parentElement)) return; const t = tr(n.data); if (t !== n.data) n.data = t; }
const ATTR = ['title', 'placeholder', 'aria-label'];
function doEl(el) { if (el.closest && el.closest('[data-noi18n]')) return; for (const a of ATTR) { const v = el.getAttribute(a); if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } } }
function walk(root) {
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1) return;
  doEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode; if (n.nodeType === 3) doText(n); else doEl(n); }
}
/** Tõlgi leht ja jälgi edasisi muutusi. */
export function start() {
  document.documentElement.lang = lang;
  if (!D) return;
  walk(document.body);
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  const td = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  if (td && td.set) Object.defineProperty(document, 'title', { get() { return td.get.call(this); }, set(v) { td.set.call(this, tr(v)); }, configurable: true });
  document.title = document.title;
}
/** Vaheta keelt (rakendub pärast uuesti laadimist). */
export function setLang(code) { try { localStorage.setItem(KEY, code); } catch (e) { /* ignore */ } }

window.I18N = { tr, t: tr, lang, locale, chosen, LANGS, start, setLang };
