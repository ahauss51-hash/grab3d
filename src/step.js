// Grab3D — outils géométriques : simplification par grille et écriture STEP (AP214).
// Aucune dépendance : utilisable dans l'extension et sous Node pour les tests.

/** Simplification par regroupement de sommets sur une grille de pas `cell` (mm). */
export function simplify(verts, tris, cell) {
  const n = verts.length / 3;
  const map = new Map();
  const sums = [];
  const remap = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const x = verts[3 * i], y = verts[3 * i + 1], z = verts[3 * i + 2];
    const key = Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
    let id = map.get(key);
    if (id === undefined) { id = sums.length; map.set(key, id); sums.push([0, 0, 0, 0]); }
    const s = sums[id]; s[0] += x; s[1] += y; s[2] += z; s[3]++;
    remap[i] = id;
  }
  const outV = new Float64Array(sums.length * 3);
  sums.forEach((s, i) => { outV[3 * i] = s[0] / s[3]; outV[3 * i + 1] = s[1] / s[3]; outV[3 * i + 2] = s[2] / s[3]; });
  return { verts: outV, tris: cleanTris(outV, tris, remap) };
}

/** Supprime les triangles dégénérés et les doublons (y compris faces recto/verso). */
export function cleanTris(verts, tris, remap = null) {
  const seen = new Set();
  const out = [];
  for (let t = 0; t < tris.length; t += 3) {
    let a = tris[t], b = tris[t + 1], c = tris[t + 2];
    if (remap) { a = remap[a]; b = remap[b]; c = remap[c]; }
    if (a === b || b === c || a === c) continue;
    const k = [a, b, c].sort((p, q) => p - q).join(',');
    if (seen.has(k)) continue;
    const nrm = newell(verts, [a, b, c]);
    if (Math.hypot(...nrm) < 1e-9) continue;
    seen.add(k);
    out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

export function bbox(verts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < verts.length; i += 3)
    for (let k = 0; k < 3; k++) { const v = verts[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Boîte englobante sous forme de sommets + 6 faces quadrangulaires orientées vers l'extérieur. */
export function boxMesh({ min, max }) {
  const [x0, y0, z0] = min, [x1, y1, z1] = max;
  const verts = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
  return { verts: Float64Array.from(verts), faces };
}

function newell(v, poly) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] * 3, b = poly[(i + 1) % poly.length] * 3;
    nx += (v[a + 1] - v[b + 1]) * (v[a + 2] + v[b + 2]);
    ny += (v[a + 2] - v[b + 2]) * (v[a] + v[b]);
    nz += (v[a] - v[b]) * (v[a + 1] + v[b + 1]);
  }
  return [nx, ny, nz];
}

const norm = (p) => { const l = Math.hypot(...p); return l ? p.map((x) => x / l) : null; };

function stepName(s) {
  return String(s || 'modele').normalize('NFD').replace(/[^\x20-\x7E]/g, '').replace(/'/g, '').slice(0, 80) || 'modele';
}

/**
 * Écrit un STEP AP214 à facettes planes (mm).
 * faces : tableau de polygones (indices de sommets), orientés CCW vu de l'extérieur.
 * faces : soit une liste de polygones (un seul corps, fermé si solid=true),
 *         soit une liste de corps { faces: [{ outer, holes }], closed } (voir buildBrep).
 * Si tous les corps sont fermés → solides (MANIFOLD_SOLID_BREP), sinon surfaces (SHELL_BASED_SURFACE_MODEL).
 */
export function writeStep(verts, faces, { name = 'modele', solid = false } = {}) {
  const L = [];
  let id = 0;
  const add = (s) => { L.push('#' + (++id) + '=' + s + ';'); return '#' + id; };
  const f = (x) => { let n = Math.round(x * 1e4) / 1e4; if (n === 0) n = 0; return n.toFixed(4).replace(/0+$/, ''); };
  const fd = (x) => { let n = Math.round(x * 1e8) / 1e8; if (n === 0) n = 0; return n.toFixed(8).replace(/0+$/, ''); };
  const dir = (p) => add(`DIRECTION('',(${fd(p[0])},${fd(p[1])},${fd(p[2])}))`);
  const P = (i) => [verts[3 * i], verts[3 * i + 1], verts[3 * i + 2]];
  const nm = stepName(name);

  const cp = new Map(), vp = new Map();
  const vertex = (i) => {
    if (!vp.has(i)) {
      const p = P(i);
      const c = add(`CARTESIAN_POINT('',(${f(p[0])},${f(p[1])},${f(p[2])}))`);
      cp.set(i, c);
      vp.set(i, add(`VERTEX_POINT('',${c})`));
    }
    return vp.get(i);
  };
  const edges = new Map();
  const edge = (a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), k = lo + ',' + hi;
    if (!edges.has(k)) {
      const va = vertex(lo), vb = vertex(hi);
      const pa = P(lo), pb = P(hi);
      const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
      const len = Math.hypot(...d);
      const vec = add(`VECTOR('',${dir(norm(d))},${f(len)})`);
      const line = add(`LINE('',${cp.get(lo)},${vec})`);
      edges.set(k, add(`EDGE_CURVE('',${va},${vb},${line},.T.)`));
    }
    return add(`ORIENTED_EDGE('',*,*,${edges.get(k)},${a === lo ? '.T.' : '.F.'})`);
  };

  const loopOf = (poly) => add(`EDGE_LOOP('',(${poly.map((a, i) => edge(a, poly[(i + 1) % poly.length])).join(',')}))`);
  const writeFace = (fc) => {
    const outer = Array.isArray(fc) ? fc : fc.outer;
    const holes = Array.isArray(fc) ? [] : (fc.holes || []);
    const n = norm(newell(verts, outer));
    if (!n) return null;
    const p0 = P(outer[0]), p1 = P(outer[1]);
    let r = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const dot = r[0] * n[0] + r[1] * n[1] + r[2] * n[2];
    r = norm([r[0] - dot * n[0], r[1] - dot * n[1], r[2] - dot * n[2]]);
    if (!r) return null;
    outer.forEach(vertex);
    const bounds = [add(`FACE_OUTER_BOUND('',${loopOf(outer)},.T.)`)];
    for (const h of holes) if (h.length >= 3) bounds.push(add(`FACE_BOUND('',${loopOf(h)},.T.)`));
    const ax = add(`AXIS2_PLACEMENT_3D('',${cp.get(outer[0])},${dir(n)},${dir(r)})`);
    const plane = add(`PLANE('',${ax})`);
    return add(`ADVANCED_FACE('',(${bounds.join(',')}),${plane},.T.)`);
  };

  // Compatibilité : liste de polygones simple → un seul corps.
  const list = faces.length && (Array.isArray(faces[0]) && typeof faces[0][0] === 'number' || faces[0].outer)
    ? [{ faces, closed: solid }] : faces;
  const shells = [];
  for (const body of list) {
    const ids = body.faces.map(writeFace).filter(Boolean);
    if (ids.length) shells.push({ ids, closed: body.closed });
  }
  if (!shells.length) throw new Error('Aucune face exportable.');

  let items, repType;
  if (shells.every((b) => b.closed)) {
    items = shells.map((b, i) => add(`MANIFOLD_SOLID_BREP('${nm}${shells.length > 1 ? ' ' + (i + 1) : ''}',${add(`CLOSED_SHELL('',(${b.ids.join(',')}))`)})`));
    repType = 'ADVANCED_BREP_SHAPE_REPRESENTATION';
  } else {
    const sh = shells.map((b) => add(`${b.closed ? 'CLOSED' : 'OPEN'}_SHELL('',(${b.ids.join(',')}))`));
    items = [add(`SHELL_BASED_SURFACE_MODEL('${nm}',(${sh.join(',')}))`)];
    repType = 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION';
  }

  const len = add(`( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )`);
  const ang = add(`( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )`);
  const sol = add(`( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )`);
  const unc = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${len},'distance_accuracy_value','confusion accuracy')`);
  const ctx = add(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${len},${ang},${sol})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const o = add(`CARTESIAN_POINT('',(0.,0.,0.))`);
  const origin = add(`AXIS2_PLACEMENT_3D('',${o},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
  const rep = add(`${repType}('${nm}',(${origin},${items.join(',')}),${ctx})`);
  const appCtx = add(`APPLICATION_CONTEXT('core data for automotive mechanical design processes')`);
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${appCtx})`);
  const pctx = add(`PRODUCT_CONTEXT('',${appCtx},'mechanical')`);
  const prod = add(`PRODUCT('${nm}','${nm}','',(${pctx}))`);
  const pdf = add(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
  const pdc = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${appCtx},'design')`);
  const pd = add(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`);
  const pds = add(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  add(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
  add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${prod}))`);

  const date = new Date().toISOString().slice(0, 19);
  return [
    'ISO-10303-21;', 'HEADER;',
    `FILE_DESCRIPTION(('Grab3D export'),'2;1');`,
    `FILE_NAME('${nm}.step','${date}',(''),(''),'Grab3D','Grab3D','');`,
    `FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));`,
    'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n');
}

