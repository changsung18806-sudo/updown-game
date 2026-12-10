// shared mutable game context (avoids circular imports)
export const G = {
  scene: null, camera: null, retro: null, hud: null, run: null, phase: 'menu', level: null, elevator: null, slot: null, manager: null,
  player: null, items: new Map(), boxes: [], dynBoxes: [], interact: [], time: 0, fovPunch: 0, riding: false, cinematic: false, paused: false,
};
