// IFC import (Archicad, Revit jt) web-ifc teegiga: elemendid kolmnurkvõrkudena maailma koordinaatides (m, z üles),
// materjalinimed ja kihilised elemendid (IfcMaterialLayerSetUsage → kihid kohaliku telje suunas).
// Töötab brauseris ja Node'is: api = initialiseeritud web-ifc IfcAPI.
import * as W from 'web-ifc';

const SKIP = new Set([W.IFCSPACE, W.IFCOPENINGELEMENT, W.IFCSITE, W.IFCBUILDINGSTOREY, W.IFCBUILDING, W.IFCANNOTATION, W.IFCGRID, W.IFCVIRTUALELEMENT].filter(Boolean));

const val = x => x == null ? null : (typeof x === 'object' && 'value' in x ? x.value : x);
const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export async function createAPI(locate) {
  const api = new W.IfcAPI();
  await api.Init(locate, true);
  return api;
}

// IfcLocalPlacement → {o, X, Y, Z} mudeliühikutes (ainult IfcAxis2Placement3D)
function placement(api, id, pid, depth = 0) {
  const I = {o: [0, 0, 0], X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1]};
  if (!pid || depth > 50) return I;
  const lp = api.GetLine(id, pid);
  if (!lp || !lp.RelativePlacement) return I;
  const parent = lp.PlacementRelTo ? placement(api, id, val(lp.PlacementRelTo), depth + 1) : I;
  const ap = api.GetLine(id, val(lp.RelativePlacement));
  const loc = ap.Location ? api.GetLine(id, val(ap.Location)).Coordinates.map(val) : [0, 0, 0];
  while (loc.length < 3) loc.push(0);
  let Z = ap.Axis ? norm3(api.GetLine(id, val(ap.Axis)).DirectionRatios.map(val)) : [0, 0, 1];
  let X = ap.RefDirection ? api.GetLine(id, val(ap.RefDirection)).DirectionRatios.map(val) : [1, 0, 0];
  while (X.length < 3) X.push(0);
  X = norm3(X.map((v, i) => v - dot(X, Z) * Z[i]));
  if (!Number.isFinite(X[0]) || Math.hypot(...X) < 1e-9) X = Math.abs(Z[0]) < 0.9 ? norm3(cross([0, 1, 0], Z)) : norm3(cross(Z, [0, 0, 1]));
  const Y = cross(Z, X);
  const apply = v => [0, 1, 2].map(a => parent.X[a] * v[0] + parent.Y[a] * v[1] + parent.Z[a] * v[2]);
  return {o: apply(loc).map((v, a) => v + parent.o[a]), X: apply(X), Y: apply(Y), Z: apply(Z)};
}

function materialInfo(api, id, matId) {
  if (!matId) return null;
  const m = api.GetLine(id, matId, true);
  const name = o => o && val(o.Name) || null;
  const t = m && m.type;
  if (t === W.IFCMATERIAL) return {names: [name(m)]};
  if (t === W.IFCMATERIALLAYERSETUSAGE) {
    const ls = m.ForLayerSet, layers = (ls.MaterialLayers || []).map(l => ({name: name(l.Material) || 'Kiht', t: +val(l.LayerThickness) || 0}));
    return {names: layers.map(l => l.name), usage: {layers, dir: val(m.LayerSetDirection), sense: val(m.DirectionSense), offset: +val(m.OffsetFromReferenceLine) || 0}};
  }
  if (t === W.IFCMATERIALLAYERSET) { const layers = (m.MaterialLayers || []).map(l => ({name: name(l.Material) || 'Kiht', t: +val(l.LayerThickness) || 0})); layers.sort((a, b) => b.t - a.t); return {names: layers.map(l => l.name), note: 'kihid ilma asukohata'}; }
  if (t === W.IFCMATERIALLIST) return {names: (m.Materials || []).map(name).filter(Boolean)};
  if (t === W.IFCMATERIALCONSTITUENTSET) return {names: (m.MaterialConstituents || []).map(c => name(c.Material)).filter(Boolean)};
  if (t === W.IFCMATERIALPROFILESETUSAGE) return {names: (m.ForProfileSet.MaterialProfiles || []).map(p => name(p.Material)).filter(Boolean)};
  if (t === W.IFCMATERIALPROFILESET) return {names: (m.MaterialProfiles || []).map(p => name(p.Material)).filter(Boolean)};
  if (t === W.IFCMATERIALLAYER) return {names: [name(m.Material)]};
  return {names: [name(m)].filter(Boolean)};
}

