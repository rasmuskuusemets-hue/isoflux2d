// Kirjutab src/materials.json avalikku repo isoflux2d-releases (haru main), et programmid saaksid raamatukogu uuendusi.
import { readFileSync } from 'node:fs';
const token = process.env.GH_TOKEN, repo = process.env.TARGET_REPO;
if (!token || !repo) { console.log('RELEASES_TOKEN puudub – jätan vahele.'); process.exit(0); }
const api = `https://api.github.com/repos/${repo}/contents/materials.json`;
const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'isoflux2d-release' };
const cur = await fetch(api + '?ref=main', { headers: h });
const sha = cur.ok ? (await cur.json()).sha : undefined;
console.log('olemasolev fail:', cur.status, sha || '-');
const body = { message: 'Materjalide raamatukogu ' + JSON.parse(readFileSync('src/materials.json', 'utf8')).version, content: readFileSync('src/materials.json').toString('base64'), branch: 'main', ...(sha ? { sha } : {}) };
const r = await fetch(api, { method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const t = await r.text();
console.log('PUT', r.status, t.slice(0, 300));
if (!r.ok) process.exit(1);
