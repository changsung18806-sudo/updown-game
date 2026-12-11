// Procedural 64px point-filtered textures + per-theme material sets (mixed with materials pulled from the Blender kits).
import * as THREE from 'three';
import { A, find } from './assets.js';

const cache = new Map();
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hex = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

export function procTex(kind, c1, c2 = null, seed = 1) {
  const key = kind + c1 + ',' + c2 + ',' + seed; if (cache.has(key)) return cache.get(key);
  const n = 64, cv = document.createElement('canvas'); cv.width = cv.height = n; const ctx = cv.getContext('2d');
  const img = ctx.createImageData(n, n), d = img.data, r = rng(seed * 977 + kind.length * 31);
  const a = hex(c1), b = c2 != null ? hex(c2) : a.map(v => v * 0.6);
  // value noise
  const g = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => r()));
  const vn = (x, y, s) => { const fx = x / n * s, fy = y / n * s, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j; const q = (k, l) => g[(j + l) % s][(i + k) % s]; return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let t = 0, lum = 0.92 + 0.12 * vn(x, y, 4) + 0.06 * (r() - 0.5);
    switch (kind) {
      case 'tile': { const m = 16; if (x % m === 0 || y % m === 0) { t = 1; lum *= 0.9; } break; }
      case 'smalltile': { const m = 8; if (x % m === 0 || y % m === 0) { t = 1; lum *= 0.85; } break; }
      case 'checker': { t = ((x >> 4) + (y >> 4)) & 1; break; }
      case 'carpet': { lum *= 0.9 + 0.2 * r(); if (((x + y) & 7) === 0) lum *= 0.85; break; }
      case 'stripes': { t = (x >> 3) & 1 ? 1 : 0; t *= 0.5; break; }
      case 'panel': { if (x % 32 === 0 || y % 32 === 0) lum *= 0.6; if (x % 32 === 1 || y % 32 === 1) lum *= 1.15; if ((x % 32 === 4 || x % 32 === 27) && (y % 32 === 4 || y % 32 === 27)) lum *= 0.55; break; }
      case 'plate': { if (((x + y) % 8 < 2 && ((x >> 3) + (y >> 3)) % 2 === 0) || ((x - y + 64) % 8 < 2 && ((x >> 3) + (y >> 3)) % 2 === 1)) lum *= 1.25; break; }
      case 'concrete': { lum *= 0.9 + 0.2 * vn(x, y, 8); if (r() < 0.02) lum *= 0.7; break; }
      case 'wood': { const k = Math.sin((y + vn(x, y, 4) * 6) * 0.9) * 0.5 + 0.5; t = k * 0.6; if (y % 16 === 0) lum *= 0.7; break; }
      case 'grate': { if (x % 8 < 2 || y % 8 < 2) { lum *= 1.1; } else { lum *= 0.35; } break; }
      case 'wallpaper': { if ((x % 16 === 8 && y % 16 < 8) || (y % 16 === 4 && Math.abs(x % 16 - 8) < 3)) t = 1; lum *= 0.95 + 0.1 * vn(x, y, 2); break; }
      case 'glossy': { lum = 0.97 + 0.05 * vn(x, y, 2); if (x % 32 === 0 || y % 32 === 0) lum *= 0.93; break; }
    }
    // grime toward the bottom of each tile row
    const col = [0, 1, 2].map(k => (a[k] * (1 - t) + b[k] * t) * lum);
    const o = (y * n + x) * 4; d[o] = Math.min(255, col[0]); d[o + 1] = Math.min(255, col[1]); d[o + 2] = Math.min(255, col[2]); d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex); return tex;
}
export function procMat(kind, c1, c2, opts = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ map: procTex(kind, c1, c2, opts.seed || 1), roughness: 0.85, metalness: 0, flatShading: true }, opts.m || {}));
}
/** material used by the first mesh under kit part */
export function kitMat(kit, part, meshName) {
  const src = A.models[kit]; if (!src) return null;
  const p = src.getObjectByName(part); if (!p) return null;
  let m = null; p.traverse(o => { if (!m && o.isMesh && (!meshName || o.name.startsWith(meshName))) m = Array.isArray(o.material) ? o.material[0] : o.material; });
  if (m && m.map) { m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.needsUpdate = true; }
  return m;
}
export function themeMats(theme) {
  const k = 'Kit_' + theme;
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const rail = new THREE.MeshStandardMaterial({ color: 0x5a5e62, roughness: 0.4, metalness: 0.7, flatShading: true });
  const roof = procMat('concrete', 0x4a4844);
  const dark = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 1 });
  const base = { glass, rail, roof, dark };
  switch (theme) {
    case 'house': return Object.assign(base, {
      walls: [kitMat(k, 'Wall', 'W') || procMat('wallpaper', 0x7a8a5a, 0xa0a070), procMat('wallpaper', 0x8a5a5a, 0xb08a70, { seed: 2 }), procMat('smalltile', 0xc8c8b8, 0x8a8a80), procMat('concrete', 0x6a6458), procMat('stripes', 0x6a6a7a, 0x8a8aa0, { seed: 3 })],
      floors: [kitMat(k, 'Floor') || procMat('wood', 0x6a4a30, 0x4a3020), procMat('carpet', 0x6a2a2a, 0x4a1a1a), procMat('checker', 0xc8c0a8, 0x2a2a2a), procMat('concrete', 0x55524a)],
      ceil: kitMat(k, 'Ceil') || procMat('concrete', 0xb0a890), trim: kitMat(k, 'Wall', 'Trim') || procMat('wood', 0x4a3020), stair: procMat('wood', 0x5a3a22), corridorWall: 3, corridorFloor: 3 });
    case 'office': return Object.assign(base, {
      walls: [kitMat(k, 'Wall', 'W') || procMat('concrete', 0xb8bcc0), procMat('panel', 0x8a9098), procMat('stripes', 0x7a8a9a, 0x6a7a8a), procMat('concrete', 0xa8a49a)],
      floors: [kitMat(k, 'Floor') || procMat('carpet', 0x4a5260), procMat('tile', 0xb0b4b8, 0x8a8e92), procMat('carpet', 0x2a3a5a), procMat('concrete', 0x6a6a68)],
      ceil: kitMat(k, 'Ceil') || procMat('tile', 0xd8d8d0), trim: procMat('panel', 0x3a3e44), stair: procMat('plate', 0x6a6e74), corridorWall: 1, corridorFloor: 1 });
    case 'pool': return Object.assign(base, {
      walls: [procMat('smalltile', 0xd0dce0, 0x8aa0a8), procMat('smalltile', 0x5ab0c8, 0x3a8098, { seed: 4 }), kitMat(k, 'Wall', 'W') || procMat('tile', 0xc0c8c8), procMat('concrete', 0x6a7470)],
      floors: [kitMat(k, 'Floor') || procMat('smalltile', 0xb8c8c8), procMat('tile', 0x4aa0b8, 0x2a7088), procMat('concrete', 0x5a6460), procMat('smalltile', 0xe0e0d8, 0xa0a098, { seed: 5 })],
      ceil: kitMat(k, 'Ceil') || procMat('tile', 0xc8d0d0), trim: procMat('smalltile', 0x2a6a88), stair: procMat('smalltile', 0xc8d0d0), basin: procMat('smalltile', 0x2a8ab0, 0x1a5a78, { seed: 6 }), corridorWall: 3, corridorFloor: 2 });
    case 'space': default: return Object.assign(base, {
      walls: [kitMat('Kit_space', 'Wall', 'W') || procMat('panel', 0x5a6068), procMat('panel', 0x3a4048, 0x2a3038, { seed: 7 }), procMat('grate', 0x4a5058), procMat('panel', 0x7a7468, null, { seed: 8 })],
      floors: [kitMat('Kit_space', 'Floor') || procMat('plate', 0x5a6068), procMat('grate', 0x3a4048), procMat('plate', 0x6a5a48, null, { seed: 9 }), procMat('panel', 0x2a2e34)],
      ceil: kitMat('Kit_space', 'Ceil') || procMat('panel', 0x3a3e44), trim: procMat('stripes', 0xe0b020, 0x202020), stair: procMat('grate', 0x5a6068), corridorWall: 1, corridorFloor: 1 });
  }
}
