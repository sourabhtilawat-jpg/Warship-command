// Cinematic post-processing (High/Ultra): MSAA HDR scene -> bloom (sun, fire, nav lights, muzzle flashes) -> tone-map -> grade
// (sun light-shafts, vignette, gentle contrast/saturation, film grain, lens dirt-free chromatic edge). Falls back to direct rendering on Low/Medium.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uRays: { value: 0 }, uVig: { value: 0.2 }, uSat: { value: 1.08 }, uCon: { value: 1.06 }, uGrain: { value: 0.01 }, uSharp: { value: 0.9 }, uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) }, uAber: { value: 0.0005 }, uAspect: { value: 1.7 }, uWet: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uRays,uVig,uSat,uCon,uGrain,uAber,uAspect,uWet,uSharp; uniform vec2 uSun,uTexel; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d * vec2(uAspect, 1.), d * vec2(uAspect, 1.));
      vec2 ab = d * uAber * (0.6 + 2.2 * r2);
      vec3 c = vec3(texture2D(tDiffuse, vUv + ab).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - ab).b);
      { vec3 n = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.)).rgb + texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.)).rgb + texture2D(tDiffuse, vUv + vec2(0., uTexel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0., uTexel.y)).rgb; // unsharp mask: crisper edges and textures
        c += clamp(c - n * 0.25, -0.12, 0.12) * uSharp; }
      if (uRays > 0.001) { // screen-space crepuscular rays toward the sun
        vec2 dir = (uSun - vUv) / 14.; vec2 p = vUv; vec3 acc = vec3(0.); float w = 1.;
        for (int i = 0; i < 14; i++) { p += dir * (0.55 + h(vUv * 91. + float(i)) * 0.45); vec3 s = texture2D(tDiffuse, p).rgb; float l = max(max(s.r, s.g), s.b); acc += s * smoothstep(0.92, 1.0, l) * w; w *= 0.93; }
        float falloff = pow(clamp(1. - length(uSun - vUv) * 0.9, 0., 1.), 1.5);
        c += acc / 14. * uRays * (0.05 + falloff);
      }
      float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uCon + 0.5;
      c = mix(c, c * vec3(0.9, 0.97, 1.05), 0.35);                       // cool shadows
      c *= 1. - uVig * smoothstep(0.18, 0.95, r2 * 1.6);
      c += (h(vUv * vec2(1920., 1080.) + fract(uTime) * 100.) - 0.5) * uGrain;
      gl_FragColor = vec4(max(c, 0.), 1.);
    }`,
};

export class PostFX {
  constructor(renderer, scene, camera, q) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.q = q; this.t = 0;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q >= 3 ? 4 : 2 });
    this.composer = new EffectComposer(renderer, rt); this.composer.setPixelRatio(1);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), q >= 3 ? 0.4 : 0.3, 0.4, 1.15); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE); this.composer.addPass(this.grade); this.sunV = new THREE.Vector3(); this.rays = q >= 3 ? 0.55 : 0.35;
    this.setSize();
  }
  setSize() { const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.composer.setSize(s.x, s.y); this.bloom.resolution.set(s.x / 2, s.y / 2); this.grade.uniforms.uTexel.value.set(1 / s.x, 1 / s.y); this.grade.uniforms.uAspect.value = s.x / s.y; }
  render(dt, sunDir, night, storm) {
    this.t += dt; const u = this.grade.uniforms; u.uTime.value = this.t;
    if (sunDir) { this.sunV.copy(sunDir).multiplyScalar(1000).add(this.camera.position).project(this.camera); u.uSun.value.set(this.sunV.x * 0.5 + 0.5, this.sunV.y * 0.5 + 0.5); const inFront = this.sunV.z < 1 ? 1 : 0; u.uRays.value = this.rays * inFront * Math.max(0, Math.min(1, sunDir.y * 2 + 0.1)) * (1 - Math.max(0, Math.min(1, (sunDir.y - 0.55) * 2.5))) * (1 - (night || 0)) * (1 - 0.8 * (storm || 0)); }
    this.bloom.strength = (this.q >= 3 ? 0.4 : 0.3) * (1 + 0.8 * (night || 0));
    this.composer.render(dt);
  }
}
