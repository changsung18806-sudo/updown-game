// Indoor floor layout generator (pure data). 2 m cells, 2 storeys, BSP rooms + corridors, stamped lobby / atriums /
// stairwells, merged L-rooms, octagonal rooms, sunken rooms, collapsed holes. Output is consumed by build.js.
export const C = 2, LH = 4.5, CEIL = 4.3;
export const E = { NONE: 0, WALL: 1, DOOR: 2, WINDOW: 3, RAIL: 4, ARCH: 5 };
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export const PRESET = {
  house: { W: 24, D: 26, corrP: 0.5, leafMin: 2, leafMax: 5, atriums: 1, atriumSize: [4, 5], stairs: 2, holes: 0.16, oct: 0.15, sunk: 0.12, merge: 0.2, windowP: 0.05, remove: [0.08, 0.22] },
  office: { W: 28, D: 24, corrP: 0.25, leafMin: 3, leafMax: 8, atriums: 1, atriumSize: [6, 7], stairs: 1, holes: 0.05, oct: 0.25, sunk: 0.1, merge: 0.25, windowP: 0.45, remove: [0.05, 0.18] },
  pool: { W: 26, D: 26, corrP: 0.35, leafMin: 2, leafMax: 5, atriums: 1, atriumSize: [8, 10], stairs: 2, holes: 0.08, oct: 0.15, sunk: 0.0, merge: 0.2, windowP: 0.15, remove: [0.06, 0.2], basin: true },
  space: { W: 26, D: 26, corrP: 0.6, leafMin: 2, leafMax: 5, atriums: 1, atriumSize: [5, 6], stairs: 2, holes: 0.06, oct: 0.7, sunk: 0.15, merge: 0.1, windowP: 0.2, remove: [0.1, 0.25] },
};

