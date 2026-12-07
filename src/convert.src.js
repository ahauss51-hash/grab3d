// Grab3D — page de conversion : charge le glTF/GLB, affiche l'aperçu et les cotes, exporte en STEP.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { simplify, cleanTris, bbox, boxMesh, writeStep, buildBrep, weld } from './step.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SRC = params.get('src');
const TITLE = (params.get('title') || '').split(/[|–—]/)[0].trim();

// ---------- Décodeur Draco sur le fil principal ----------
// (Le DRACOLoader de three.js passe par un worker « blob: », interdit dans les pages d'extension MV3.)
let dracoModule = null;
async function getDraco() {
  if (!dracoModule) {
    const wasmBinary = await (await fetch('lib/draco/draco_decoder.wasm')).arrayBuffer();
    dracoModule = await new Promise((resolve) => {
      // eslint-disable-next-line no-undef
      DracoDecoderModule({ wasmBinary, onModuleLoaded: (m) => resolve(m) });
    });
  }
  return dracoModule;
}

const TYPES = { Float32Array, Int8Array, Int16Array, Int32Array, Uint8Array, Uint16Array, Uint32Array };
function dracoType(draco, T) {
  switch (T) {
    case Float32Array: return draco.DT_FLOAT32;
    case Int8Array: return draco.DT_INT8;
    case Int16Array: return draco.DT_INT16;
    case Int32Array: return draco.DT_INT32;
    case Uint8Array: return draco.DT_UINT8;
    case Uint16Array: return draco.DT_UINT16;
    case Uint32Array: return draco.DT_UINT32;
  }
}

const mainThreadDraco = {
  preload() { getDraco(); return this; },
  decodeDracoFile(buffer, callback, attributeIDs, attributeTypes, _colorSpace, onError) {
    getDraco().then((draco) => {
      const decoder = new draco.Decoder();
      const array = new Int8Array(buffer);
      const mesh = new draco.Mesh();
      try {
        if (decoder.GetEncodedGeometryType(array) !== draco.TRIANGULAR_MESH) throw new Error('Draco : géométrie non triangulaire');
        const st = decoder.DecodeArrayToMesh(array, array.byteLength, mesh);
        if (!st.ok() || mesh.ptr === 0) throw new Error('Draco : ' + st.error_msg());
        const geometry = new THREE.BufferGeometry();
        // Position (cotes) + normales (aperçu) ; le reste est ignoré.
        for (const name of ['position', 'normal']) {
          if (attributeIDs[name] === undefined) continue;
          const T = TYPES[attributeTypes[name]] || Float32Array;
          const att = decoder.GetAttributeByUniqueId(mesh, attributeIDs[name]);
          const count = mesh.num_points(), size = att.num_components();
          const bytes = count * size * T.BYTES_PER_ELEMENT;
          const ptr = draco._malloc(bytes);
          decoder.GetAttributeDataArrayForAllPoints(mesh, att, dracoType(draco, T), bytes, ptr);
          const data = new T(draco.HEAPF32.buffer, ptr, count * size).slice();
          draco._free(ptr);
          geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
        }
        const n = mesh.num_faces() * 3;
        const ptr = draco._malloc(n * 4);
        decoder.GetTrianglesUInt32Array(mesh, n * 4, ptr);
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(draco.HEAPF32.buffer, ptr, n).slice(), 1));
        draco._free(ptr);
        callback(geometry);
      } catch (e) { (onError || console.error)(e); }
      finally { draco.destroy(mesh); draco.destroy(decoder); }
    }, onError);
  },
};

// ---------- Nettoyage des textures (inutiles ici, et parfois non décodables) ----------
const TEX_EXT = /^(KHR_texture_basisu|EXT_texture_webp|EXT_texture_avif|KHR_texture_transform|KHR_materials_.*)$/;
function stripJson(json) {
  delete json.textures; delete json.images; delete json.samplers;
  json.materials = (json.materials || []).map((m) => ({ name: m.name }));
  for (const k of ['extensionsRequired', 'extensionsUsed']) if (json[k]) json[k] = json[k].filter((e) => !TEX_EXT.test(e));
  return json;
}
function stripGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) return null; // pas un GLB
  const jsonLen = dv.getUint32(12, true);
  const json = stripJson(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen))));
  let js = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (js.length % 4)) % 4;
  const jsPadded = new Uint8Array(js.length + pad).fill(0x20); jsPadded.set(js);
  const rest = new Uint8Array(buf, 20 + jsonLen); // chunk BIN éventuel, inchangé
  const out = new Uint8Array(12 + 8 + jsPadded.length + rest.length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true); o.setUint32(4, 2, true); o.setUint32(8, out.length, true);
  o.setUint32(12, jsPadded.length, true); o.setUint32(16, 0x4e4f534a, true);
  out.set(jsPadded, 20); out.set(rest, 20 + jsPadded.length);
  return out.buffer;
}

