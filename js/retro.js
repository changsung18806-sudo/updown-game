// Cinematic composite: MSAA HDR render, two-level bloom, ACES, teal/amber grade, light grain, vignette, CA, fx overlays.
import * as THREE from 'three';
const FRAG = `
precision highp float;
uniform sampler2D tDiffuse; uniform vec4 uRes; uniform float uGrain, uCA, uVig, uSat, uDamage, uStatic, uFade, uTime, uExposure;
uniform vec4 uFlash; uniform float uWater, uHeart;
varying vec2 vUv;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float lum(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
uniform sampler2D tBloom1, tBloom2; uniform float uBloom;
void main(){
  vec2 uv = vUv;
  if (uWater > 0.0) uv += vec2(sin(vUv.y*18.0 + uTime*2.2), cos(vUv.x*14.0 + uTime*1.7)) * 0.004 * uWater;
  vec2 px = floor(vUv * uRes.xy);
  vec2 q = vUv*2.0 - 1.0;
  vec2 ca = q * uCA * uRes.zw * 1.5;
  vec3 hdr;
  hdr.r = texture2D(tDiffuse, uv - ca).r; hdr.g = texture2D(tDiffuse, uv).g; hdr.b = texture2D(tDiffuse, uv + ca).b;
  vec3 bl = texture2D(tBloom1, uv).rgb * 0.7 + texture2D(tBloom2, uv).rgb * 0.9;
  hdr = hdr * uExposure + bl * uBloom;
  vec3 c = pow(aces(hdr), vec3(1.0/2.2));
  c = mix(c, c*c*(3.0-2.0*c), 0.45);
  float L = lum(c);
  // cinematic grade: teal shadows, warm highlights
  c += vec3(-0.01, 0.025, 0.04) * (1.0 - smoothstep(0.0, 0.5, L));
  c *= mix(vec3(1.0), vec3(1.06, 1.0, 0.92), smoothstep(0.35, 0.9, L));
  L = lum(c);
  c = mix(vec3(L), c, uSat);
  c = mix(c, vec3(L*1.4, L*0.15, L*0.1), clamp(uDamage,0.,1.) * 0.65);
  float n = hash(px + fract(uTime*13.17)*97.0);
  c += (n - 0.5) * uGrain;
  float sn = hash(px*0.5 + floor(uTime*30.0));
  float band = step(0.985, hash(vec2(floor(px.y/3.0), floor(uTime*20.0))));
  c = mix(c, vec3(sn) * (0.6 + 0.4*band), clamp(uStatic,0.,1.));
  float vg = clamp(length(q*vec2(0.9,1.0)) - 0.5, 0.0, 1.0);
  c *= clamp(1.0 - uVig*vg*vg*2.2, 0.0, 1.0);
  c = mix(c, c*vec3(0.35,0.85,0.95) + vec3(0.0,0.05,0.07), uWater*0.8);
  float hv = clamp(length(q) - 0.35, 0.0, 1.0);
  c = mix(c, vec3(0.45,0.0,0.02), clamp(uHeart*hv*hv*2.6, 0.0, 0.85));
  c = mix(c, uFlash.rgb, uFlash.a);
  c *= 1.0 - clamp(uFade,0.,1.);
  gl_FragColor = vec4(clamp(c,0.,1.), 1.0);
}`;
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BRIGHT = `precision highp float; uniform sampler2D tSrc; uniform float uTh; uniform vec2 uTex; varying vec2 vUv;
void main(){ vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(tSrc, vUv + vec2(float(x), float(y)) * uTex).rgb;
  c /= 9.0; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * max(0.0, l - uTh) / max(l, 1e-4), 1.0); }`;
