/** Structure of a FinFET. Only an illustration: the engine does not simulate
 * this device. One unit is 5 nm; the proportions are typical of the first
 * generations (fins of 8 × 42 nm every 42 nm, crossed by a gate of 20 nm). */
import { LineBasicMaterial, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Scene, ShadowMaterial, Shape, Vector3 } from 'three';
import { Assembly } from './assembly';
import { contour, disposeAll, glass, sectionMaterials, type Name } from './section';

const PITCH = 8.4;
const FINS = [-PITCH, 0, PITCH];
const HEIGHT = 8.4;
const EDGE = 13;
const LENGTH = 12;
const HALF_GATE = 2;
const TOP = 12.6;
const TRENCH = -5.2;
const FLOOR = -9;
/** To the right of this, the front half of the gate is removed. */
const CUT = PITCH / 2;

/** Half profile of a fin, `out` farther than its surface: base, then top. */
function profile(out: number, bottom = 0): [number, number][] {
  const points: [number, number][] = [];
  const [base, tip] = [1.05 + out, 0.62 + out];
  // Between the insulator its walls are vertical.
  if (bottom < 0) points.push([base, bottom]);
  points.push([base, Math.max(0, bottom)], [tip + 0.02, HEIGHT - 0.6]);
  for (let i = 1; i <= 8; i++) {
    const angle = (i / 8) * (Math.PI / 2);
    points.push([tip * Math.cos(angle), HEIGHT - 0.6 + (0.6 + out) * Math.sin(angle)]);
  }
  return points;
}

function finShape(x: number, out: number, bottom = 0): Shape {
  const half = profile(out, bottom);
  const shape = new Shape();
  half.forEach(([px, y], i) => (i ? shape.lineTo(x + px, y) : shape.moveTo(x + px, y)));
  [...half].reverse().forEach(([px, y]) => shape.lineTo(x - px, y));
  return shape.closePath();
}

/** Layer that wraps a fin, open at the bottom. */
function wrap(x: number, from: number, to: number): Shape {
  const [inner, outer] = [profile(from), profile(to)];
  const shape = new Shape();
  outer.forEach(([px, y], i) => (i ? shape.lineTo(x + px, y) : shape.moveTo(x + px, y)));
  [...outer].reverse().forEach(([px, y]) => shape.lineTo(x - px, y));
  inner.forEach(([px, y]) => shape.lineTo(x - px, y));
  [...inner].reverse().forEach(([px, y]) => shape.lineTo(x + px, y));
  return shape.closePath();
}

/** Block between two sides with the room of the fins. */
function around(from: number, to: number, out: number, height: number): Shape {
  const shape = new Shape().moveTo(from, height).lineTo(from, 0);
  for (const x of FINS) {
    if (x < from || x > to) continue;
    const half = profile(out);
    half.forEach(([px, y]) => shape.lineTo(x - px, y));
    [...half].reverse().forEach(([px, y]) => shape.lineTo(x + px, y));
  }
  return shape.lineTo(to, 0).lineTo(to, height).closePath();
}