// ---------- Aperçu ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(devicePixelRatio);
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.001, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x94a3b8, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 5, 4); scene.add(sun);
let boxHelper = null;
function resize() {
  const r = view.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

// ---------- Extraction du maillage (coordonnées monde, sommets fusionnés) ----------
function extract(root) {
  root.updateMatrixWorld(true);
  const keyMap = new Map(), verts = [], tris = [];
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  const addMesh = (geo, matrix) => {
    const pos = geo.attributes.position; if (!pos) return;
    const local = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      const k = Math.round(v.x * 1e6) + ',' + Math.round(v.y * 1e6) + ',' + Math.round(v.z * 1e6);
      let id = keyMap.get(k);
      if (id === undefined) { id = verts.length / 3; keyMap.set(k, id); verts.push(v.x, v.y, v.z); }
      local[i] = id;
    }
    const idx = geo.index ? geo.index.array : null;
    const n = idx ? idx.length : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      tris.push(local[idx ? idx[i] : i], local[idx ? idx[i + 1] : i + 1], local[idx ? idx[i + 2] : i + 2]);
    }
  };
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.geometry.index === null && o.geometry.drawRange?.count === 0) return;
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); addMesh(o.geometry, m.premultiply(o.matrixWorld)); }
    } else addMesh(o.geometry, o.matrixWorld);
  });
  return { verts: Float64Array.from(verts), tris: Uint32Array.from(tris) };
}

// ---------- Logique principale ----------
let base = null; // maillage en mètres (unités glTF)
let originalBuf = null;
let scaled = null;

function scaledMesh() {
  const s = parseFloat($('scale').value) || 1000;
  const verts = base.verts.map((x) => x * s);
  return { verts, tris: base.tris };
}
const fmt = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: x < 100 ? 1 : 0 });
const fileBase = () => (TITLE || 'modele').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'modele';

function refresh() {
  welded = null;
  scaled = scaledMesh();
  const bb = bbox(scaled.verts);
  scaled.bb = bb;
  $('dx').textContent = fmt(bb.size[0]); $('dy').textContent = fmt(bb.size[1]); $('dz').textContent = fmt(bb.size[2]);
  refreshMesh();
}
let brep = null, brepVerts = null, timer = null, welded = null, edgeLines = null;

// Calcule le B-rep pour une tolérance donnée (soudure mise en cache)
function computeBrep(tol) {
  if (!welded) welded = weld(scaled.verts, scaled.tris, 0.01); // sommets quasi confondus (modèles compressés)
  let { verts: v, tris: t } = welded;
  let distTol = tol;
  if ($('simpl').checked) {
    const cell = Math.max(...scaled.bb.size) / +$('res').value;
    ({ verts: v, tris: t } = simplify(v, t, cell));
    distTol = Math.max(tol, cell * 0.05);
  }
  return buildBrep(v, t, { merge: $('merge').checked, distTol, angleDeg: Math.min(8, 3 + 1.5 * tol) });
}

// Aperçu : arêtes des faces STEP dessinées sur le modèle
function showEdges() {
  if (edgeLines) { scene.remove(edgeLines); edgeLines.geometry.dispose(); edgeLines = null; }
  if (!brep || !$('showEdges').checked) return;
  const s = parseFloat($('scale').value) || 1000, V = brep.verts, pts = [], seen = new Set();
  for (const b of brep.bodies) for (const f of b.faces) for (const l of [f.outer, ...f.holes]) l.forEach((a, i) => {
    const c = l[(i + 1) % l.length], k = a < c ? a + ',' + c : c + ',' + a;
    if (seen.has(k)) return; seen.add(k);
    pts.push(V[3 * a] / s, V[3 * a + 1] / s, V[3 * a + 2] / s, V[3 * c] / s, V[3 * c + 1] / s, V[3 * c + 2] / s);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  edgeLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.75 }));
  scene.add(edgeLines);
}

function refreshMesh() {
  clearTimeout(timer);
  $('res').disabled = !$('simpl').checked;
  $('tol').disabled = $('btnAuto').disabled = !$('merge').checked;
  $('tolVal').textContent = (+$('tol').value).toLocaleString('fr-FR') + ' mm' + (+$('tol').value > 2 ? ' ⚠' : '');
  $('resVal').textContent = $('simpl').checked ? $('res').value : '';
  $('meshInfo').textContent = 'Calcul…';
  $('btnMesh').disabled = true;
  timer = setTimeout(() => {
    brep = computeBrep(+$('tol').value);
    brepVerts = brep.verts;
    showEdges();
    const st = brep.stats;
    const edges = brep.bodies.reduce((n, b) => n + b.faces.reduce((m, f) => m + f.outer.length + f.holes.reduce((k, h) => k + h.length, 0), 0), 0);
    const mo = ((edges * 330 + st.faces * 260) / 1048576).toFixed(1);
    const kind = st.solids === st.bodies ? `${st.bodies} solide${st.bodies > 1 ? 's' : ''}`
      : `${st.bodies} corps surfacique${st.bodies > 1 ? 's' : ''} (dont ${st.solids} fermé${st.solids > 1 ? 's' : ''})`;
    $('meshInfo').textContent = `${st.faces.toLocaleString('fr-FR')} faces (au lieu de ${st.triangles.toLocaleString('fr-FR')} triangles) – ${kind} – environ ${mo} Mo` +
      (st.faces > 15000 ? ' – lourd pour SolidWorks : coche « Simplifier »' : '');
    $('btnMesh').disabled = false;
  }, 120);
}

