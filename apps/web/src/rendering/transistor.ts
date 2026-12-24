/** Cross-section of a CMOS cell (`docs/architecture/CMOS.md`). Widths, gate
 * and junctions follow the published rules of the SKY130 process, with
 * the exceptions that the view states. The shape is an illustration; voltages,
 * conduction and currents come from the simulated sample. */
import {
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  BoxGeometry,
  Quaternion,
  Scene,
  Shape,
  ShapeGeometry,
  Vector3,
  Vector4,
  type BufferGeometry,
} from 'three';
import type { Cell, Sample } from '../lab/model';
import { Assembly } from './assembly';
import { SIGNAL } from './materials';
import { contour, disposeAll, DOPING, glass, sectionMaterials, type Name, type SectionMaterials } from './section';

/** One unit is 0.1 µm. */
const HALF_GATE = 0.75;
const OXIDE = 0.16;
const POLY = 1.8;
const SPACER = 0.62;
const WIDTH = 6.5;
const DEPTH = 9.2;
const FLOOR = -6.4;
const EDGE = 11.2;
/** How far the wafer is still visible at each side. */
const BEYOND = 9;
const CONTACT = { top: 4.6, r: 0.72 };
const METAL = { from: 4.6, to: 5.9 };

/** Current from which it is drawn, in µA. */
const VISIBLE_CURRENT = 0.6;

interface Device {
  /** Index in the cell. */
  transistor: number;
  x: number;
  left: number;
  right: number;
}

/** Position of each transistor of the cells that have a 3D view. */
const LAYOUTS: Record<string, Device[]> = {
  // The drains, in the middle, share the output.
  inverter: [
    { transistor: 1, x: -5.3, left: 0, right: 3 },
    { transistor: 0, x: 5.3, left: 3, right: 1 },
  ],
};

/** Silicon as one body: its colour is the net concentration of impurities at
 * each point, with the junction where both types are equal. It is drawn, not
 * calculated by the engine. */