/** Loe IFC fail. Tagastab {elements:[{id, type, name, material, layers, solids:[Float64Array]}], warnings}. */
export function readIFC(api, bytes) {
  const id = api.OpenModel(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), {COORDINATE_TO_ORIGIN: false});
  const warnings = [];
  // element → materjal (ka tüübi kaudu)
  const matOf = new Map();
  const rels = api.GetLineIDsWithType(id, W.IFCRELASSOCIATESMATERIAL);
  for (let i = 0; i < rels.size(); i++) { const r = api.GetLine(id, rels.get(i)); for (const o of r.RelatedObjects || []) matOf.set(val(o), val(r.RelatingMaterial)); }
  const typeOf = new Map();
  const trs = api.GetLineIDsWithType(id, W.IFCRELDEFINESBYTYPE);
  for (let i = 0; i < trs.size(); i++) { const r = api.GetLine(id, trs.get(i)); for (const o of r.RelatedObjects || []) typeOf.set(val(o), val(r.RelatingType)); }
  const els = new Map();
  api.StreamAllMeshes(id, mesh => {
    const eid = mesh.expressID, line = api.GetLine(id, eid);
    if (SKIP.has(line.type)) return;
    let el = els.get(eid);
    if (!el) {
      const mi = materialInfo(api, id, matOf.get(eid) ?? (typeOf.has(eid) ? matOf.get(typeOf.get(eid)) : null));
      el = {id: eid, type: api.GetNameFromTypeCode(line.type), name: val(line.Name) || api.GetNameFromTypeCode(line.type), material: mi ? mi.names[0] || null : null, materials: mi ? mi.names : [], usage: mi && mi.usage, placementId: line.ObjectPlacement ? val(line.ObjectPlacement) : null, solids: [], scale: 1};
      els.set(eid, el);
    }
    for (let g = 0; g < mesh.geometries.size(); g++) {
      const pg = mesh.geometries.get(g), geo = api.GetGeometry(id, pg.geometryExpressID);
      const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      const T = pg.flatTransformation; el.scale = Math.hypot(T[0], T[1], T[2]) || 1;
      const out = new Float64Array(ix.length * 3);
      for (let q = 0; q < ix.length; q++) {
        const o = ix[q] * 6, x = v[o], y = v[o + 1], z = v[o + 2];
        const wx = T[0] * x + T[4] * y + T[8] * z + T[12], wy = T[1] * x + T[5] * y + T[9] * z + T[13], wz = T[2] * x + T[6] * y + T[10] * z + T[14];
        // web-ifc: y üles → IFC: z üles
        out[q * 3] = wx; out[q * 3 + 1] = -wz; out[q * 3 + 2] = wy;
      }
      if (out.length >= 36) el.solids.push(out);
      geo.delete && geo.delete();
    }
  });
  // kihid: kohalik telg ja kihtide vahemikud meetrites
  for (const el of els.values()) {
    if (!el.usage || !el.placementId) continue;
    const P = placement(api, id, el.placementId), s = el.scale, u = el.usage;
    const axis = u.dir === 'AXIS1' ? P.X : u.dir === 'AXIS3' ? P.Z : P.Y, sign = u.sense === 'NEGATIVE' ? -1 : 1;
    let t = u.offset * s; const list = [];
    for (const L of u.layers) { const t1 = t + sign * L.t * s; list.push([Math.min(t, t1), Math.max(t, t1), L.name]); t = t1; }
    el.layers = {origin: P.o.map(v => v * s), axis, list};
  }
  for (const el of els.values()) if (!el.material) warnings.push(`„${el.name}“: materjal puudub`);
  // kattumiste järjekord: hilisem element kirjutab varasema üle. Seinad ja katted enne, plaadid/talad/postid/kinnitid
  // pärast (läbivad konstruktsioonid ongi külmasillad); sama rühma sees suurem enne väiksemat.
  const PRI = {IFCCOVERING: 0, IFCWALL: 1, IFCWALLSTANDARDCASE: 1, IFCCURTAINWALL: 1, IFCROOF: 1, IFCPLATE: 2, IFCSLAB: 3, IFCFOOTING: 3, IFCSTAIR: 3, IFCBEAM: 4, IFCCOLUMN: 4, IFCMEMBER: 4, IFCWINDOW: 5, IFCDOOR: 5, IFCBUILDINGELEMENTPROXY: 6, IFCDISCRETEACCESSORY: 7, IFCMECHANICALFASTENER: 7, IFCREINFORCINGBAR: 7};
  const vol = e => { let v = 0; for (const t of e.solids) for (let q = 0; q < t.length; q += 9) { const a = [t[q], t[q + 1], t[q + 2]], b = [t[q + 3], t[q + 4], t[q + 5]], c = [t[q + 6], t[q + 7], t[q + 8]]; v += dot(a, cross(b, c)) / 6; } return Math.abs(v); };
  for (const e of els.values()) { e.volume = vol(e); e.pri = PRI[e.type.toUpperCase()] ?? 5; }
  api.CloseModel(id);
  const list = [...els.values()].filter(e => e.solids.length).sort((a, b) => a.pri - b.pri || b.volume - a.volume);
  return {elements: list.map(({usage, placementId, scale, pri, ...e}) => e), warnings};
}

const G = typeof window !== 'undefined' ? window : null;
if (G) G.IFCImport = {createAPI, readIFC};