/** Convertit une liste plate de triangles en polygones pour writeStep. */
export const trisToFaces = (tris) => { const out = []; for (let i = 0; i < tris.length; i += 3) out.push([tris[i], tris[i + 1], tris[i + 2]]); return out; };

/**
 * Transforme un maillage triangulé en B-rep à faces planes :
 *  1. réoriente les triangles de façon cohérente (corrige les faces retournées) ;
 *  2. sépare les corps (composantes connexes), détecte les corps fermés (→ solides, normales vers l'extérieur) ;
 *  3. fusionne les triangles adjacents coplanaires en une seule face (avec trous éventuels) ;
 *  4. supprime les sommets alignés sur les arêtes partagées par exactement deux faces.
 * Retourne { bodies: [{ faces: [{ outer, holes }], closed }], stats }.
 */
export function buildBrep(verts, tris, { merge = true, angleDeg = 0.5, distTol = 0.05, lineTol = 0.01 } = {}) {
  const nT = tris.length / 3;
  const T = new Array(nT);
  for (let i = 0; i < nT; i++) T[i] = [tris[3 * i], tris[3 * i + 1], tris[3 * i + 2]];
  const P = (i) => [verts[3 * i], verts[3 * i + 1], verts[3 * i + 2]];
  const ek = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
  const hasDir = (t, a, b) => (t[0] === a && t[1] === b) || (t[1] === a && t[2] === b) || (t[2] === a && t[0] === b);

  const edgeTris = new Map();
  T.forEach((t, i) => { for (let k = 0; k < 3; k++) { const key = ek(t[k], t[(k + 1) % 3]); const l = edgeTris.get(key); l ? l.push(i) : edgeTris.set(key, [i]); } });

  // 1-2. Orientation cohérente par propagation + composantes
  const comp = new Int32Array(nT).fill(-1);
  const comps = [];
  for (let s = 0; s < nT; s++) {
    if (comp[s] >= 0) continue;
    const c = comps.length, members = [s];
    let closed = true;
    comp[s] = c;
    for (let q = 0; q < members.length; q++) {
      const i = members[q], t = T[i];
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3];
        const l = edgeTris.get(ek(a, b));
        if (l.length !== 2) { closed = false; continue; }
        const j = l[0] === i ? l[1] : l[0];
        if (comp[j] < 0) {
          if (hasDir(T[j], a, b)) { const u = T[j]; T[j] = [u[0], u[2], u[1]]; }
          comp[j] = c; members.push(j);
        } else if (hasDir(T[j], a, b)) closed = false; // incohérence (surface non orientable)
      }
    }
    if (closed) {
      let vol = 0;
      for (const i of members) {
        const [a, b, cc] = T[i].map(P);
        vol += a[0] * (b[1] * cc[2] - b[2] * cc[1]) - a[1] * (b[0] * cc[2] - b[2] * cc[0]) + a[2] * (b[0] * cc[1] - b[1] * cc[0]);
      }
      if (vol < 0) for (const i of members) { const u = T[i]; T[i] = [u[0], u[2], u[1]]; }
    }
    comps.push({ members, closed });
  }

  // 3. Fusion des triangles coplanaires
  const nrm = T.map((t) => norm(newell(verts, t)));
  const cosTol = merge ? Math.cos((angleDeg * Math.PI) / 180) : 2;
  const region = new Int32Array(nT).fill(-1);
  const regions = [];
  for (let s = 0; s < nT; s++) {
    if (region[s] >= 0) continue;
    const r = regions.length, n0 = nrm[s], p0 = P(T[s][0]);
    const d0 = n0[0] * p0[0] + n0[1] * p0[1] + n0[2] * p0[2];
    const members = [s];
    region[s] = r;
    for (let q = 0; q < members.length; q++) {
      const t = T[members[q]];
      for (let k = 0; k < 3; k++) {
        const l = edgeTris.get(ek(t[k], t[(k + 1) % 3]));
        if (l.length !== 2) continue;
        for (const j of l) {
          if (region[j] >= 0 || comp[j] !== comp[s]) continue;
          const nj = nrm[j];
          if (nj[0] * n0[0] + nj[1] * n0[1] + nj[2] * n0[2] < cosTol) continue;
          if (!T[j].every((v) => { const p = P(v); return Math.abs(n0[0] * p[0] + n0[1] * p[1] + n0[2] * p[2] - d0) < distTol; })) continue;
          region[j] = r; members.push(j);
        }
      }
    }
    regions.push({ members, comp: comp[s] });
  }

  // Contours de chaque région
  const faceLoops = []; // { comp, loops: [[...]] }
  for (const reg of regions) {
    const de = new Set();
    for (const i of reg.members) { const t = T[i]; for (let k = 0; k < 3; k++) de.add(t[k] + '>' + t[(k + 1) % 3]); }
    const next = new Map();
    let ok = true;
    for (const e of de) {
      const [a, b] = e.split('>');
      if (de.has(b + '>' + a)) continue;
      if (next.has(+a)) { ok = false; break; }
      next.set(+a, +b);
    }
    const loops = [];
    if (ok) {
      const seen = new Set();
      for (const start of next.keys()) {
        if (seen.has(start)) continue;
        const loop = [];
        let v = start;
        while (!seen.has(v)) { seen.add(v); loop.push(v); v = next.get(v); if (v === undefined) { ok = false; break; } }
        if (!ok || v !== start) { ok = false; break; }
        loops.push(loop);
      }
    }
    if (ok && loops.length) faceLoops.push({ comp: reg.comp, loops, normal: nrm[reg.members[0]] });
    else for (const i of reg.members) faceLoops.push({ comp: reg.comp, loops: [T[i].slice()], normal: nrm[i] });
  }

  // 4. Sommets alignés sur une arête partagée par exactement deux faces
  const vFaces = new Map();
  faceLoops.forEach((f, fi) => f.loops.forEach((l) => l.forEach((v) => { const s = vFaces.get(v); s ? s.add(fi) : vFaces.set(v, new Set([fi])); })));
  const straight = (a, v, b) => {
    const A = P(a), V = P(v), B = P(b);
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [V[0] - A[0], V[1] - A[1], V[2] - A[2]];
    const L = Math.hypot(...d); if (!L) return false;
    const t = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / (L * L);
    if (t <= 0 || t >= 1) return false;
    const c = [w[1] * d[2] - w[2] * d[1], w[2] * d[0] - w[0] * d[2], w[0] * d[1] - w[1] * d[0]];
    return Math.hypot(...c) / L < lineTol;
  };
  const okEverywhere = new Map(); // v → bool
  for (const f of faceLoops) for (const l of f.loops) l.forEach((v, i) => {
    if (vFaces.get(v).size !== 2) { okEverywhere.set(v, false); return; }
    const s = straight(l[(i + l.length - 1) % l.length], v, l[(i + 1) % l.length]);
    okEverywhere.set(v, (okEverywhere.get(v) ?? true) && s);
  });
  const removable = (v) => okEverywhere.get(v) === true && vFaces.get(v).size === 2;

  const bodies = comps.map((c) => ({ faces: [], closed: c.closed }));
  let nFaces = 0;
  for (const f of faceLoops) {
    let loops = f.loops.map((l) => { const r = l.filter((v) => !removable(v)); return r.length >= 3 ? r : l; });
    // Contour extérieur = plus grande aire signée (positive selon la normale), les autres = trous
    const area = (l) => { const n = newell(verts, l); return n[0] * f.normal[0] + n[1] * f.normal[1] + n[2] * f.normal[2]; };
    loops.sort((a, b) => area(b) - area(a));
    bodies[f.comp].faces.push({ outer: loops[0], holes: loops.slice(1) });
    nFaces++;
  }
  const out = bodies.filter((b) => b.faces.length);
  return { bodies: out, stats: { triangles: nT, faces: nFaces, bodies: out.length, solids: out.filter((b) => b.closed).length } };
}
