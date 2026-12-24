/** Physical look of a chip. It is an illustration based on photographs of real
 * dies and on the layer heights published for the SKY130 process; it does not
 * reproduce any processor, nor where this one would have its parts. */
import {
  BufferGeometry,
  CanvasTexture,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { Assembly, rounded, type Steps } from './assembly';
import { CPU, SURFACE } from './hardware';
import type { Materials } from './materials';
import { random } from './pcb';

export const DIE = { x: CPU.x, z: CPU.z, w: 2.35, d: 1.75, top: SURFACE + 0.085 };
/** Enlarged sample of the layers, beside the die. */
export const SAMPLE = { x: CPU.x + 3.75, z: CPU.z - 0.3, y: SURFACE + 0.25, side: 1.9 };

/** Names of what is visible, for the labels. */
export const DIE_NAMES: { text: string; at: Vector3; side: 'left' | 'right' }[] = [
  { text: 'Matrices de memoria (SRAM)', at: spot(-0.78, -0.45), side: 'left' },
  { text: 'Lógica de celdas estándar', at: spot(0.05, 0.38), side: 'left' },
  { text: 'Anillo de entrada y salida', at: spot(-1.1, 0.6), side: 'left' },
  { text: 'Cara activa: en el encapsulado va boca abajo', at: spot(-0.3, 0.86), side: 'left' },
  { text: 'Zona analógica', at: spot(0.86, 0.56), side: 'left' },
];

function spot(x: number, z: number): Vector3 {
  return new Vector3(DIE.x + x, DIE.top, DIE.z + z);
}

/** Points per cm; fewer on small screens, which could not show them. */
const PX = typeof window !== 'undefined' && window.innerWidth < 860 ? 800 : 1500;

type Rect = [x: number, y: number, w: number, h: number];

/** Memory blocks, analogue corner and logic, in cm from the corner. */
const MEMORY: Rect[] = [
  [0.14, 0.14, 0.56, 0.52], [0.74, 0.14, 0.56, 0.52], [0.14, 0.7, 0.56, 0.3], [0.74, 0.7, 0.3, 0.3],
  [1.86, 0.14, 0.34, 0.24], [1.86, 0.42, 0.34, 0.24], [0.16, 1.32, 0.3, 0.26],
];
const ANALOGUE: Rect = [1.78, 1.2, 0.42, 0.4];

function* surface(): Steps<{ colour: CanvasTexture; film: CanvasTexture; relief: CanvasTexture } | null> {
  if (typeof document === 'undefined') return null;
  const [width, height] = [Math.round(DIE.w * PX), Math.round(DIE.d * PX)];
  const canvas = (w: number, h: number) => {
    const element = document.createElement('canvas');
    element.width = w;
    element.height = h;
    return element;
  };
  const [colour, relief, film] = [canvas(width, height), canvas(width, height), canvas(470, 350)];
  const [c, r, f] = [colour.getContext('2d'), relief.getContext('2d'), film.getContext('2d')];
  if (!c || !r || !f) return null;
  const next = random(21);
  c.scale(PX, PX);
  r.scale(PX, PX);
  f.scale(200, 200);
  const both = ([x, y, w, h]: Rect, fill: string, grey: number) => {
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
    r.fillStyle = `rgb(0,${grey},0)`;
    r.fillRect(x, y, w, h);
  };
  both([0, 0, DIE.w, DIE.d], '#4b4550', 110);
  f.fillStyle = 'rgb(0,120,0)';
  f.fillRect(0, 0, DIE.w, DIE.d);

  // Sea of cells: rows of different widths, crossed by power lines.
  const logic: Rect = [0.13, 0.13, DIE.w - 0.26, DIE.d - 0.26];
  both(logic, '#4d4352', 100);
  // Groups of cells that were placed together have a different density.
  for (let i = 0; i < 90; i++) {
    const [x, y] = [0.13 + next() * 1.9, 0.13 + next() * 1.35];
    const radius = 0.06 + next() * 0.2;
    const cloud = c.createRadialGradient(x, y, 0, x, y, radius);
    const tone = ['120,84,96', '66,88,104', '110,98,72', '74,62,100', '58,92,86'][Math.floor(next() * 5)]!;
    cloud.addColorStop(0, `rgba(${tone},0.55)`);
    cloud.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = cloud;
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  const palette = ['#8f7380', '#5d6f80', '#3a3446', '#a08d72', '#6b5a78', '#557a78', '#2d2a36'];
  const pitch = 0.0062;
  for (let y = 0.135; y < DIE.d - 0.14; y += pitch) {
    yield;
    for (let x = 0.135; x < DIE.w - 0.14; ) {
      const w = 0.003 + next() * next() * 0.02;
      if (next() < 0.72) {
        c.globalAlpha = 0.35 + next() * 0.5;
        c.fillStyle = palette[Math.floor(next() * palette.length)]!;
        c.fillRect(x, y + 0.0009, w, pitch - 0.0018);
        r.fillStyle = `rgb(0,${70 + Math.floor(next() * 120)},0)`;
        r.fillRect(x, y + 0.0009, w, pitch - 0.0018);
      }
      x += w + 0.0008;
    }
  }
  c.globalAlpha = 1;
  // Power grid in the upper metal.
  for (let x = 0.16; x < DIE.w - 0.15; x += 0.052) both([x, 0.13, 0.007, DIE.d - 0.26], 'rgba(196,170,140,0.6)', 210);
  for (let y = 0.15; y < DIE.d - 0.14; y += 0.074) both([0.13, y, DIE.w - 0.26, 0.0045], 'rgba(190,168,146,0.45)', 200);

  const tint = ([x, y, w, h]: Rect, value: number) => {
    f.fillStyle = `rgb(0,${value},0)`;
    f.fillRect(x, y, w, h);
  };
  for (const [index, block] of MEMORY.entries()) {
    const [x, y, w, h] = block;
    both([x - 0.014, y - 0.014, w + 0.028, h + 0.028], '#2c2836', 60);
    both(block, '#5d5470', 120);
    tint(block, 40 + index * 26);
    // Each block has sub-arrays, with decoders and amplifiers in between.
    const [columns, rows] = [Math.max(2, Math.round(w / 0.14)), Math.max(2, Math.round(h / 0.13))];
    const [cw, ch] = [w / columns, h / rows];
    for (let i = 0; i < columns; i++) {
      yield;
      for (let j = 0; j < rows; j++) {
        const [ax, ay, aw, ah] = [x + i * cw + 0.006, y + j * ch + 0.005, cw - 0.012, ch - 0.016];
        both([ax, ay, aw, ah], ['#776b95', '#6f6690', '#7c7099'][(i + j) % 3]!, 150);
        for (let k = 0; k < aw / 0.0042; k++) both([ax + k * 0.0042, ay, 0.0016, ah], 'rgba(40,32,58,0.62)', 90);
        for (let k = 0; k < ah / 0.0056; k++) both([ax, ay + k * 0.0056, aw, 0.0014], 'rgba(206,180,150,0.4)', 190);
        for (let k = 0; k < aw / 0.0084; k++) both([ax + k * 0.0084, ay + ah + 0.002, 0.005, 0.0065], k % 2 ? '#a98f74' : '#514a63', k % 2 ? 200 : 90);
      }
    }
    for (let i = 1; i < columns; i += 2) both([x + i * cw - 0.005, y, 0.01, h], '#b59a7c', 215);
  }

  // Analogue corner: a coil, large transistors and capacitors.
  both(ANALOGUE, '#33404a', 80);
  tint(ANALOGUE, 215);
  const [ax, ay] = ANALOGUE;
  for (const [context, stroke] of [[c, '#c9ad86'], [r, 'rgb(0,230,0)']] as const) {
    context.strokeStyle = stroke;
    context.lineWidth = 0.0085;
    context.beginPath();
    for (let i = 0; i < 34; i++) {
      const radius = 0.088 - i * 0.0017;
      const angle = (i * Math.PI) / 4 + Math.PI / 8;
      context.lineTo(ax + 0.115 + radius * Math.cos(angle), ay + 0.115 + radius * Math.sin(angle));
    }
    context.stroke();
  }
  for (let i = 0; i < 6; i++) both([ax + 0.235 + (i % 2) * 0.09, ay + 0.02 + Math.floor(i / 2) * 0.07, 0.075, 0.055], '#7d8f8a', 160);
  for (let i = 0; i < 24; i++) both([ax + 0.02 + i * 0.0155, ay + 0.25, 0.009, 0.12], i % 2 ? '#a9977c' : '#56636b', i % 2 ? 210 : 110);

  // Ring of pads and the seal at the edge.
  const pad = (x: number, y: number, along: boolean) => {
    const [w, h] = along ? [0.034, 0.052] : [0.052, 0.034];
    both([x - w / 2 - 0.004, y - h / 2 - 0.004, w + 0.008, h + 0.008], '#2a2730', 50);
    both([x - w / 2, y - h / 2, w, h], '#cdb795', 235);
  };
  for (let i = 0; i < 47; i++) for (const y of [0.075, DIE.d - 0.075]) pad(0.095 + i * 0.047, y, true);
  for (let i = 0; i < 33; i++) for (const x of [0.075, DIE.w - 0.075]) pad(x, 0.135 + i * 0.0463, false);
  for (const [inset, width2] of [[0.012, 0.006], [0.024, 0.0035], [0.032, 0.0035]] as const) {
    for (const [context, stroke] of [[c, '#b09c80'], [r, 'rgb(0,210,0)']] as const) {
      context.strokeStyle = stroke;
      context.lineWidth = width2;
      context.strokeRect(inset, inset, DIE.w - 2 * inset, DIE.d - 2 * inset);
    }
  }
  const texture = (element: HTMLCanvasElement) => {
    const result = new CanvasTexture(element);
    result.anisotropy = 8;
    return result;
  };
  const result = { colour: texture(colour), film: texture(film), relief: texture(relief) };
  result.colour.colorSpace = SRGBColorSpace;
  return result;
}

/** Cut of the metal layers, one step for each: heights in µm of SKY130. */
const LAYERS = [
  // Local wiring, just above the transistors.
  { name: 'Conexión local', from: 0.94, h: 0.1, pitch: 0.34, w: 0.17, alongX: false },
  { name: 'Metal 1', from: 1.38, h: 0.36, pitch: 0.34, w: 0.15, alongX: true },
  { name: 'Metal 2', from: 2.01, h: 0.36, pitch: 0.42, w: 0.18, alongX: false },
  { name: 'Metal 3', from: 2.79, h: 0.845, pitch: 0.8, w: 0.4, alongX: true },
  { name: 'Metal 4', from: 4.02, h: 0.845, pitch: 0.8, w: 0.4, alongX: false },
  { name: 'Metal 5', from: 5.37, h: 1.26, pitch: 3.0, w: 1.6, alongX: true },
];
/** Height of the substrate below the transistors, in µm. */
const BASE = 1.6;
const UM = SAMPLE.side / 11;

const edge = (index: number) => SAMPLE.side * (0.86 - index * 0.135);

/** On the metal of the front or right end of a layer. */
function lastTrack(index: number, y: number): Vector3 {
  const { pitch, alongX } = LAYERS[index]!;
  const { x, z, side } = SAMPLE;
  const depth = edge(index);
  const across = alongX ? depth : side;
  const count = Math.max(1, Math.floor(across / (pitch * UM)));
  const middle = (count - 0.5) * (across / count);
  return alongX ? new Vector3(x + side / 2 - 0.03, y, z - side / 2 + middle) : new Vector3(x - side / 2 + middle, y, z - side / 2 + depth - 0.05);
}

export const SAMPLE_NAMES = [
  ...LAYERS.map(({ name, from, h }, index) => ({
    text: name,
    at: lastTrack(index, SAMPLE.y + (BASE + from + h) * UM),
  })),
  { text: 'Transistores', at: new Vector3(SAMPLE.x + SAMPLE.side * 0.42, SAMPLE.y + (BASE + 0.2) * UM, SAMPLE.z + SAMPLE.side * 0.45) },
  { text: 'Silicio', at: new Vector3(SAMPLE.x + SAMPLE.side / 2, SAMPLE.y + 0.5 * UM, SAMPLE.z + SAMPLE.side * 0.42) },
];

function* sample(own: Record<string, MeshStandardMaterial>): Steps {
  const a = new Assembly();
  const next = random(33);
  const { x, y, z, side } = SAMPLE;
  const [left, back] = [x - side / 2, z - side / 2];
  const at = (height: number) => y + (BASE + height) * UM;
  a.box(own.wafer!, x, y, z, side, BASE * UM, side);

  // Rows of transistors: doped strips crossed by gates.
  const rows = 9;
  const strip = side / rows;
  for (let i = 0; i < rows; i++) {
    const cz = back + (i + 0.5) * strip;
    a.box(i % 2 ? own.holes! : own.electrons!, x, at(-0.12), cz, side + 0.004, 0.125 * UM, strip * 0.56);
  }
  const gates = 24;
  for (let i = 0; i < gates; i++) {
    const cx = left + (i + 0.5) * (side / gates);
    for (let j = 0; j < rows; j += 2) {
      if (next() < 0.12) continue;
      a.box(own.gate!, cx, at(0.01), Math.min(back + (j + 1) * strip, z + side / 2 - strip * 0.95), 0.15 * UM * 1.4, 0.24 * UM, strip * 1.85, 0.004);
      if (next() < 0.7) a.box(own.plug!, cx + side / gates / 2, at(0), back + (j + 0.5) * strip, 0.17 * UM * 1.3, 0.62 * UM, 0.17 * UM * 1.3);
    }
  }

  let below = 0;
  for (const [index, { from, h, pitch, w, alongX }] of LAYERS.entries()) {
    yield;
    const depth = edge(index);
    // Insulator up to the top of the metal, which is polished flush with it.
    const [y0, y1] = [at(below) + (index === 0 ? 0.0 : 0), at(from + h)];
    a.box(own[index % 2 ? 'glassB' : 'glassA']!, x, y0, back + depth / 2, side, y1 - y0, depth);
    below = from + h;
    const [length, across] = alongX ? [side, depth] : [depth, side];
    const count = Math.max(1, Math.floor(across / (pitch * UM)));
    const metal = own[index < 1 ? 'plug' : index < 3 ? 'thin' : 'thick']!;
    for (let i = 0; i < count; i++) {
      const offset = (i + 0.5) * (across / count);
      // Each track is cut into several wires.
      for (let start = 0; start < length - 0.01; ) {
        const piece = index === 5 ? length : Math.min(length - start, side * (0.12 + next() * 0.7));
        const gap = start + piece >= length - 0.001 ? 0 : pitch * UM * 0.6;
        const middle = start + (piece - gap) / 2;
        if (next() < 0.86 || index === 5 || i === count - 1) {
          const [cx, cz] = alongX ? [left + middle, back + offset] : [left + offset, back + middle];
          const l = piece - gap + 0.003;
          a.box(metal, cx, at(from), cz, alongX ? l : w * UM, h * UM + 0.004, alongX ? w * UM : l);
          if (index > 0 && next() < 0.55) a.box(own.plug!, cx, at(from + h), cz, w * UM * 0.6, 0.02, w * UM * 0.6);
        }
        start += piece;
      }
    }
  }
  yield* a.meshes({ component: 'cpu' });
}

/** Silicon on its package, and the enlarged sample of its layers. */
export function* buildDie(m: Materials): Steps {
  const group = new Group();
  const a = new Assembly();
  const { x, z, w, d, top } = DIE;
  const body = new MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.6, roughness: 0.35 });
  a.box(body, x, SURFACE, z, w, top - SURFACE - 0.0015, d);
  // Resin that goes up the edge of the die.
  a.plate(m.epoxy, rounded(w + 0.2, d + 0.2, 0.1, { w: w - 0.002, d: d - 0.002, r: 0.002 }), x, SURFACE, z, 0.035, 0.014);
  group.add(a.build({}));

  const images = yield* surface();
  const face = new MeshPhysicalMaterial({
    color: images ? 0xffffff : 0x5d5470, metalness: 0.72, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.06,
    iridescence: 1, iridescenceIOR: 1.75, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 620,
  });
  if (images) {
    face.map = images.colour;
    face.iridescenceThicknessMap = images.film;
    face.bumpMap = images.relief;
    face.bumpScale = 0.35;
  }
  const plane = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), face);
  plane.position.set(x, top, z);
  plane.receiveShadow = true;
  group.add(plane);

  const metal = (color: number, roughness: number) => new MeshStandardMaterial({ color, metalness: 1, roughness });
  const glass = (color: number) => new MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  yield* sample({
      wafer: glass(0x2b3340),
      electrons: glass(0x9a5a34),
      holes: glass(0x3d5f94),
      gate: new MeshStandardMaterial({ color: 0x7d6a58, roughness: 0.5, metalness: 0.2 }),
      plug: metal(0x9da2a8, 0.35),
      thin: metal(0xe2e5e8, 0.46),
      thick: metal(0xeceef0, 0.42),
      glassA: glass(0x2f363b),
      glassB: glass(0x3d464c),
  });

  // Lines from the place of the sample to its enlargement.
  const { x: sx, y: sy, z: sz, side } = SAMPLE;
  const [px, pz, r] = [x + 0.62, z - 0.05, 0.018];
  const points: Vector3[] = [];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    points.push(new Vector3(px + i * r, top + 0.004, pz + j * r), new Vector3(sx + (i * side) / 2, sy, sz + (j * side) / 2));
    const [k, l] = i === j ? [-i, j] : [i, -j];
    points.push(new Vector3(px + i * r, top + 0.004, pz + j * r), new Vector3(px + k * r, top + 0.004, pz + l * r));
  }
  const lines = new LineSegments(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: 0xe8e4d8, transparent: true, opacity: 0.55 }));
  group.add(lines);
  group.traverse((object) => (object.userData.component = 'cpu'));
  yield group;
}
