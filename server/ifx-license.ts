// IsoFlux2D litsentsi aktiveerimine (Supabase Edge Function „ifx-license“, verify_jwt = false).
// 1 kood = N seadet (vaikimisi 1). Vastus on Ed25519 allkirjaga litsents, mida programm kontrollib ilma internetita.
// Litsentsi sisu: v versioon, c kood, d seade, p plaan, e aegumine (ms), i väljastus (ms), r riigiprofiilid, f lisamoodulid (nt '3d').
import { createClient } from 'jsr:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let keyCache: { priv: CryptoKey; pub: string } | null = null;
async function keys() {
  if (keyCache) return keyCache;
  let { data } = await sb.from('ifx_keys').select('public_key, private_key').eq('id', 1).maybeSingle();
  if (!data) {
    const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
    const priv = b64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey)));
    const ins = await sb.from('ifx_keys').insert({ id: 1, public_key: pub, private_key: priv });
    if (ins.error) { const r = await sb.from('ifx_keys').select('public_key, private_key').eq('id', 1).single(); data = r.data!; }
    else data = { public_key: pub, private_key: priv };
  }
  const priv = await crypto.subtle.importKey('pkcs8', unb64(data.private_key), { name: 'Ed25519' }, false, ['sign']);
  keyCache = { priv, pub: data.public_key };
  return keyCache;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (req.method === 'GET') { const k = await keys(); return json({ publicKey: k.pub, alg: 'Ed25519' }); }
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    const body = await req.json().catch(() => ({}));
    const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
    const device = String(body.device || '').replace(/[^a-f0-9]/gi, '').slice(0, 128);
    const version = String(body.version || '').slice(0, 32);
    if (!code || device.length < 16) return json({ ok: false, error: 'bad_request' }, 400);
    const { data, error } = await sb.rpc('ifx_activate', { p_code: code, p_device: device, p_version: version });
    if (error) return json({ ok: false, error: 'server' }, 500);
    if (!data.ok) return json(data, 200);
    const countries = Array.isArray(data.countries) && data.countries.length ? data.countries.map((c: string) => String(c).toUpperCase().slice(0, 2)) : ['EE'];
    const features = Array.isArray(data.features) ? data.features.map((f: string) => String(f).toLowerCase().slice(0, 16)) : [];
    const payload = { v: 1, c: data.code, d: device, p: data.plan, e: data.expires_at ? Date.parse(data.expires_at) : null, i: Date.now(), r: countries, f: features };
    const pb = new TextEncoder().encode(JSON.stringify(payload));
    const k = await keys();
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, k.priv, pb));
    return json({ ok: true, plan: data.plan, expires_at: data.expires_at, again: data.again, countries, features, license: b64url(pb) + '.' + b64url(sig) });
  } catch (e) {
    return json({ ok: false, error: 'server' }, 500);
  }
});
