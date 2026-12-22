// Fades the underwater part of a hull into the sea colour with depth. Without it the (flat-bottomed) submerged hull shows through the
// translucent water near the camera as a hard-edged light band. Wraps each material's onBeforeCompile, so it chains with other patches.
import * as THREE from 'three';
export const SUB_UNI = { uSubCol: { value: new THREE.Color(0.02, 0.11, 0.18) } };
const done = new WeakSet();
export function fadeSubmerged(root) {
  root.traverse((o) => {
    if (!o.isMesh) return; const arr = Array.isArray(o.material) ? o.material : [o.material];
    arr.forEach((m) => {
      if (!m || done.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) return; done.add(m);
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
      m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); sh.uniforms.uSubCol = SUB_UNI.uSubCol;
        sh.vertexShader = 'varying float vSubY;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vSubY = (modelMatrix * vec4(transformed, 1.0)).y;');
        sh.fragmentShader = 'varying float vSubY; uniform vec3 uSubCol;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uSubCol, (1.0 - exp(-clamp(-vSubY, 0.0, 40.0) * 0.28)) * 0.94);\n#include <dithering_fragment>'); };
      m.customProgramCacheKey = () => key + '|sub'; m.needsUpdate = true;
    });
  });
}
