// Testlitsents: deterministlik testvõti (EI ole tootmisvõti). Väljund: avalik võti ja litsents testseadmele.
import nacl from 'tweetnacl';
import { createHash } from 'crypto';
const seed = createHash('sha256').update('isoflux2d-test-key').digest();
const kp = nacl.sign.keyPair.fromSeed(new Uint8Array(seed));
const b64 = u => Buffer.from(u).toString('base64'), b64url = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const device = createHash('sha256').update('isoflux2d|w:testdevice').digest('hex').slice(0, 40);
// valikuline argument: riigid komaga, nt `node tests/test_license.mjs FI` → litsents ilma Eestita (riigikontrolli test)
const r = process.argv[2] ? process.argv[2].split(',') : undefined;
const f = process.argv[3] ? process.argv[3].split(',') : undefined; // lisamoodulid, nt `node tests/test_license.mjs EE 3d`
const pb = Buffer.from(JSON.stringify({ v: 1, c: 'IFX-TEST-TEST-TEST', d: device, p: 'pro', e: null, i: Date.now(), ...(r ? { r } : {}), ...(f ? { f } : {}) }));
const sig = nacl.sign.detached(new Uint8Array(pb), kp.secretKey);
console.log(JSON.stringify({ pub: b64(kp.publicKey), license: b64url(pb) + '.' + b64url(sig) }));
