/** What the drawings of semiconductor structures have in common. */
import {
  BufferGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  BoxGeometry,
  Vector3,
  type Material,
  type Scene,
  type Shape,
} from 'three';

/** Warm colours are type n and cold ones type p. */
export const DOPING = {
  n: { strong: 0xd9612b, channel: 0xffc861 },
  p: { strong: 0x2f66c4, channel: 0x8fd4ff },
} as const;

/** Place of a name in the drawing. */
export interface Name {
  text: string;
  at: Vector3;
  side: 'left' | 'right' | null;
  priority?: number;
  node?: number;
  transistor?: number;
}

export function sectionMaterials() {
  const solid = (color: number, roughness: number, clearcoat = 0.3) =>
    new MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.3 });
  const metal = (color: number, roughness: number) => new MeshStandardMaterial({ color, metalness: 1, roughness });
  return {
    poly: solid(0x7c8566, 0.5),
    oxide: solid(0xeef3ee, 0.25, 0.6),
    nitride: solid(0xa79fc0, 0.42),
    liner: solid(0x5b5670, 0.5),
    tungsten: metal(0xb3b8be, 0.42),
    barrier: metal(0x3c4048, 0.4),
    isolation: solid(0x93a6ad, 0.4),
  };
}
export type SectionMaterials = ReturnType<typeof sectionMaterials>;

/** Thin outline of a face, as in a technical illustration. */
export function contour(shape: Shape, z: number, material: LineBasicMaterial): LineSegments {
  const points = shape.getPoints(14);
  const pairs = points.flatMap(({ x, y }, i) => {
    const next = points[(i + 1) % points.length]!;
    return [new Vector3(x, y, z), new Vector3(next.x, next.y, z)];
  });
  return new LineSegments(new BufferGeometry().setFromPoints(pairs), material);
}

/** Insulator between the metals, transparent so that they are visible. */
export function glass([x0, x1]: [number, number], [y0, y1]: [number, number], [z0, z1]: [number, number]): [Mesh, LineSegments] {
  const geometry = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const volume = new Mesh(
    geometry,
    new MeshPhysicalMaterial({ color: 0xbfd8e2, transparent: true, opacity: 0.1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06, depthWrite: false }),
  );
  const edges = new LineSegments(new EdgesGeometry(geometry), new LineBasicMaterial({ color: 0xcfe2ea, transparent: true, opacity: 0.32 }));
  volume.renderOrder = 2;
  return [volume, edges];
}

/** Frees everything in a scene, each resource once. */
export function disposeAll(scene: Scene, extra: Iterable<Material> = []): void {
  const resources = new Set<BufferGeometry | Material>(extra);
  scene.traverse((object) => {
    if (object instanceof Mesh || object instanceof LineSegments) resources.add(object.geometry as BufferGeometry).add(object.material as Material);
  });
  for (const resource of resources) resource.dispose();
  scene.clear();
}
