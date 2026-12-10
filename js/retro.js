// Low-res render (height 520, point filtered) + retro composite: tonemap, sobel outline, chromatic aberration,
// posterize with 4x4 bayer dither, grain, static, scanlines, vignette, damage tint, flash, fade.
import * as THREE from 'three';
const FRAG = `
precision highp float;
uniform sampler2D tDiffuse; uniform vec4 uRes; uniform float uLevels, uEdge, uGrain, uCA, uVig, uScan, uSat, uDamage, uStatic, uFade, uTime, uExposure;
uniform vec4 uFlash; uniform float uWater, uHeart;
varying vec2 vUv;
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float lum(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
vec3 tap(vec2 uv){ vec3 c = texture2D(tDiffuse, uv).rgb * uExposure; return pow(aces(c), vec3(1.0/2.2)); }
float bayer(vec2 p){
  int x = int(mod(p.x,4.0)), y = int(mod(p.y,4.0)); int i = x + y*4;
  if(i==0) return 0.0; if(i==1) return 8.0; if(i==2) return 2.0; if(i==3) return 10.0;
  if(i==4) return 12.0; if(i==5) return 4.0; if(i==6) return 14.0; if(i==7) return 6.0;
  if(i==8) return 3.0; if(i==9) return 11.0; if(i==10) return 1.0; if(i==11) return 9.0;
  if(i==12) return 15.0; if(i==13) return 7.0; if(i==14) return 13.0; return 5.0; }
void main(){
  vec2 vv = vUv;
  if (uWater > 0.0) vv += vec2(sin(vUv.y*18.0 + uTime*2.2), cos(vUv.x*14.0 + uTime*1.7)) * 0.004 * uWater;
  vec2 px = floor(vv * uRes.xy);
  vec2 uv = (px + 0.5) * uRes.zw;
  vec2 d = uRes.zw;
  vec3 c;
  c.r = tap(uv + vec2(-uCA*d.x, 0.0)).r;
  c.g = tap(uv).g;
  c.b = tap(uv + vec2(uCA*d.x, 0.0)).b;
  float tl = lum(tap(uv + d*vec2(-1.,1.))), t = lum(tap(uv + d*vec2(0.,1.))), tr = lum(tap(uv + d*vec2(1.,1.)));
  float l = lum(tap(uv + d*vec2(-1.,0.))), r = lum(tap(uv + d*vec2(1.,0.)));
  float bl = lum(tap(uv + d*vec2(-1.,-1.))), b = lum(tap(uv + d*vec2(0.,-1.))), br = lum(tap(uv + d*vec2(1.,-1.)));
  float gx = (tr + 2.*r + br) - (tl + 2.*l + bl);
  float gy = (tl + 2.*t + tr) - (bl + 2.*b + br);
  float e = clamp((sqrt(gx*gx+gy*gy) - 0.22) * 2.2, 0.0, 1.0);
  c *= 1.0 - uEdge * e;
  float L = lum(c);
  c = mix(vec3(L), c, uSat);
  c = mix(c, vec3(L*1.4, L*0.15, L*0.1), clamp(uDamage,0.,1.) * 0.65);
  float dth = bayer(px) / 16.0 - 0.5;
  c = floor(c * uLevels + dth + 0.5) / uLevels;
  float n = hash(px + fract(uTime*13.17)*97.0);
  c += (n - 0.5) * uGrain;
  float sn = hash(px*0.5 + floor(uTime*30.0));
  float band = step(0.985, hash(vec2(floor(px.y/3.0), floor(uTime*20.0))));
  c = mix(c, vec3(sn) * (0.6 + 0.4*band), clamp(uStatic,0.,1.));
  c *= 1.0 - uScan * mod(px.y, 2.0);
  vec2 q = vUv*2.0 - 1.0;
  float vg = clamp(length(q*vec2(0.9,1.0)) - 0.55, 0.0, 1.0);
  c *= clamp(1.0 - uVig*vg*vg*2.2, 0.0, 1.0);
  c = mix(c, c*vec3(0.35,0.85,0.95) + vec3(0.0,0.05,0.07), uWater*0.8);
  float hv = clamp(length(q) - 0.35, 0.0, 1.0);
  c = mix(c, vec3(0.45,0.0,0.02), clamp(uHeart*hv*hv*2.6, 0.0, 0.85));
  c = mix(c, uFlash.rgb, uFlash.a);
  c *= 1.0 - clamp(uFade,0.,1.);
  gl_FragColor = vec4(clamp(c,0.,1.), 1.0);
}`;
export class Retro {
  constructor(renderer) {
    this.r = renderer; this.height = 520;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true });
    this.u = { tDiffuse: { value: this.rt.texture }, uRes: { value: new THREE.Vector4() }, uLevels: { value: 7 }, uEdge: { value: 0.6 }, uGrain: { value: 0.07 },
      uCA: { value: 1 }, uVig: { value: 0.6 }, uScan: { value: 0.06 }, uSat: { value: 0.9 }, uDamage: { value: 0 }, uStatic: { value: 0 }, uFade: { value: 0 },
      uTime: { value: 0 }, uExposure: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uWater: { value: 0 }, uHeart: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }' });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.damage = 0; this.water = 0; this.heart = 0; this.pulse = 0; this.staticAmt = 0; this.fade = 0; this.flashA = 0; this.flashC = new THREE.Color(1, 1, 1);
  }
  resize(w, h) {
    const H = this.height, W = Math.max(320, Math.round(H * w / Math.max(1, h)));
    this.rt.setSize(W, H); this.u.uRes.value.set(W, H, 1 / W, 1 / H);
  }
  flash(c, a) { this.flashC.set(c); this.flashA = Math.max(this.flashA, a); }
  render(scene, camera, dt, t) {
    this.damage = Math.max(0, this.damage - dt * 1.2); this.flashA = Math.max(0, this.flashA - dt * 2.5);
    this.pulse = Math.max(0, this.pulse - dt * 2.5);
    const u = this.u; u.uDamage.value = this.damage; u.uWater.value = this.water; u.uHeart.value = this.heart * (0.45 + 0.55 * this.pulse); u.uStatic.value = this.staticAmt; u.uFade.value = this.fade; u.uTime.value = t;
    u.uFlash.value.set(this.flashC.r, this.flashC.g, this.flashC.b, this.flashA);
    this.r.setRenderTarget(this.rt); this.r.render(scene, camera);
    this.r.setRenderTarget(null); this.r.render(this.scene, this.cam);
  }
}
