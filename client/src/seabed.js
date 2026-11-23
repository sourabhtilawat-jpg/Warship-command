// Single source of truth for the sea-floor shape. The GLSL in underwater.js mirrors this maths exactly
// (sin-free hash so CPU doubles and GPU floats agree), which lets corals, kelp and rocks sit ON the floor.
export const SHELF_TOP = -22, DEEP = -172;
export const GLSL_NOISE = `
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vn(p)*0.5 + vn(p*2.03)*0.25 + vn(p*4.1)*0.125 + vn(p*8.3)*0.0625; }`;
export const GLSL_FLOOR = `
float shelfAt(vec2 p){ float sh = 0.; for(int i=0;i<16;i++){ vec4 I = uIsl[i]; if (I.z < 1.) continue; sh = max(sh, 1. - smoothstep(I.z * 0.9, I.z * 4.6, length(p - I.xy))); } return sh; }
float floorY(vec2 p, float sh){ return ${DEEP}. + ${SHELF_TOP - DEEP}. * sqrt(sh) * (0.8 + 0.2 * fbm(p * 0.02)) + (fbm(p * 0.004) - 0.5) * 34. + (vn(p * 0.05) - 0.5) * 3.; }`;
const fract = (x) => x - Math.floor(x);
export function h21(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c);
}
const mix = (a, b, t) => a + (b - a) * t;
export function vn(x, y) { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return mix(mix(h21(ix, iy), h21(ix + 1, iy), fx), mix(h21(ix, iy + 1), h21(ix + 1, iy + 1), fx), fy); }
export function fbm(x, y) { return vn(x, y) * 0.5 + vn(x * 2.03, y * 2.03) * 0.25 + vn(x * 4.1, y * 4.1) * 0.125 + vn(x * 8.3, y * 8.3) * 0.0625; }
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** islU: array of {x,y,z} (x,z world position in x/y, radius in z) as pushed to the shader */
export function shelfAt(x, z, isl) { let sh = 0; for (const I of isl) { if (I.z < 1) continue; sh = Math.max(sh, 1 - ss(I.z * 0.9, I.z * 4.6, Math.hypot(x - I.x, z - I.y))); } return sh; }
export function floorY(x, z, sh) { return DEEP + (SHELF_TOP - DEEP) * Math.sqrt(sh) * (0.8 + 0.2 * fbm(x * 0.02, z * 0.02)) + (fbm(x * 0.004, z * 0.004) - 0.5) * 34 + (vn(x * 0.05, z * 0.05) - 0.5) * 3; }
