// Riigiprofiilid: riigi standardite ja nõuete järgi muutuvad väärtused.
// Arvutusmootor (EN ISO 10211, 6946, 13788) on kõigil sama; profiil määrab vaikimisi piirtingimused,
// hindamise piirväärtused ja aruandevormid. Uue riigi lisamine = uus kirje siia (väärtused peab kontrollima
// selle riigi ehitusfüüsika spetsialist) ja vajadusel uus aruandevorm.
export const PROFILES = {
  EE: {
    code: 'EE',
    name: { et: 'Eesti', en: 'Estonia' },
    standards: 'EN ISO 10211, EN ISO 6946, EN ISO 13788',
    // sisepinna temperatuuriteguri nõue, mida tulemuste paneel kontrollib
    fRsiMin: 0.75,
    fRsiNote: { et: 'Eestis levinud nõue', en: 'common requirement in Estonia' },
    // pinnatakistus sisepinnal kondensatsiooni/hallituse kontrolliks (EN ISO 13788)
    RsiCond: 0.25,
    // vaikimisi piirtingimused uues töös
    bcIn: { T: 20, RH: 50, Rs: 0.13 },
    bcOut: { T: -20, RH: 90, Rs: 0.04 },
    // aruandevormid: full = täisaruanne, est = Eesti „Tarindite liitekoha arvutustabel“
    forms: ['full', 'est']
  }
};
// Riigid, mille profiil on töös (näidatakse valikus, aga ei saa veel valida)
export const COMING = [
  { code: 'FI', name: { et: 'Soome', en: 'Finland' } },
  { code: 'LV', name: { et: 'Läti', en: 'Latvia' } },
  { code: 'DE', name: { et: 'Saksamaa', en: 'Germany' } }
];
export const DEFAULT = 'EE';
const KEY = 'isoflux2d.country';

export function get(code) { return PROFILES[code] || PROFILES[DEFAULT]; }
export function name(code, lang) { const p = PROFILES[code] || COMING.find(c => c.code === code); return p ? (p.name[lang] || p.name.et) : code; }
export function getDefault() { try { const c = localStorage.getItem(KEY); if (c && PROFILES[c]) return c; } catch (e) { /* ignore */ } return DEFAULT; }
export function setDefault(code) { try { localStorage.setItem(KEY, code); } catch (e) { /* ignore */ } }

window.Profiles = { PROFILES, COMING, DEFAULT, get, name, getDefault, setDefault };
