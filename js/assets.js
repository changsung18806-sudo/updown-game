// Model loading + small scene helpers
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';
const MODELS = ['Crew', 'CrewArms', 'Elevator', 'Kit_house', 'Kit_office', 'Kit_pool', 'Kit_space', 'Kit_aero', 'Ext_house', 'Ext_office', 'Ext_pool', 'Ext_space', 'Common',
  'Manager', 'Mob_boss', 'Mob_drone', 'Mob_jelly', 'Mob_hunter', 'Mob_fish', 'Mob_vacuum', 'Roof', 'SlotMachine', 'Vending'];
export const A = { models: {}, tex: {} };

export async function loadAll(onProgress) {
  const loader = new GLTFLoader();
  let done = 0;
  const total = MODELS.length + 5;
  await Promise.all(MODELS.map(n => fetch('models/' + n + '.json').then(r => r.json()).then(j => new Promise((res, rej) => loader.parse(toGLB(j), '', g => {
    const root = g.scene;
    root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) fixMat(m, SMOOTH.has(n));
      }
    });
    A.models[n] = root; onProgress && onProgress(++done / total); res();
  }, rej)))));
  const tl = new THREE.TextureLoader();
  await Promise.all(['idle', 'grin', 'angry', 'wink', 'shock'].map(f => new Promise(res => tl.load('tex/Face_' + f + '.png', t => {
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
    A.tex['Face_' + f] = t; onProgress && onProgress(++done / total); res();
  }, undefined, () => res()))));
}

// models ship as glTF JSON with the buffer inlined as base64; rebuild a GLB in memory so nothing is fetched by URI
function toGLB(j) {
  const uri = j.buffers[0].uri; delete j.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
  let js = new TextEncoder().encode(JSON.stringify(j));
  const jp = (4 - js.length % 4) % 4, bp = (4 - bin.length % 4) % 4;
  const total = 12 + 8 + js.length + jp + 8 + bin.length + bp;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jp, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); for (let i = 0; i < jp; i++) out[20 + js.length + i] = 0x20;
  let o = 20 + js.length + jp; dv.setUint32(o, bin.length + bp, true); dv.setUint32(o + 4, 0x004E4942, true); out.set(bin, o + 8);
  return out.buffer;
}

const SMOOTH = new Set(['Crew', 'CrewArms', 'Manager', 'Mob_boss', 'Mob_drone', 'Mob_jelly', 'Mob_hunter', 'Mob_fish', 'Mob_vacuum']);
function fixMat(m, smooth) {
  for (const k of ['map', 'emissiveMap']) if (m[k]) { m[k].magFilter = THREE.LinearFilter; m[k].minFilter = THREE.LinearMipmapLinearFilter; m[k].generateMipmaps = true; m[k].anisotropy = 4; m[k].needsUpdate = true; }
  m.flatShading = !smooth;
  if (smooth && m.map) m.roughness = Math.max(0.55, m.roughness);
  if (m.transparent || m.opacity < 1) { m.transparent = true; m.depthWrite = false; }
  // keep emissive punchy for the bloom-less look but not blown out
  if (m.emissiveIntensity > 1) m.emissiveIntensity = Math.min(m.emissiveIntensity, 6);
  m.needsUpdate = true;
}

/** Deep clone of a loaded model. Materials are shared unless instanced later. */
export function spawn(name, parent) {
  const src = A.models[name]; if (!src) { console.warn('no model', name); return new THREE.Group(); }
  const o = src.clone(true);
  if (parent) parent.add(o);
  return o;
}
/** Clone one top-level module (e.g. Kit_house > Wall) */
export function spawnPart(kit, part, parent) {
  const src = A.models[kit]; if (!src) return null;
  const root = src.children.length === 1 && src.children[0].children.length > 1 ? src.children[0] : src;
  const p = root.getObjectByName(part);
  if (!p) return null;
  const o = p.clone(true);
  o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
  if (parent) parent.add(o);
  return o;
}
export function partNames(kit, prefix) {
  const src = A.models[kit]; if (!src) return [];
  const root = src.children.length === 1 && src.children[0].children.length > 1 ? src.children[0] : src;
  return root.children.map(c => c.name).filter(n => n.startsWith(prefix));
}
export const find = (o, name) => o.getObjectByName(name);
/** give every mesh using material `name` its own copy; returns the copies */
export function instanced(o, name) {
  const out = []; const cache = new Map();
  o.traverse(m => {
    if (!m.isMesh) return;
    const arr = Array.isArray(m.material);
    const ms = arr ? m.material : [m.material];
    const nm = ms.map(x => {
      if (!x || !x.name.startsWith(name)) return x;
      if (!cache.has(x)) { const c = x.clone(); cache.set(x, c); out.push(c); }
      return cache.get(x);
    });
    m.material = arr ? nm : nm[0];
  });
  return out;
}
export function setEmission(m, r, g, b, k = 1) { m.emissive.setRGB(r, g, b); m.emissiveIntensity = k; }

/** world-space AABBs for every mesh under o (collision). skip(name) excludes meshes. */
export function boxesOf(o, skip, out = []) {
  o.updateMatrixWorld(true);
  o.traverse(m => {
    if (!m.isMesh) return;
    if (skip && skip(m)) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
    b.src = m;
    out.push(b);
  });
  return out;
}

/** canvas text texture for in-world screens */
export function textScreen(w, h, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  let last = null;
  const api = { cv, ctx, tex,
    set(text) {
      if (text === last) return; last = text;
      ctx.fillStyle = opts.bg || '#050a06'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = opts.fg || '#6cff8a'; ctx.font = (opts.size || 11) + 'px Galmuri'; ctx.textBaseline = 'top';
      ctx.textAlign = opts.align || 'left';
      const lines = String(text).split('\n'); const lh = (opts.size || 11) + 2;
      const x = opts.align === 'center' ? w / 2 : 3;
      const y0 = opts.vcenter ? (h - lines.length * lh) / 2 : 2;
      lines.forEach((l, i) => ctx.fillText(l, x, y0 + i * lh));
      if (opts.scan) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1); }
      tex.needsUpdate = true;
    } };
  return api;
}
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const moveTo = (a, b, d) => Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d;
export const lerpAngle = (a, b, t) => { let d = ((b - a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI; return a + d * t; };
export const DEG = Math.PI / 180;
