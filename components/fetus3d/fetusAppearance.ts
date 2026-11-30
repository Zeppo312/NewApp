import * as THREE from 'three';

export const FETUS_3D_BACKGROUND = '#fae7d4';
export const FETUS_CAMERA = { position: [0, 0.035, 4.2] as [number, number, number], fov: 32, near: 0.05, far: 50 };
export const FETUS_HEMISPHERE = ['#ffe5d6', '#d79479', 0.68] as const;
export const FETUS_LIGHTS = [
  { position: [-4.0, 2.65, 1.1], color: '#fff1e5', intensity: 2.25 },
  { position: [-3.1, 1.8, -3.5], color: '#ffbc94', intensity: 3.15 },
  { position: [3.2, 1.35, -2.8], color: '#ffd8bb', intensity: 0.68 },
  { position: [1, -2, 3], color: '#fff0dd', intensity: 0.34 },
] satisfies { position: [number, number, number]; color: string; intensity: number }[];

export function applyFetusMaterial(mesh: THREE.Mesh) {
  const source = mesh.material;
  if (mesh.userData.lottiBakedLight === true && mesh.geometry.hasAttribute('color')) {
    mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    for (const material of Array.isArray(source) ? source : [source]) material.dispose();
    return;
  }

  if (!(source instanceof THREE.MeshStandardMaterial)) return;
  const skin = new THREE.MeshPhongMaterial({ color: source.color, vertexColors: source.vertexColors, shininess: 20 });
  mesh.material = skin;
  source.dispose();
  if (!mesh.geometry.hasAttribute('_transmission')) return;
  skin.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float _transmission;\nvarying float vTissue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTissue = _transmission;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTissue;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.235, 0.175), 0.38);')
      .replace('#include <opaque_fragment>', `
        float edgeLight = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 1.7);
        float lightSide = smoothstep(-0.35, 0.76, dot(normal, normalize(vec3(-0.84, 0.32, 0.24))));
        float transmitted = ((0.10 + 0.72 * vTissue) * edgeLight + 0.15 * vTissue) * lightSide;
        outgoingLight += diffuseColor.rgb * (0.12 + 0.27 * lightSide);
        outgoingLight += vec3(1.0, 0.375, 0.20) * transmitted;
        #include <opaque_fragment>
      `);
  };
}
