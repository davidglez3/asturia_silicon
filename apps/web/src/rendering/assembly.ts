import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  Path,
  Quaternion,
  Vector3,
  Shape,
  type Material,
  type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Work done little by little: it yields each object that can already be shown,
 * or nothing where it can be interrupted. */
export type Steps<T = void> = Generator<Object3D | undefined, T>;

/** Does all the work at once. */
export function atOnce<T>(steps: Steps<T>, show: (object: Object3D) => void = () => {}): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (value) show(value);
  }
}

const matrix = new Matrix4();
const one = new Vector3(1, 1, 1);

export interface Turn {
  x?: number;
  y?: number;
  z?: number;
}

/** Collects simple solids and joins those of the same material, so that a
 * detailed object costs one drawing for each material. `y` is always the base. */
export class Assembly {
  private readonly pieces = new Map<Material, BufferGeometry[]>();
  /** Boxes already made: a heat sink repeats the same fin many times. */
  private readonly boxes = new Map<string, BufferGeometry>();

  add(material: Material, geometry: BufferGeometry, x: number, y: number, z: number, turn?: Turn): this {
    // All with an index, so that they can be joined.
    if (!geometry.index) {
      const count = geometry.getAttribute('position').count;
      geometry.setIndex(new BufferAttribute(Uint32Array.from({ length: count }, (_, i) => i), 1));
    }
    if (turn) {
      const rotation = new Quaternion().setFromEuler(new Euler(turn.x ?? 0, turn.y ?? 0, turn.z ?? 0));
      geometry.applyMatrix4(matrix.compose(new Vector3(x, y, z), rotation, one));
    } else {
      // Most pieces are only moved: much faster than with a matrix.
      const { array } = geometry.getAttribute('position');
      for (let i = 0; i < array.length; i += 3) {
        array[i]! += x;
        array[i + 1]! += y;
        array[i + 2]! += z;
      }
    }
    geometry.clearGroups();
    const pieces = this.pieces.get(material) ?? [];
    pieces.push(geometry);
    this.pieces.set(material, pieces);
    return this;
  }

  /** A box; `round` softens its edges, as in any moulded or machined part. */
  box(material: Material, x: number, y: number, z: number, w: number, h: number, d: number, round = 0): this {
    const key = `${w} ${h} ${d} ${round}`;
    let model = this.boxes.get(key);
    if (!model) {
      // On a tiny part, a round edge is no more than a glint.
      model = round > 0 ? new RoundedBoxGeometry(w, h, d, round < 0.035 ? 1 : 2, round) : new BoxGeometry(w, h, d);
      this.boxes.set(key, model);
    }
    return this.add(material, new BufferGeometry().copy(model), x, y + h / 2, z);
  }

  /** Solder that climbs the end of a part. It falls towards `out`. */
  fillet(material: Material, x: number, y: number, z: number, length: number, h: number, width: number, out: 'x' | '-x' | 'z' | '-z'): this {
    const key = `fillet ${length} ${h} ${width} ${out}`;
    let model = this.boxes.get(key);
    if (!model) {
      const shape = new Shape().moveTo(0, 0).lineTo(length, 0).quadraticCurveTo(length * 0.25, h * 0.2, 0, h).closePath();
      model = new ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 3 });
      model.translate(0, 0, -width / 2).rotateY({ x: 0, '-x': Math.PI, z: -Math.PI / 2, '-z': Math.PI / 2 }[out]);
      this.boxes.set(key, model);
    }
    return this.add(material, new BufferGeometry().copy(model), x, y, z);
  }

  cylinder(material: Material, x: number, y: number, z: number, radius: number, h: number, top = radius, sides = 24): this {
    return this.add(material, new CylinderGeometry(top, radius, h, sides), x, y + h / 2, z);
  }

  /** A profile in the XY plane, extended along Z around `z`. */
  extrude(material: Material, shape: Shape, z: number, depth: number, bevel = 0): this {
    const geometry = new ExtrudeGeometry(shape, {
      depth: depth - 2 * bevel,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      curveSegments: 10,
    });
    return this.add(material, geometry, 0, 0, z - depth / 2 + bevel);
  }

  /** A horizontal plate with any outline, seen from above. */
  plate(material: Material, shape: Shape, x: number, y: number, z: number, h: number, bevel = 0): this {
    const geometry = new ExtrudeGeometry(shape, {
      depth: h - 2 * bevel,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
      curveSegments: 12,
    });
    return this.add(material, geometry, x, y + bevel, z, { x: -Math.PI / 2 });
  }

  /** One mesh for each material. */
  *meshes(tag: Record<string, unknown>, shadows = true): Generator<Mesh, void> {
    for (const [material, pieces] of this.pieces) {
      const mesh = new Mesh(mergeGeometries(pieces), material);
      for (const piece of pieces) piece.dispose();
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      Object.assign(mesh.userData, tag);
      yield mesh;
    }
    for (const model of this.boxes.values()) model.dispose();
    this.boxes.clear();
    this.pieces.clear();
  }

  build(tag: Record<string, unknown>, shadows = true): Group {
    const group = new Group();
    for (const mesh of this.meshes(tag, shadows)) group.add(mesh);
    return group;
  }
}

/** Rectangle with round corners, centred; `hole` cuts another one out. */
export function rounded(w: number, d: number, r: number, hole?: { w: number; d: number; r: number }): Shape {
  const trace = (path: Path, width: number, depth: number, radius: number) => {
    const [x, y] = [width / 2, depth / 2];
    path.moveTo(-x + radius, -y).lineTo(x - radius, -y).absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0, false);
    path.lineTo(x, y - radius).absarc(x - radius, y - radius, radius, 0, Math.PI / 2, false);
    path.lineTo(-x + radius, y).absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI, false);
    path.lineTo(-x, -y + radius).absarc(-x + radius, -y + radius, radius, Math.PI, 1.5 * Math.PI, false);
  };
  const shape = new Shape();
  trace(shape, w, d, r);
  if (hole) {
    const inner = new Path();
    trace(inner, hole.w, hole.d, hole.r);
    shape.holes.push(inner);
  }
  return shape;
}