export function generate(theme, rnd) {
  const P = PRESET[theme];
  const W = P.W, D = P.D, NL = 2;
  const mid = W >> 1;
  const L = Array.from({ length: NL }, () => ({
    room: Array.from({ length: W }, () => new Int32Array(D).fill(-1)),
    hole: Array.from({ length: W }, () => new Uint8Array(D)),
    block: Array.from({ length: W }, () => new Uint8Array(D)),   // nav-blocked (octagon corners, big props)
    ex: Array.from({ length: W + 1 }, () => new Uint8Array(D)),   // edge between (i-1,j)|(i,j)  (index i = x of edge line)
    ez: Array.from({ length: W }, () => new Uint8Array(D + 1)),   // edge between (i,j-1)|(i,j)
  }));
  const rooms = [];
  const newRoom = (l, kind, extra = {}) => { const r = Object.assign({ id: rooms.length, l, kind, cells: [], floorY: l * LH, ceil: l * LH + CEIL, special: false }, extra); rooms.push(r); return r; };
  const inb = (i, j) => i >= 0 && j >= 0 && i < W && j < D;

  // ---------------- stamps: lobby, atriums, stairwells
  const stamps = [];
  const overlaps = (x0, z0, w, d, pad = 1) => stamps.some(s => x0 < s.x0 + s.w + pad && x0 + w + pad > s.x0 && z0 < s.z0 + s.d + pad && z0 + d + pad > s.z0);
  stamps.push({ kind: 'lobby', x0: mid - 3, z0: 0, w: 6, d: 4 });
  for (let a = 0; a < P.atriums; a++) {
    for (let t = 0; t < 60; t++) {
      const w = P.atriumSize[0] + rnd.int(2), d = P.atriumSize[1] + rnd.int(2);
      const x0 = 1 + rnd.int(W - w - 2), z0 = (theme === 'pool' ? 5 : 4) + rnd.int(Math.max(1, D - d - 5));
      if (overlaps(x0, z0, w, d)) continue;
      stamps.push({ kind: 'atrium', x0, z0, w, d }); break;
    }
  }
  for (let s = 0; s < P.stairs; s++) {
    for (let t = 0; t < 80; t++) {
      const horiz = rnd() < 0.5; const w = horiz ? 5 : 2, d = horiz ? 2 : 5;
      const x0 = rnd.int(W - w), z0 = 2 + rnd.int(D - d - 2);
      if (overlaps(x0, z0, w, d, 1)) continue;
      stamps.push({ kind: 'stair', x0, z0, w, d, horiz }); break;
    }
  }

  // ---------------- BSP per level
  for (let l = 0; l < NL; l++) {
    const LV = L[l];
    const leaves = [];
    const split = (x0, z0, w, d, depth) => {
      const big = Math.max(w, d);
      if ((big <= P.leafMax && rnd() < 0.7) || big < P.leafMin * 2 + 1 || depth > 9) { leaves.push({ x0, z0, w, d, corr: false }); return; }
      const alongX = w > d ? true : w < d ? false : rnd() < 0.5;
      const len = alongX ? w : d;
      const corr = rnd() < P.corrP && len >= P.leafMin * 2 + 1;
      const cw = corr ? 1 : 0;
      const at = P.leafMin + rnd.int(Math.max(1, len - P.leafMin * 2 - cw + 1));
      if (alongX) {
        split(x0, z0, at, d, depth + 1);
        if (corr) leaves.push({ x0: x0 + at, z0, w: 1, d, corr: true });
        split(x0 + at + cw, z0, w - at - cw, d, depth + 1);
      } else {
        split(x0, z0, w, at, depth + 1);
        if (corr) leaves.push({ x0, z0: z0 + at, w, d: 1, corr: true });
        split(x0, z0 + at + cw, w, d - at - cw, depth + 1);
      }
    };
    split(0, 0, W, D, 0);
    for (const lf of leaves) {
      if (lf.w <= 0 || lf.d <= 0) continue;
      const r = newRoom(l, lf.corr ? 'corridor' : 'room');
      for (let i = lf.x0; i < lf.x0 + lf.w; i++) for (let j = lf.z0; j < lf.z0 + lf.d; j++) LV.room[i][j] = r.id;
    }
  }
  // apply stamps (override)
  for (const s of stamps) {
    if (s.kind === 'lobby') { const r = newRoom(0, 'lobby', { special: true }); fill(0, s, r); }
    else if (s.kind === 'atrium') {
      const r0 = newRoom(0, 'atrium', { special: true, ceil: 2 * LH + CEIL, stamp: s }); fill(0, s, r0);
      const r1 = newRoom(1, 'balcony', { special: true, stamp: s }); fill(1, s, r1);
      // interior of the atrium is open on L1 (ring of balcony 1 cell wide)
      for (let i = s.x0 + 1; i < s.x0 + s.w - 1; i++) for (let j = s.z0 + 1; j < s.z0 + s.d - 1; j++) L[1].hole[i][j] = 1;
      s.r0 = r0; s.r1 = r1;
    } else if (s.kind === 'stair') {
      const r0 = newRoom(0, 'stair', { special: true, stamp: s }); fill(0, s, r0);
      const r1 = newRoom(1, 'stair', { special: true, stamp: s }); fill(1, s, r1);
      s.r0 = r0; s.r1 = r1;
    }
  }
  function fill(l, s, r) { for (let i = s.x0; i < s.x0 + s.w; i++) for (let j = s.z0; j < s.z0 + s.d; j++) L[l].room[i][j] = r.id; }

  // ---------------- fragments, removal, merging
  const collect = () => { for (const r of rooms) r.cells = []; for (let l = 0; l < NL; l++) for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) { const id = L[l].room[i][j]; if (id >= 0) rooms[id].cells.push([i, j]); } };
  collect();
  for (const r of rooms) {   // keep the largest 4-connected component of each room
    if (!r.cells.length || r.special) continue;
    const set = new Set(r.cells.map(([i, j]) => i + ',' + j)); const comps = [];
    while (set.size) {
      const s0 = set.values().next().value; set.delete(s0); const comp = [s0]; const q = [s0];
      while (q.length) { const [i, j] = q.pop().split(',').map(Number); for (const [dx, dz] of DIRS) { const k = (i + dx) + ',' + (j + dz); if (set.has(k)) { set.delete(k); comp.push(k); q.push(k); } } }
      comps.push(comp);
    }
    comps.sort((a, b) => b.length - a.length);
    for (let c = 1; c < comps.length; c++) for (const k of comps[c]) { const [i, j] = k.split(',').map(Number); L[r.l].room[i][j] = -1; }
    if (comps[0].length < 2) for (const k of comps[0]) { const [i, j] = k.split(',').map(Number); L[r.l].room[i][j] = -1; }
  }
  collect();
  for (const r of rooms) {
    if (r.special || !r.cells.length) continue;
    if (rnd() < P.remove[r.l]) { for (const [i, j] of r.cells) L[r.l].room[i][j] = -1; r.cells = []; }
  }
  // merge some neighbour rooms into L / T shapes
  for (const r of rooms) {
    if (r.special || !r.cells.length || r.kind !== 'room' || rnd() > P.merge) continue;
    const nb = neighbours(r).filter(o => !o.special && o.kind === 'room' && o.cells.length);
    if (!nb.length) continue;
    const o = nb[rnd.int(nb.length)];
    for (const [i, j] of o.cells) L[o.l].room[i][j] = r.id;
    r.merged = true; o.cells = [];
    collect();
  }
  collect();
  function neighbours(r) {
    const s = new Set();
    for (const [i, j] of r.cells) for (const [dx, dz] of DIRS) { const ni = i + dx, nj = j + dz; if (!inb(ni, nj)) continue; const id = L[r.l].room[ni][nj]; if (id >= 0 && id !== r.id) s.add(id); }
    return [...s].map(id => rooms[id]);
  }
  for (const r of rooms) if (r.cells.length) {
    let x0 = 1e9, z0 = 1e9, x1 = -1, z1 = -1; for (const [i, j] of r.cells) { x0 = Math.min(x0, i); z0 = Math.min(z0, j); x1 = Math.max(x1, i); z1 = Math.max(z1, j); }
    Object.assign(r, { x0, z0, x1: x1 + 1, z1: z1 + 1, rect: r.cells.length === (x1 - x0 + 1) * (z1 - z0 + 1) });
    if (r.kind === 'room') {
      const n = r.cells.length; r.size = n < 7 ? 's' : n < 20 ? 'm' : 'l';
      if (r.size === 'l') r.kind = 'hall';
      if (Math.min(x1 - x0 + 1, z1 - z0 + 1) === 1 && n >= 3) r.kind = 'corridor';
    }
  }
  // ceilings: small rooms / corridors get dropped ceilings
  for (const r of rooms) if (r.cells.length && !r.special) {
    if (r.kind === 'corridor') r.ceil = r.l * LH + (rnd() < 0.5 ? 2.8 : 3.2);
    else if (r.size === 's') r.ceil = r.l * LH + 3.2;
    else if (r.size === 'm' && rnd() < 0.4) r.ceil = r.l * LH + 3.4;
  }

  // ---------------- stairs (runs of 3 cells on L0, landing on L1)
  const stairs = [];
  for (const s of stamps) {
    if (s.kind === 'stair') {
      // run along the long axis on one side; landing cell is the 4th
      const side = rnd.int(2);
      let run;
      if (s.horiz) { const j = s.z0 + side; run = { i: s.x0 + 1, j, dir: 0, n: 3 }; }
      else { const i = s.x0 + side; run = { i, j: s.z0 + 1, dir: 1, n: 3 }; }
      addStair(run, s.r0, s.r1);
    } else if (s.kind === 'atrium') {
      // run along the inner side of the ring (cells just inside the wall), rising toward a balcony cell
      const opts = [];
      for (let j = s.z0 + 1; j + 3 < s.z0 + s.d - 1; j++) opts.push({ i: s.x0 + 1, j, dir: 1, n: 3, landOnRing: true }, { i: s.x0 + s.w - 2, j, dir: 1, n: 3, landOnRing: true });
      const run = opts[rnd.int(opts.length)];
      if (run) { run.j = s.z0 + s.d - 2 - 3; addStair(run, s.r0, s.r1); }
    }
  }
  function addStair(run, r0, r1) {
    const [dx, dz] = DIRS[run.dir];
    run.cells = []; for (let k = 0; k < run.n; k++) run.cells.push([run.i + dx * k, run.j + dz * k]);
    run.entry = [run.i - dx, run.j - dz]; run.land = [run.i + dx * run.n, run.j + dz * run.n];
    for (const [i, j] of run.cells) L[1].hole[i][j] = 1;
    // L1 landing must be walkable: if inside atrium hole, fill it as a balcony cell
    const [li, lj] = run.land; if (inb(li, lj)) { L[1].hole[li][lj] = 0; if (L[1].room[li][lj] < 0) L[1].room[li][lj] = r1.id; }
    run.r0 = r0; run.r1 = r1; stairs.push(run);
  }
  collect();

  // ---------------- edges
  const roomAt = (l, i, j) => inb(i, j) ? L[l].room[i][j] : -1;
  const walk = (l, i, j) => roomAt(l, i, j) >= 0 && !L[l].hole[i][j];
  // initial: boundaries between different rooms / void are walls; same room open
  for (let l = 0; l < NL; l++) {
    const LV = L[l];
    for (let i = 0; i <= W; i++) for (let j = 0; j < D; j++) { const a = roomAt(l, i - 1, j), b = roomAt(l, i, j); LV.ex[i][j] = (a === b) ? 0 : E.WALL; if (a < 0 && b < 0) LV.ex[i][j] = 0; }
    for (let i = 0; i < W; i++) for (let j = 0; j <= D; j++) { const a = roomAt(l, i, j - 1), b = roomAt(l, i, j); LV.ez[i][j] = (a === b) ? 0 : E.WALL; if (a < 0 && b < 0) LV.ez[i][j] = 0; }
    // holes inside a room: railing between floor cells and hole cells (atrium ring, stair voids)
    for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
      if (!LV.hole[i][j] || LV.room[i][j] < 0) continue;
      for (const [dx, dz] of DIRS) {
        const ni = i + dx, nj = j + dz; if (!inb(ni, nj) || LV.hole[ni][nj] || LV.room[ni][nj] !== LV.room[i][j]) continue;
        setEdge(l, i, j, ni, nj, E.RAIL);
      }
    }
  }
  // stair runs: rails along the open sides on L0, entry/landing open
  for (const s of stairs) {
    const [dx, dz] = DIRS[s.dir]; const px = -dz, pz = dx;
    for (const [i, j] of s.cells) for (const sgn of [1, -1]) {
      const ni = i + px * sgn, nj = j + pz * sgn;
      if (roomAt(0, ni, nj) === roomAt(0, i, j)) setEdge(0, i, j, ni, nj, E.RAIL);
    }
    // L1: landing <-> hole edge must be open (no rail)
    const [li, lj] = s.land, [ti, tj] = s.cells[s.cells.length - 1];
    setEdge(1, ti, tj, li, lj, E.NONE);
  }
  function setEdge(l, i, j, ni, nj, v) {
    if (ni === i + 1) L[l].ex[i + 1][j] = v; else if (ni === i - 1) L[l].ex[i][j] = v;
    else if (nj === j + 1) L[l].ez[i][j + 1] = v; else if (nj === j - 1) L[l].ez[i][j] = v;
  }
  function getEdge(l, i, j, ni, nj) {
    if (ni === i + 1) return L[l].ex[i + 1][j]; if (ni === i - 1) return L[l].ex[i][j];
    if (nj === j + 1) return L[l].ez[i][j + 1]; return L[l].ez[i][j];
  }

  // ---------------- octagon corners (before doors so doors avoid them)
  const diags = [];
  for (const r of rooms) {
    if (!r.cells.length || !r.rect || r.special || r.kind === 'corridor') continue;
    const w = r.x1 - r.x0, d = r.z1 - r.z0; if (w < 4 || d < 4 || rnd() > P.oct) continue;
    r.oct = true;
    const corners = [[r.x0, r.z0, 0], [r.x1 - 1, r.z0, 1], [r.x1 - 1, r.z1 - 1, 2], [r.x0, r.z1 - 1, 3]];
    for (const [i, j, k] of corners) { L[r.l].block[i][j] = 1; diags.push({ l: r.l, i, j, k, room: r.id }); }
  }

  // ---------------- doors: spanning tree + loops over the room graph, per level
  const conn = new Map();
  const pairs = [];
  for (let l = 0; l < NL; l++) {
    const map = new Map();
    const add = (a, b, i, j, ni, nj) => { const key = Math.min(a, b) + '_' + Math.max(a, b); if (!map.has(key)) map.set(key, { a: Math.min(a, b), b: Math.max(a, b), l, edges: [] }); map.get(key).edges.push([i, j, ni, nj]); };
    for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
      const a = roomAt(l, i, j); if (a < 0 || L[l].hole[i][j]) continue;
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const ni = i + dx, nj = j + dz; const b = roomAt(l, ni, nj);
        if (b < 0 || b === a || L[l].hole[ni][nj]) continue;
        if (L[l].block[i][j] || L[l].block[ni][nj]) continue;
        if (isStairCell(l, i, j) || isStairCell(l, ni, nj)) continue;
        add(a, b, i, j, ni, nj);
      }
    }
    for (const v of map.values()) pairs.push(v);
  }
  function isStairCell(l, i, j) { return l === 0 && stairs.some(s => s.cells.some(c => c[0] === i && c[1] === j)); }
  // union-find spanning tree with random order
  const parent = rooms.map((_, i) => i); const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
  pairs.sort(() => rnd() - 0.5);
  for (const p of pairs) {
    const ra = rooms[p.a], rb = rooms[p.b];
    const both = (k) => ra.kind === k && rb.kind === k;
    const fa = find(p.a), fb = find(p.b);
    const tree = fa !== fb;
    if (!tree && rnd() > 0.32 && !both('corridor')) {
      // not connected: maybe a window between office-like rooms
      if (rnd() < P.windowP) { const e = p.edges[rnd.int(p.edges.length)]; setEdge(p.l, e[0], e[1], e[2], e[3], E.WINDOW); }
      continue;
    }
    parent[fa] = fb;
    if (both('corridor') || (ra.kind === 'corridor' && rb.kind === 'hall') || (rb.kind === 'corridor' && ra.kind === 'hall')) {
      if (both('corridor')) { for (const e of p.edges) setEdge(p.l, e[0], e[1], e[2], e[3], E.NONE); }
      else { const e = p.edges[rnd.int(p.edges.length)]; setEdge(p.l, e[0], e[1], e[2], e[3], E.ARCH); }
    } else {
      const e = p.edges[Math.floor(p.edges.length / 2 + (rnd() - 0.5) * p.edges.length * 0.6)] || p.edges[0];
      setEdge(p.l, e[0], e[1], e[2], e[3], (ra.kind === 'hall' || rb.kind === 'hall' || ra.kind === 'atrium' || rb.kind === 'atrium') && rnd() < 0.4 ? E.ARCH : E.DOOR);
    }
  }

  // elevator opening (south edge of the two middle lobby cells)
  L[0].ez[mid - 1][0] = E.NONE; L[0].ez[mid][0] = E.NONE;

  // ---------------- connectivity from the lobby (both levels via stairs); prune unreachable
  const reach = () => {
    const seen = Array.from({ length: NL }, () => Array.from({ length: W }, () => new Uint8Array(D)));
    const q = [[0, mid, 0]]; seen[0][mid][0] = 1;
    while (q.length) {
      const [l, i, j] = q.pop();
      for (const [dx, dz] of DIRS) {
        const ni = i + dx, nj = j + dz; if (!walk(l, ni, nj) || seen[l][ni][nj]) continue;
        const e = getEdge(l, i, j, ni, nj); if (e === E.WALL || e === E.WINDOW || e === E.RAIL) continue;
        seen[l][ni][nj] = 1; q.push([l, ni, nj]);
      }
      for (const s of stairs) {
        const [ei, ej] = s.entry, [li, lj] = s.land;
        if (l === 0 && i === ei && j === ej && walk(1, li, lj) && !seen[1][li][lj]) { seen[1][li][lj] = 1; q.push([1, li, lj]); for (const [ci, cj] of s.cells) seen[0][ci][cj] = 1; }
        if (l === 1 && i === li && j === lj && walk(0, ei, ej) && !seen[0][ei][ej]) { seen[0][ei][ej] = 1; q.push([0, ei, ej]); }
        if (l === 0 && s.cells.some(c => c[0] === i && c[1] === j)) { if (!seen[0][ei][ej] && walk(0, ei, ej)) { seen[0][ei][ej] = 1; q.push([0, ei, ej]); } }
      }
    }
    return seen;
  };
  // up to 6 repair passes: punch a door from an unreachable room into a reachable neighbour
  for (let pass = 0; pass < 8; pass++) {
    const seen = reach(); let fixed = 0;
    for (const r of rooms) {
      if (!r.cells.length) continue;
      const ok = r.cells.some(([i, j]) => !L[r.l].hole[i][j] && seen[r.l][i][j]); if (ok) continue;
      for (const [i, j] of r.cells) {
        if (L[r.l].hole[i][j] || L[r.l].block[i][j]) continue;
        let done = false;
        for (const [dx, dz] of DIRS) {
          const ni = i + dx, nj = j + dz; if (!walk(r.l, ni, nj) || !seen[r.l][ni][nj] || L[r.l].block[ni][nj] || isStairCell(r.l, ni, nj)) continue;
          setEdge(r.l, i, j, ni, nj, E.DOOR); done = true; fixed++; break;
        }
        if (done) break;
      }
    }
    if (!fixed) break;
  }
  const seen = reach();
  for (const r of rooms) {
    if (!r.cells.length) continue;
    if (!r.cells.some(([i, j]) => !L[r.l].hole[i][j] && seen[r.l][i][j])) { r.dead = true; }
  }

  // ---------------- sunken rooms + collapsed holes
  for (const r of rooms) {
    if (!r.cells.length || r.special || r.dead || r.kind === 'corridor') continue;
    if (r.size === 'm' && rnd() < P.sunk) r.floorY = r.l * LH - 0.5;
  }
  const holes = [];
  for (const r of rooms) {
    if (r.l !== 1 || !r.cells.length || r.special || r.dead || r.kind === 'corridor' || rnd() > P.holes) continue;
    const inner = r.cells.filter(([i, j]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => roomAt(1, i + dx, j + dz) === r.id) && walk(0, i, j) && !rooms[L[0].room[i][j]].special);
    if (!inner.length) continue;
    const [i, j] = inner[rnd.int(inner.length)];
    L[1].hole[i][j] = 1; holes.push({ i, j, room: r.id });
  }
  // pool basin inside the atrium on L0
  let basin = null;
  if (P.basin) {
    const a = stamps.find(s => s.kind === 'atrium');
    if (a) basin = { x0: a.x0 + 2, z0: a.z0 + 2, x1: a.x0 + a.w - 2, z1: a.z0 + a.d - 2, y: -2.2 };
  }
  return { theme, W, D, NL, mid, L, rooms, stairs, diags, holes, basin, stamps, walk, roomAt, getEdge, inb, z0: 1.75 };
}