export class FinStructure {
  readonly scene = new Scene();
  readonly names: Name[] = [];
  private readonly own = {
    ...sectionMaterials(),
    silicon: new MeshPhysicalMaterial({ color: 0x4b5b72, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    epitaxy: new MeshPhysicalMaterial({ color: 0xb8704a, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    dielectric: new MeshPhysicalMaterial({ color: 0xd9b84a, roughness: 0.35, clearcoat: 0.5 }),
    work: new MeshStandardMaterial({ color: 0xa8823c, metalness: 0.9, roughness: 0.36 }),
    fill: new MeshStandardMaterial({ color: 0x747a83, metalness: 1, roughness: 0.4 }),
  };
  private readonly ink = new LineBasicMaterial({ color: 0x0e1216, transparent: true, opacity: 0.7 });

  constructor() {
    const m = this.own;
    const a = new Assembly();
    const slab = (material: (typeof m)[keyof typeof m], shape: Shape, back: number, front: number, outlined = false) => {
      a.extrude(material, shape, (back + front) / 2, front - back);
      if (outlined) this.scene.add(contour(shape, front + 0.02, this.ink));
    };
    a.box(m.silicon, 0, FLOOR, 0, 2 * EDGE, TRENCH - FLOOR, 2 * LENGTH);
    for (const x of FINS) {
      if (x < CUT) slab(m.silicon, finShape(x, 0, TRENCH), -LENGTH, LENGTH, true);
      else {
        // Cut in the middle of the gate: there the channel can be seen.
        slab(m.silicon, finShape(x, 0), -LENGTH, 0, true);
        slab(m.silicon, new Shape().moveTo(x - 1.05, TRENCH).lineTo(x + 1.05, TRENCH).lineTo(x + 1.05, 0).lineTo(x - 1.05, 0).closePath(), -LENGTH, LENGTH, true);
      }
    }

    // Oxide between the fins, up to where the gate begins.
    const spaces: [number, number][] = [[-EDGE, FINS[0]!], [FINS[0]!, FINS[1]!], [FINS[1]!, FINS[2]!], [FINS[2]!, EDGE]];
    for (const [from, to] of spaces) {
      const [l, r] = [from === -EDGE ? from : from + 1.05, to === EDGE ? to : to - 1.05];
      const shape = new Shape().moveTo(l, TRENCH).lineTo(r, TRENCH).lineTo(r, 0).lineTo(l, 0).closePath();
      slab(m.isolation, shape, -LENGTH, LENGTH - 0.03, true);
    }

    // Whole gate at the back; at the front it is cut to show the layers.
    for (const [from, to, back, front, outlined] of [[-EDGE, EDGE, -HALF_GATE, 0, true], [-EDGE, CUT, 0, HALF_GATE, false]] as const) {
      slab(m.fill, around(from, to, 1.15, TOP), back, front, outlined);
      slab(m.nitride, new Shape().moveTo(from, TOP).lineTo(to, TOP).lineTo(to, TOP + 0.9).lineTo(from, TOP + 0.9).closePath(), back, front, outlined);
      for (const x of FINS) {
        if (x > to) continue;
        slab(m.oxide, wrap(x, 0, 0.22), back, front, outlined);
        slab(m.dielectric, wrap(x, 0.22, 0.55), back, front, outlined);
        slab(m.work, wrap(x, 0.55, 1.15), back, front, outlined);
      }
    }
    slab(m.nitride, around(-EDGE, EDGE, 0.03, TOP + 0.9), -HALF_GATE - 0.9, -HALF_GATE);
    slab(m.nitride, around(-EDGE, CUT, 0.03, TOP + 0.9), HALF_GATE, HALF_GATE + 0.9);

    // Crystal grown on the fins: its faces follow the planes of the silicon.
    for (const x of FINS) {
      const shape = new Shape();
      const outline: [number, number][] = [[0.95, 0.3], [2.75, 3.6], [2.75, 4.6], [1.1, 9.0], [0, 9.5]];
      outline.forEach(([px, y], i) => (i ? shape.lineTo(x + px, y) : shape.moveTo(x + px, y)));
      [...outline].reverse().slice(1).forEach(([px, y]) => shape.lineTo(x - px, y));
      shape.closePath();
      a.extrude(m.epitaxy, shape, -7, 7.6, 0.12);
      if (x > CUT) continue;
      const [from, to] = [HALF_GATE + 0.95, LENGTH - 0.9];
      a.extrude(m.epitaxy, shape, (from + to) / 2, to - from, 0.12);
    }
    // Contact shared by the three drains.
    a.box(m.tungsten, 0, 8.2, -7.2, 2 * EDGE - 3, 6, 3.6, 0.15);
    this.scene.add(a.build({ illustrative: true }));
    this.scene.add(...glass([-EDGE, EDGE], [0.05, TOP + 2.4], [-LENGTH, -HALF_GATE - 0.95]));
    const table = new Mesh(new PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.5 }));
    table.position.y = FLOOR - 0.02;
    table.receiveShadow = true;
    this.scene.add(table);
    this.scene.traverse((object) => (object.userData.illustrative = true));

    const name = (text: string, x: number, y: number, z: number, side: Name['side'], priority = 1) => this.names.push({ text, at: new Vector3(x, y, z), side, priority });
    name('Espaciador de nitruro', -EDGE + 1.4, 11.4, HALF_GATE + 0.92, 'left');
    name('Fuente n⁺ (epitaxial)', FINS[0]! - 1.6, 5.4, LENGTH - 0.85, 'left');
    name('Aleta de silicio', FINS[0]! + 0.2, -1.6, LENGTH + 0.02, 'left');
    name('Aislante (STI)', FINS[0]! - 2.8, -3.4, LENGTH, 'left', 2);
    name('Sustrato', FINS[0]!, -7.4, LENGTH, 'left', 2);
    name('Contacto de los drenadores', 9, 13.6, -6, 'right', 2);
    name('Puerta: relleno de wolframio', 11.6, 10.6, 0.02, 'right', 2);
    name('Puerta: metal de ajuste', FINS[2]! + 1.6, 7, 0.02, 'right', 2);
    name('Dieléctrico de alta κ', FINS[2]! + 1.15, 5.4, 0.02, 'right');
    name('Óxido fino', FINS[2]! + 0.95, 3.6, 0.02, 'right', 2);
    name('Canal: la puerta lo rodea por tres lados', FINS[2]!, 2.2, 0.02, 'right');
  }

  dispose(): void {
    disposeAll(this.scene, [...Object.values(this.own), this.ink]);
  }
}
