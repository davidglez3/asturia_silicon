import { MeshPhysicalMaterial, MeshStandardMaterial, Vector3, Vector4 } from 'three';

/** Colours of the signals, shared with the 2D views and the interface. */
export const SIGNAL = {
  address: 0xf0bd4f,
  data: 0x4fd0e6,
  control: 0xb99cf5,
  value: 0x8fe3ad,
  active: 0xffa04d,
  conflict: 0xff5a44,
  light: 0xf6f4ea,
} as const;

/** Noise that depends on the position in the object: it needs no image. */
const NOISE = `
varying vec3 vPlace;
uniform vec3 grainScale;
uniform vec4 grain;
float hash3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Fades out when it would be smaller than a pixel.
float grainAt(vec3 p) { vec3 q = p * grainScale; float w = length(fwidth(q)); return (noise3(q) - 0.5) * clamp(1.6 - w, 0.0, 1.0); }
`;

interface Grain {
  /** Repetitions per cm in each direction: unequal ones look brushed. */
  scale: [number, number, number];
  /** Change of roughness, of brightness, and relief. */
  rough: number;
  tone?: number;
  bump?: number;
}

/** Small irregularities that no real surface lacks. */
export function withGrain<T extends MeshStandardMaterial>(material: T, { scale, rough, tone = 0, bump = 0 }: Grain): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grainScale = { value: new Vector3(...scale) };
    shader.uniforms.grain = { value: new Vector4(rough, tone, bump, 0) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float fine = grainAt(vPlace);
        float broad = noise3(vPlace * 1.7) - 0.5;
        roughnessFactor = clamp(roughnessFactor + grain.x * (fine + 0.5 * broad), 0.08, 1.0);
        diffuseColor.rgb *= 1.0 + grain.y * (fine + 0.6 * broad);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(-vViewPosition); vec3 dpy = dFdy(-vViewPosition);
          float h = fine * grain.z;
          vec3 r1 = cross(dpy, normal); vec3 r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          normal = normalize(abs(det) * normal - slope);
        }`,
      );
  };
  material.customProgramCacheKey = () => 'grain';
  return material;
}

/** Physical materials. Every scene creates its own set and disposes of it. */
export function createMaterials() {
  const metal = (color: number, roughness: number, grain?: Grain) => {
    const material = new MeshStandardMaterial({ color, metalness: 1, roughness });
    return grain ? withGrain(material, grain) : material;
  };
  const plastic = (color: number, roughness: number, grain?: Grain) => {
    const material = new MeshStandardMaterial({ color, roughness });
    return grain ? withGrain(material, grain) : material;
  };
  const moulded: Grain = { scale: [46, 46, 46], rough: 0.14, tone: 0.22, bump: 0.0022 };
  return {
    /** Nickel-plated copper of a heat spreader, finely blasted. */
    nickel: metal(0x8f8e89, 0.52, { scale: [70, 70, 70], rough: 0.12, tone: 0.05, bump: 0.0009 }),
    steel: metal(0x85898d, 0.44, { scale: [4, 90, 90], rough: 0.16, tone: 0.07 }),
    tin: metal(0xcfd2d4, 0.36, { scale: [24, 24, 24], rough: 0.25, tone: 0.08 }),
    gold: metal(0xd9b264, 0.3, { scale: [30, 30, 30], rough: 0.15, tone: 0.05 }),
    /** Contacts deep inside a connector. */
    contact: metal(0x7d6a42, 0.42),
    brass: metal(0xb89c5c, 0.36, { scale: [30, 30, 30], rough: 0.15, tone: 0.06 }),
    copper: metal(0xc9794a, 0.34, { scale: [30, 30, 30], rough: 0.16, tone: 0.08 }),
    /** Anodised aluminium, brushed along the board. */
    anodised: metal(0x4b5158, 0.44, { scale: [3, 60, 110], rough: 0.2, tone: 0.16 }),
    /** Aluminium with a fine black coat, as in most regulators. */
    coated: metal(0x2c2d30, 0.5, { scale: [55, 55, 55], rough: 0.2, tone: 0.12, bump: 0.0009 }),
    /** The same part where a tool has cut it. */
    machined: metal(0xa6abb0, 0.26, { scale: [3, 90, 90], rough: 0.14, tone: 0.06 }),
    aluminium: metal(0xc6c9cb, 0.36, { scale: [40, 6, 40], rough: 0.14, tone: 0.05 }),
    ferrite: plastic(0x43474a, 0.72, { scale: [60, 60, 60], rough: 0.2, tone: 0.5, bump: 0.004 }),
    /** Moulded compound of the integrated circuits. */
    epoxy: plastic(0x1b1c1e, 0.58, moulded),
    /** Glass-filled nylon of the connectors. */
    black: plastic(0x1c1d1f, 0.5, { scale: [34, 34, 34], rough: 0.16, tone: 0.2, bump: 0.0012 }),
    hole: plastic(0x050506, 0.95),
    white: plastic(0xd9d6ca, 0.48, { scale: [34, 34, 34], rough: 0.12, tone: 0.05 }),
    /** Latches of the memory slots. */
    polymer: plastic(0x35373a, 0.5, moulded),
    /** Thermal pad. */
    pad: plastic(0x8d9196, 0.9),
    /** Printed sleeve of the capacitors for sound. */
    sleeve: metal(0xc08a2e, 0.42),
    blue: plastic(0x1f5fae, 0.42),
    green: plastic(0x3f9a4b, 0.42),
    pink: plastic(0xd0708c, 0.42),
    ceramic: plastic(0x94714c, 0.42, { scale: [60, 60, 60], rough: 0.2, tone: 0.16 }),
    resistor: plastic(0x141417, 0.3),
    /** Edge of a laminate, where the glass fibre is visible. */
    fibre: plastic(0xa39a5c, 0.78, { scale: [26, 120, 26], rough: 0.1, tone: 0.35 }),
    inner: metal(0xa8683c, 0.5),
    /** Black solder mask. */
    mask: withGrain(new MeshPhysicalMaterial({ color: 0x0b0b0c, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 }), {
      scale: [22, 22, 22], rough: 0.1, tone: 0.1,
    }),
    /** Substrate of the processor. */
    substrate: withGrain(new MeshPhysicalMaterial({ color: 0x0d4a3d, roughness: 0.46, clearcoat: 0.55, clearcoatRoughness: 0.28 }), {
      scale: [22, 22, 22], rough: 0.12, tone: 0.12,
    }),
    /** Black board of the memory modules. */
    module: withGrain(new MeshPhysicalMaterial({ color: 0x101113, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 }), {
      scale: [22, 22, 22], rough: 0.1, tone: 0.15,
    }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;