const BLUR = `precision highp float; uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0); }`;
export class Retro {
  constructor(renderer) {
    this.r = renderer; this.height = 720;
    const lin = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: true, samples: 4 });
    this.b1 = new THREE.WebGLRenderTarget(8, 8, lin); this.b1t = new THREE.WebGLRenderTarget(8, 8, lin);
    this.b2 = new THREE.WebGLRenderTarget(8, 8, lin); this.b2t = new THREE.WebGLRenderTarget(8, 8, lin);
    this.bright = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uTh: { value: 1.0 }, uTex: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: BRIGHT, depthTest: false, depthWrite: false });
    this.blur = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: BLUR, depthTest: false, depthWrite: false });
    this.u = { tDiffuse: { value: this.rt.texture }, tBloom1: { value: this.b1.texture }, tBloom2: { value: this.b2.texture }, uBloom: { value: 0.85 },
      uRes: { value: new THREE.Vector4() }, uGrain: { value: 0.035 },
      uCA: { value: 0.6 }, uVig: { value: 0.75 }, uSat: { value: 1.08 }, uDamage: { value: 0 }, uStatic: { value: 0 }, uFade: { value: 0 },
      uTime: { value: 0 }, uExposure: { value: 0.8 }, uFlash: { value: new THREE.Vector4() }, uWater: { value: 0 }, uHeart: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, fragmentShader: FRAG, depthTest: false, depthWrite: false, vertexShader: VERT });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.damage = 0; this.water = 0; this.heart = 0; this.pulse = 0; this.staticAmt = 0; this.fade = 0; this.flashA = 0; this.flashC = new THREE.Color(1, 1, 1);
  }
  resize(w, h) {
    const H = Math.min(this.height, Math.max(240, h)), W = Math.max(320, Math.round(H * w / Math.max(1, h)));
    this.rt.setSize(W, H); this.u.uRes.value.set(W, H, 1 / W, 1 / H);
    const w1 = Math.max(8, W >> 2), h1 = Math.max(8, H >> 2), w2 = Math.max(4, W >> 3), h2 = Math.max(4, H >> 3);
    this.b1.setSize(w1, h1); this.b1t.setSize(w1, h1); this.b2.setSize(w2, h2); this.b2t.setSize(w2, h2);
    this.sz = [w1, h1, w2, h2];
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  bloom() {
    const [w1, h1, w2, h2] = this.sz, B = this.bright.uniforms, U = this.blur.uniforms;
    B.tSrc.value = this.rt.texture; B.uTex.value.set(1 / (w1 * 4), 1 / (h1 * 4)); this.pass(this.bright, this.b1);
    U.tSrc.value = this.b1.texture; U.uDir.value.set(1 / w1, 0); this.pass(this.blur, this.b1t);
    U.tSrc.value = this.b1t.texture; U.uDir.value.set(0, 1 / h1); this.pass(this.blur, this.b1);
    U.tSrc.value = this.b1.texture; U.uDir.value.set(1 / w2, 0); this.pass(this.blur, this.b2t);
    U.tSrc.value = this.b2t.texture; U.uDir.value.set(0, 1 / h2); this.pass(this.blur, this.b2);
    U.tSrc.value = this.b2.texture; U.uDir.value.set(2 / w2, 0); this.pass(this.blur, this.b2t);
    U.tSrc.value = this.b2t.texture; U.uDir.value.set(0, 2 / h2); this.pass(this.blur, this.b2);
  }
  flash(c, a) { this.flashC.set(c); this.flashA = Math.max(this.flashA, a); }
  render(scene, camera, dt, t) {
    this.damage = Math.max(0, this.damage - dt * 1.2); this.flashA = Math.max(0, this.flashA - dt * 2.5);
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    const u = this.u; u.uDamage.value = this.damage; u.uWater.value = this.water; u.uHeart.value = this.heart * (0.45 + 0.55 * this.pulse); u.uStatic.value = this.staticAmt; u.uFade.value = this.fade; u.uTime.value = t;
    u.uFlash.value.set(this.flashC.r, this.flashC.g, this.flashC.b, this.flashA);
    this.r.setRenderTarget(this.rt); this.r.render(scene, camera);
    this.bloom();
    this.pass(this.mat, null);
  }
}
