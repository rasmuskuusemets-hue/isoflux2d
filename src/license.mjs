// IsoFlux2D litsents: kood aktiveeritakse serveris (1 kood = 1 seade), vastuseks Ed25519 allkirjaga
// litsents, mida kontrollitakse edaspidi ilma internetita.
import nacl from 'tweetnacl';

const cfg = () => (typeof window !== 'undefined' && window.IFX_LIC) || {};
const ub64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };

export async function sha256hex(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// kontrollib allkirja, seadet ja kehtivust; tagastab {ok, plan, code, expires, countries, reason}
// features: lisamoodulid (nt '3d' – IsoFlux3D, eraldi litsents ka Pro kasutajale)
// countries: riigiprofiilid, mida litsents lubab (vanemates litsentsides puudub → ['EE'])
export function verify(token, device, now = Date.now()) {
  try {
    if (!token) return { ok: false, reason: 'none' };
    const [p, s] = String(token).split('.'); if (!p || !s) return { ok: false, reason: 'format' };
    const pb = ub64(p), sig = ub64(s), pub = ub64(cfg().pub || '');
    if (pub.length !== 32 || !nacl.sign.detached.verify(pb, sig, pub)) return { ok: false, reason: 'signature' };
    const o = JSON.parse(new TextDecoder().decode(pb));
    if (o.d !== device) return { ok: false, reason: 'device' };
    if (o.e != null && now > o.e) return { ok: false, reason: 'expired', code: o.c, expires: o.e, plan: o.p };
    if (o.i && now + 2 * 864e5 < o.i) return { ok: false, reason: 'clock' };
    return { ok: true, plan: o.p, code: o.c, expires: o.e, issued: o.i, countries: Array.isArray(o.r) && o.r.length ? o.r : ['EE'], features: Array.isArray(o.f) ? o.f : [] };
  } catch (e) { return { ok: false, reason: 'format' }; }
}

export async function activate(code, device, version) {
  const url = cfg().url; if (!url) throw new Error('Litsentsiserver pole seadistatud.');
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, device, version }) });
  return r.json();
}

if (typeof window !== 'undefined') window.License = { verify, activate, sha256hex };