function siliconMaterial(devices: Device[], cell: Cell): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.25, transparent: true });
  const places = devices.map(({ x, transistor }) => new Vector4(x, cell.transistors[transistor]!.channel === 'N' ? 1 : -1, 0, 0));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.devices = { value: places };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPlace;
        uniform vec4 devices[2];
        float box(vec2 p, vec2 centre, vec2 half_, float r) { vec2 q = abs(p - centre) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        // Concentration, in decades from 0 to 1, that falls outside the implant.
        float implant(float dist, float level, float reach) { float t = max(dist + 0.12, 0.0) / reach; return level * exp(-t * t); }
        // Trench full of oxide: walls slightly inclined.
        float trench(vec2 p, float centre, float half_) { return max(abs(p.x - centre) - half_ - 0.09 * p.y, -p.y - 3.5); }
        float net(vec2 p) {
          float n = 0.0; float pp = 0.17;
          for (int i = 0; i < 2; i++) {
            float x = devices[i].x; float kind = devices[i].y;
            // Well of the opposite type, up to the middle of the cell.
            float well = implant(box(p, vec2(sign(x) * 8.0, 0.0), vec2(8.0, 4.4), 0.9), 0.42, 0.75);
            float strong = 0.0;
            for (int s = -1; s <= 1; s += 2) {
              float side = float(s);
              strong = max(strong, implant(box(p, vec2(x + side * ${(HALF_GATE + SPACER + 1.6).toFixed(2)}, 0.0), vec2(1.72, 0.92), 0.34), 1.0, 0.42));
              strong = max(strong, implant(box(p, vec2(x + side * ${(HALF_GATE + 0.32).toFixed(2)}, 0.0), vec2(0.46, 0.3), 0.14), 0.8, 0.2));
            }
            if (kind > 0.0) { n = max(n, strong); pp = max(pp, well); } else { pp = max(pp, strong); n = max(n, well); }
          }
          return n - pp;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 cutAt = vec2(vPlace.x, min(vPlace.y, -0.02));
        float value = net(cutAt);
        float amount = pow(clamp(abs(value), 0.0, 1.0), 0.8);
        vec3 warm = mix(mix(vec3(0.62, 0.47, 0.36), vec3(0.76, 0.34, 0.13), smoothstep(0.05, 0.55, amount)), vec3(0.72, 0.11, 0.035), smoothstep(0.5, 1.0, amount));
        vec3 cold = mix(mix(vec3(0.33, 0.41, 0.52), vec3(0.14, 0.26, 0.50), smoothstep(0.05, 0.55, amount)), vec3(0.03, 0.12, 0.55), smoothstep(0.5, 1.0, amount));
        vec3 tone = value > 0.0 ? warm : cold;
        // Lines of equal concentration, and the junction.
        float bands = value * 9.0; float bandWidth = max(fwidth(bands), 1e-4);
        float line = 1.0 - smoothstep(0.0, 1.3, abs(fract(bands - 0.5) - 0.5) / bandWidth);
        tone *= 1.0 - 0.2 * line * step(0.06, abs(value));
        float cross_ = abs(value) / max(fwidth(value), 1e-4);
        float hidden = min(trench(cutAt, 0.0, 1.35), trench(vec2(abs(cutAt.x), cutAt.y), ${(EDGE + BEYOND).toFixed(2)}, ${(BEYOND + 1.52).toFixed(2)}));
        // Behind the transistors everything is trench.
        hidden = min(hidden, max(vPlace.z + ${WIDTH.toFixed(2)}, -cutAt.y - 3.5));
        tone = mix(vec3(0.96, 0.95, 0.88), tone, smoothstep(0.6, 1.9, cross_));
        float edgeOf = hidden / max(fwidth(hidden), 1e-4);
        vec3 glassy = vec3(0.36, 0.44, 0.47);
        tone = mix(glassy, tone, smoothstep(-0.7, 0.7, edgeOf));
        tone = mix(vec3(0.75, 0.82, 0.84), tone, smoothstep(0.5, 1.6, abs(edgeOf)));
        // The wafer goes on far below.
        tone *= mix(0.45, 1.0, smoothstep(${FLOOR.toFixed(1)}, -3.6, vPlace.y));
        diffuseColor.rgb = tone;
        diffuseColor.a = (1.0 - smoothstep(${(EDGE + 0.5).toFixed(1)}, ${(EDGE + BEYOND - 0.5).toFixed(1)}, abs(vPlace.x))) * smoothstep(${FLOOR.toFixed(1)}, ${(FLOOR + 1.4).toFixed(1)}, vPlace.y);`,
      );
  };
  material.customProgramCacheKey = () => 'silicon';
  return material;
}

const gateShape = (x: number) => {
  const shape = new Shape();
  const [b, t] = [HALF_GATE, HALF_GATE - 0.05];
  return shape.moveTo(x - b, OXIDE).lineTo(x + b, OXIDE).lineTo(x + t, POLY).lineTo(x - t, POLY).closePath();
};

/** The nitride that keeps the strong implant away from the gate. */
function spacerShape(x: number, side: 1 | -1): Shape {
  const at = (d: number) => x + side * (HALF_GATE + d);
  const shape = new Shape();
  return shape.moveTo(at(0.1), 0.1).lineTo(at(SPACER), 0.1).bezierCurveTo(at(SPACER), 0.95, at(0.46), 1.55, at(0.06), POLY - 0.08).lineTo(at(0.06), 0.1).closePath();
}

function linerShape(x: number, side: 1 | -1): Shape {
  const at = (d: number) => x + side * (HALF_GATE + d);
  const shape = new Shape();
  return shape.moveTo(at(0), 0).lineTo(at(SPACER), 0).lineTo(at(SPACER), 0.1).lineTo(at(0.1), 0.1).lineTo(at(0.05), POLY - 0.06).lineTo(at(-0.04), POLY).closePath();
}

interface Channel {
  device: Device;
  channel: Mesh<BufferGeometry, MeshStandardMaterial>;
  /** Marks along the path of the current. */
  arrows: InstancedMesh;
}

const MARKS = 17;

/** The scene graph. It needs no browser, so tests can examine it. */
export class CellStructure {
  readonly scene = new Scene();
  readonly channels: Channel[] = [];
  /** Metal of each node: it shines with its voltage. */
  readonly metals = new Map<number, MeshStandardMaterial>();
  readonly names: Name[] = [];
  private readonly own: SectionMaterials = sectionMaterials();
  private readonly ink = new LineBasicMaterial({ color: 0x0e1216, transparent: true, opacity: 0.75 });

  constructor(
    readonly cell: Cell,
    id: string,
  ) {
    const devices = LAYOUTS[id]!;
    const m = this.own;
    const body = new BoxGeometry(2 * (EDGE + BEYOND), -FLOOR, DEPTH);
    body.translate(0, FLOOR / 2, -DEPTH / 2);
    const silicon = new Mesh(body, siliconMaterial(devices, cell));
    silicon.castShadow = silicon.receiveShadow = true;
    this.scene.add(silicon);

    const a = new Assembly();
    const slice = (material: SectionMaterials[keyof SectionMaterials], shape: Shape, back = DEPTH - 0.4) => {
      a.extrude(material, shape, -back / 2, back);
      this.scene.add(contour(shape, 0.012, this.ink));
    };
    for (const { x, transistor } of devices) {
      slice(m.oxide, new Shape().moveTo(x - HALF_GATE, 0).lineTo(x + HALF_GATE, 0).lineTo(x + HALF_GATE, OXIDE).lineTo(x - HALF_GATE, OXIDE).closePath());
      slice(m.poly, gateShape(x));
      for (const side of [1, -1] as const) {
        slice(m.liner, linerShape(x, side));
        slice(m.nitride, spacerShape(x, side));
        this.contact(a, x + side * (HALF_GATE + SPACER + 1.3), 0);
      }
      // Contact of the gate, at the back, over the insulator.
      a.cylinder(m.tungsten, x, POLY + 0.3, -7.9, 0.6, CONTACT.top - POLY - 0.3, 0.7, 32);
      this.addChannel({ ...devices.find((item) => item.transistor === transistor)! });
    }
    this.scene.add(a.build({ illustrative: true }));
    this.addMetal(devices);
    this.scene.add(...glass([-EDGE, EDGE], [0.02, METAL.to + 0.9], [-DEPTH, -0.02]));
    this.scene.traverse((object) => {
      if (object.userData.transistor === undefined && object.userData.node === undefined) object.userData.illustrative = true;
    });

    const [left, right] = [devices[0]!.x, devices[1]!.x];
    const off = HALF_GATE + SPACER + 1.3;
    const name = (text: string, x: number, y: number, side: Name['side'], priority = 1) => this.names.push({ text, at: new Vector3(x, y, 0.02), side, priority });
    name('Contacto (wolframio, habitual)', left - off - 0.3, 3.2, 'left', 3);
    name('Espaciador de nitruro', left - HALF_GATE - 0.35, 0.9, 'left', 3);
    name('Puerta de polisilicio', left - 0.3, 1.2, 'left', 1);
    name('Óxido de puerta', left - 0.5, OXIDE / 2, 'left', 1);
    name('Fuente n⁺', left - off - 0.7, -0.55, 'left', 1);
    name('Drenador n⁺', left + off + 0.2, -0.6, 'left', 1);
    name('Unión p-n', left - off - 0.9, -1.22, 'left', 2);
    name('Pozo p', left - 2.4, -3, 'left', 1);
    name('Interconexión de aluminio', right + off + 0.9, 5.3, 'right', 3);
    name('Drenador p⁺', right - off - 0.2, -0.6, 'right', 1);
    name('Fuente p⁺', right + off + 0.5, -0.6, 'right', 1);
    name('Aislante entre transistores (STI)', 0.4, -2.2, 'right', 2);
    name('Pozo n', right + 1.6, -3, 'right', 1);
    name('Sustrato p', right + 1.2, -5.3, 'right', 2);
    for (const { x, transistor } of devices) {
      this.names.push({ text: cell.transistors[transistor]!.channel === 'N' ? 'NMOS' : 'PMOS', at: new Vector3(x, POLY + 0.5, -0.4), side: null, priority: 0, transistor });
    }
  }

  /** Shows an instant of the simulation. */
  update(sample: Sample): void {
    const supply = this.cell.supply / 1e6;
    for (const [node, metal] of this.metals) metal.emissiveIntensity = 0.34 * Math.min(1, Math.max(0, sample.voltages[node]! / supply));
    for (const { device, channel, arrows } of this.channels) {
      const current = sample.currents[device.transistor]!;
      channel.visible = sample.conducting[device.transistor]!;
      arrows.visible = Math.abs(current) > VISIBLE_CURRENT;
      if (!arrows.visible) continue;
      // Positive from the first end to the second.
      const start = this.cell.transistors[device.transistor]!.ends[current > 0 ? 0 : 1];
      this.placeArrows(arrows, device, start === device.left ? 1 : -1, 0.55 + 0.6 * Math.min(1, Math.abs(current) / 110));
    }
  }

  dispose(): void {
    for (const { arrows } of this.channels) arrows.dispose();
    disposeAll(this.scene, [...Object.values(this.own), this.ink]);
  }

  /** Down one contact, through the channel and up the other. `way` is 1 from
   * left to right. */
  private placeArrows(arrows: InstancedMesh, { x }: Device, way: 1 | -1, size: number): void {
    const reach = HALF_GATE + SPACER + 1.3;
    const [top, low, r] = [4.2, -0.09, 0.9];
    const straight = top - low - r;
    const corner = (Math.PI / 2) * r;
    const flat = 2 * (reach - r);
    const total = 2 * (straight + corner) + flat;
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const axis = new Vector3(0, 0, 1);
    for (let i = 0; i < MARKS; i++) {
      let s = ((i + 0.5) / MARKS) * total;
      let [px, py, angle] = [0, 0, 0];
      if (s < straight) [px, py, angle] = [-reach, top - s, -Math.PI / 2];
      else if ((s -= straight) < corner) {
        const t = s / r;
        [px, py, angle] = [-reach + r - r * Math.cos(t), low + r - r * Math.sin(t), t - Math.PI / 2];
      } else if ((s -= corner) < flat) [px, py, angle] = [-reach + r + s, low, 0];
      else if ((s -= flat) < corner) {
        const t = s / r;
        [px, py, angle] = [reach - r + r * Math.sin(t), low + r - r * Math.cos(t), t];
      } else [px, py, angle] = [reach, low + r + s - corner, Math.PI / 2];
      // Inside the thin channel, smaller.
      const scale = Math.abs(px) < HALF_GATE + 0.45 ? size * 0.42 : size;
      turn.setFromAxisAngle(axis, way === 1 ? angle : Math.PI - angle);
      arrows.setMatrixAt(i, matrix.compose(new Vector3(x + way * px, py, 0.05), turn, new Vector3(scale, scale, 1)));
    }
    arrows.userData.way = way;
    arrows.instanceMatrix.needsUpdate = true;
  }

  private addChannel(device: Device): void {
    const { channel: kind } = this.cell.transistors[device.transistor]!;
    const color = DOPING[kind === 'N' ? 'n' : 'p'].channel;
    const material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.1, roughness: 0.5 });
    const geometry = new BoxGeometry(2 * HALF_GATE - 0.1, 0.17, WIDTH - 0.02);
    const channel = new Mesh<BufferGeometry, MeshStandardMaterial>(geometry, material);
    channel.position.set(device.x, -0.088, -WIDTH / 2 + 0.02);
    channel.visible = false;
    channel.userData.transistor = device.transistor;

    const chevron = new Shape().moveTo(0.24, 0).lineTo(-0.08, 0.25).lineTo(-0.2, 0.25).lineTo(0.06, 0).lineTo(-0.2, -0.25).lineTo(-0.08, -0.25).closePath();
    const arrows = new InstancedMesh(new ShapeGeometry(chevron), new MeshBasicMaterial({ color: SIGNAL.light }), MARKS);
    arrows.instanceMatrix.setUsage(DynamicDrawUsage);
    arrows.frustumCulled = false;
    arrows.visible = false;
    arrows.userData.transistor = device.transistor;
    this.scene.add(channel, arrows);
    this.channels.push({ device, channel, arrows });
  }

  /** Column of contacts; the first is cut in half by the section. */
  private contact(a: Assembly, x: number, from: number): void {
    const { top, r } = CONTACT;
    const [h, low] = [top - from, r * 0.86];
    const half = new CylinderGeometry(r, low, h, 28, 1, false, Math.PI / 2, Math.PI);
    a.add(this.own.tungsten, half, x, from + h / 2, -0.01);
    for (const z of [-2.7, -5.1]) a.cylinder(this.own.tungsten, x, from, z, low, h, r, 32);
    const face = (material: SectionMaterials[keyof SectionMaterials], inset: number, z: number) => {
      const shape = new Shape().moveTo(x - low + inset, from + inset).lineTo(x + low - inset, from + inset).lineTo(x + r - inset, top).lineTo(x - r + inset, top).closePath();
      a.add(material, new ShapeGeometry(shape), 0, 0, z);
      return shape;
    };
    // Barrier that surrounds the tungsten.
    this.scene.add(contour(face(this.own.barrier, 0, -0.004), 0.012, this.ink));
    face(this.own.tungsten, 0.11, 0.004);
  }

  /** First metal layer: supply, ground, input and output. */
  private addMetal(devices: Device[]): void {
    const off = HALF_GATE + SPACER + 1.3;
    const [n, p] = [devices[0]!, devices[1]!];
    const line = (node: number, boxes: [x: number, z: number, w: number, d: number][]) => {
      const material = new MeshStandardMaterial({ color: 0xc3c8cd, metalness: 1, roughness: 0.3, emissive: 0xff9a45, emissiveIntensity: 0 });
      this.metals.set(node, material);
      const a = new Assembly();
      for (const [x, z, w, d] of boxes) a.box(material, x, METAL.from, z, w, METAL.to - METAL.from, d, 0.06);
      this.scene.add(a.build({ node }));
    };
    line(0, [[n.x - off, -3.05, 2.1, 6.1]]);
    line(1, [[p.x + off, -3.05, 2.1, 6.1]]);
    line(3, [[(n.x + p.x) / 2, -1.2, p.x - n.x - 2 * off + 2.1, 2.4], [n.x + off, -4.1, 2.1, 4], [p.x - off, -4.1, 2.1, 4]]);
    line(2, [[0, -7.9, p.x - n.x + 2.4, 1.9]]);
    const label = (text: string, node: number, x: number, z: number) =>
      this.names.push({ text, at: new Vector3(x, METAL.to, z), side: null, priority: 0, node });
    label('GND', 0, n.x - off, -2.4);
    label('VDD', 1, p.x + off, -2.4);
    label('Y', 3, 0, -1.2);
    label('A', 2, 0, -7.9);
  }
}
