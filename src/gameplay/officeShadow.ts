import type { Material, Mesh, Object3D } from 'three';

// Fixed ground-plane axes and spans in metres, not fractions of the viewport.
// The axes follow the initial isometric framing, but never move with the camera.
export const OFFICE_SHADOW = {
 right: [0.78086881, -0.62469505],
 depth: [0.62469505, 0.78086881],
 innerMetres: [4.45, 5.35],
 outer: 1.62,
} as const;

export function isInOfficeLight(x: number, z: number) {
 const { right, depth, innerMetres, outer } = OFFICE_SHADOW;
 return Math.hypot(
  (x * right[0] + z * right[1]) / innerMetres[0],
  (x * depth[0] + z * depth[1]) / innerMetres[1],
 ) < outer;
}

function addShadow(material: Material) {
 material.onBeforeCompile = shader => {
  shader.vertexShader = 'varying vec2 officeGround;\n' + shader.vertexShader.replace(
   '#include <project_vertex>',
   `#include <project_vertex>
    officeGround = (modelMatrix * vec4(transformed, 1.0)).xz;`,
  );
  const { right, depth, innerMetres, outer } = OFFICE_SHADOW;
  shader.fragmentShader = 'varying vec2 officeGround;\n' + shader.fragmentShader.replace(
   '#include <dithering_fragment>',
   `#include <dithering_fragment>
    vec2 officeOffset = vec2(dot(officeGround, vec2(${right.join(', ')})),
                             dot(officeGround, vec2(${depth.join(', ')})));
    float officeRadius = length(officeOffset / vec2(${innerMetres.join(', ')}));
    gl_FragColor.rgb *= 1.0 - smoothstep(1.0, ${outer}, officeRadius);`,
  );
 };
 material.customProgramCacheKey = () => 'sabri-office-shadow-v1';
 return material;
}

// Clone game materials so the asset inspector keeps the original lighting.
export function shadeOffice(root: Object3D, edit?: (material: Material) => void) {
 const clones = new Map<Material, Material>();
 function get(source: Material) {
  let material = clones.get(source);
  if (!material) {
   material = source.clone();
   edit?.(material);
   clones.set(source, addShadow(material));
  }
  return material;
 }
 root.traverse(object => {
  const mesh = object as Mesh;
  if (!mesh.isMesh) return;
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(get) : get(mesh.material);
 });
 return root;
}