// Réglage auto : plus petite tolérance qui atteint presque le gain obtenu à 2 mm (limite sûre)
const AUTO_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
async function autoTune() {
  const btn = $('btnAuto'); btn.disabled = true;
  const res = [];
  for (const t of AUTO_STEPS) {
    btn.textContent = `Test ${t.toLocaleString('fr-FR')} mm…`;
    await new Promise((r) => setTimeout(r, 10));
    res.push({ t, faces: computeBrep(t).stats.faces });
  }
  const first = res[0].faces, best = res[res.length - 1].faces;
  const target = best + (first - best) * 0.05; // 95 % du gain maximal
  const pick = res.find((r) => r.faces <= target) || res[res.length - 1];
  const max = Math.max(...res.map((r) => r.faces));
  $('autoRes').innerHTML = res.map((r) => `<div class="bar${r === pick ? ' pick' : ''}"><span>${r.t.toLocaleString('fr-FR')} mm</span><i style="width:${(100 * r.faces / max).toFixed(0)}%"></i><b>${r.faces.toLocaleString('fr-FR')}</b></div>`).join('')
    + `<p>Réglage retenu : <b>${pick.t.toLocaleString('fr-FR')} mm</b>. Au-delà, le gain est faible et la forme s'éloigne du modèle.</p>`;
  $('tol').value = pick.t;
  btn.textContent = 'Réglage auto'; btn.disabled = false;
  refreshMesh();
}

function download(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/step' }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function load() {
  $('src').textContent = SRC;
  $('title').textContent = TITLE || 'Modèle 3D';
  document.title = 'Grab3D – ' + (TITLE || 'conversion');
  if (!SRC) throw new Error('Aucune URL de modèle.');

  const res = await fetch(SRC);
  if (!res.ok) throw new Error(`Téléchargement impossible (HTTP ${res.status}).`);
  const buf = await res.arrayBuffer();
  originalBuf = buf;
  const loader = new GLTFLoader().setDRACOLoader(mainThreadDraco).setMeshoptDecoder(MeshoptDecoder);
  const resourcePath = SRC.slice(0, SRC.split('?')[0].lastIndexOf('/') + 1);
  const glb = stripGlb(buf);
  const data = glb || JSON.stringify(stripJson(JSON.parse(new TextDecoder().decode(buf))));
  const gltf = await loader.parseAsync(data, resourcePath);

  const root = gltf.scene || gltf.scenes[0];
  const mat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  root.traverse((o) => { if (o.isMesh) { o.material = mat; if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); } });
  scene.add(root);

  base = extract(root);
  base.tris = cleanTris(base.verts, base.tris);
  if (!base.tris.length) throw new Error('Le fichier ne contient aucun maillage.');

  const box = new THREE.Box3().setFromObject(root);
  boxHelper = new THREE.Box3Helper(box, 0x1e40af); scene.add(boxHelper);
  const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length();
  controls.target.copy(c);
  camera.position.copy(c).add(new THREE.Vector3(0.9, 0.6, 1.1).multiplyScalar(r));
  camera.near = r / 1000; camera.far = r * 100; camera.updateProjectionMatrix();

  refresh();
  $('status').remove();
  $('btnBox').disabled = false;
  $('btnGlb').disabled = false;
  window.__grab3d = { ready: true, tris: base.tris.length / 3 };
}

$('scale').oninput = () => base && refresh();
for (const id of ['res', 'merge', 'simpl', 'tol']) $(id).oninput = () => base && refreshMesh();
$('showBox').onchange = (e) => { if (boxHelper) boxHelper.visible = e.target.checked; };
$('showEdges').onchange = showEdges;
$('btnAuto').onclick = autoTune;
$('btnBox').onclick = () => {
  const b = boxMesh(scaled.bb);
  download(writeStep(b.verts, b.faces, { name: fileBase() + ' boite', solid: true }), fileBase() + ' - boite.step');
};
$('btnGlb').onclick = () => {
  const ext = /\.gltf(\?|$)/i.test(SRC) ? 'gltf' : 'glb';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([originalBuf]));
  a.download = fileBase() + '.' + ext;
  document.body.append(a); a.click(); a.remove();
};
$('btnMesh').onclick = () => {
  const btn = $('btnMesh'); btn.disabled = true; btn.textContent = 'Génération…';
  setTimeout(() => {
    try {
      download(writeStep(brepVerts, brep.bodies, { name: fileBase() }), fileBase() + ' - forme.step');
    } finally { btn.disabled = false; btn.textContent = 'Télécharger la forme (STEP)'; }
  }, 30);
};

load().catch((e) => {
  console.error(e);
  $('status').textContent = 'Erreur : ' + (e.message || e);
  window.__grab3d = { error: String(e.message || e) };
});
