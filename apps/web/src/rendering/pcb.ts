import { CanvasTexture, MeshPhysicalMaterial, SRGBColorSpace, type Texture } from 'three';
import type { Steps } from './assembly';

/** Side of the board, in cm: the micro-ATX format. */
export const BOARD = 24.4;
const SIZE = 4096;

export interface Area {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface Footprint extends Area {
  name?: string;
  /** Stands above lower parts: a heat sink over its power stages. */
  over?: boolean;
  /** Without a drawn frame, for example under a connector. */
  bare?: boolean;
}

export interface Pad extends Area {
  /** Round, with a drill of this radius. */
  drill?: number;
  /** So close to others that there is no room for a ring around it. */
  tight?: boolean;
}

type Point = [number, number];

export interface Trace {
  path: Point[];
  width: number;
}

/** Repeatable numbers: the board is always the same. */
export function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Traces turn 45 degrees, never 90. `first` is the share of the straight
 * part that goes before the turn. */
function route([ax, az]: Point, [bx, bz]: Point, vertical: boolean, first = 0.5): Point[] {
  const [dx, dz] = [bx - ax, bz - az];
  const diagonal = Math.min(Math.abs(dx), Math.abs(dz));
  const [sx, sz] = [Math.sign(dx) * diagonal, Math.sign(dz) * diagonal];
  if (vertical) {
    const straight = (dz - sz) * first;
    return [[ax, az], [ax, az + straight], [ax + sx, az + straight + sz], [bx, bz]];
  }
  const straight = (dx - sx) * first;
  return [[ax, az], [ax + straight, az], [ax + straight + sx, az + sz], [bx, bz]];
}

/** A group of parallel traces that keeps its order when it turns. */
function bundle(from: Point, to: Point, count: number, pitch: number, width: number, vertical: boolean, first = 0.5): Trace[] {
  const lean = Math.sign(to[0] - from[0]) * Math.sign(to[1] - from[1]);
  return Array.from({ length: count }, (_, i) => {
    const shift = (i - (count - 1) / 2) * pitch;
    const at = ([x, z]: Point): Point => (vertical ? [x + shift, z] : [x, z + shift]);
    // Each one turns a little later, so that the gap stays the same.
    const span = vertical ? Math.abs(to[1] - from[1]) - Math.abs(to[0] - from[0]) : Math.abs(to[0] - from[0]) - Math.abs(to[1] - from[1]);
    const delay = span > 0 ? (-lean * shift * 0.414) / span : 0;
    return { path: route(at(from), at(to), vertical, Math.min(0.95, Math.max(0.05, first + delay))), width };
  });
}

/** Trace with the folds that make all those of a bus equally long. */
function folded(x: number, from: number, to: number, height: number, width: number): Trace {
  const path: Point[] = [[x, from]];
  const step = 0.11;
  let side = 1;
  for (let z = from + 0.3; z < to - 0.3; z += step * 2) {
    path.push([x, z], [x + side * height, z + step * 0.35], [x + side * height, z + step * 1.3], [x, z + step * 1.65]);
    side = 1;
  }
  path.push([x, to]);
  return { path, width };
}

export interface Title {
  text: string;
  x: number;
  /** Line on which the letters stand. */
  z: number;
  size: number;
  bold?: boolean;
}

/** Surface that some letters take, for others to leave it free. */
export const inked = ({ text, x, z, size }: Title): Area => {
  const w = text.length * size * 0.62;
  return { x: x + w / 2, z: z - size * 0.36, w, d: size * 0.95 };
};

const touch = (a: Area, b: Area, gap = 0) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + gap;

/** Names of the parts, each beside its own and where nothing covers it. */
export function titles(footprints: Footprint[], taken: Area[]): Title[] {
  const placed: Title[] = [];
  for (const part of footprints) {
    const { x, z, w, d, name } = part;
    if (!name) continue;
    const size = 0.17;
    const wide = name.length * size * 0.62;
    const [left, right] = [x - w / 2, x + w / 2];
    const spots = [[left - 0.08, z + d / 2 + 0.31], [left - 0.08, z - d / 2 - 0.17], [right - wide, z + d / 2 + 0.31], [right - wide, z - d / 2 - 0.17], [right + 0.17, z + 0.06], [left - wide - 0.17, z + 0.06]] as const;
    const free = spots
      .map(([at, base]): Title => ({ text: name, x: at, z: base, size }))
      .find((title) => {
        const area = inked(title);
        const outside = Math.max(Math.abs(area.x) + area.w / 2, Math.abs(area.z) + area.d / 2) > BOARD / 2 - 0.1;
        return !outside && ![...footprints.filter((other) => other !== part), ...taken, ...placed.map(inked)].some((other) => touch(area, other, 0.03));
      });
    if (free) placed.push(free);
  }
  return placed;
}

interface Drawing {
  footprints: Footprint[];
  pads: Pad[];
  /** Copper drawn over the area of the buses. */
  stubs: Trace[];
  /** Copper of the real buses, which is drawn apart. */
  keepOut: Area[];
  texts: Title[];
}

const within = (x: number, z: number, areas: Area[], margin: number) =>
  areas.some((a) => Math.abs(x - a.x) < a.w / 2 + margin && Math.abs(z - a.z) < a.d / 2 + margin);

/** Copper of the upper layer. No line touches another one. */
export function* layOut(
  { pads, keepOut, texts }: Pick<Drawing, 'pads' | 'keepOut' | 'texts'>,
  next: () => number,
): Steps<{ traces: Trace[]; vias: [number, number, number][]; clear(trace: Trace, owner: number, gap: number): boolean }> {
  const traces: Trace[] = [
    // From the processor to the slots, the storage and the display.
    ...bundle([-2.3, -0.1], [-4.6, 5.75], 16, 0.11, 0.05, true, 0.25),
    ...bundle([0.1, -0.1], [-1.4, 5.75], 18, 0.1, 0.046, true, 0.3),
    ...bundle([2.0, -0.1], [2.75, 3.0], 10, 0.1, 0.046, true, 0.4),
    ...bundle([2.55, 5.5], [4.9, 7.2], 14, 0.1, 0.046, false, 0.3),
    ...bundle([-0.6, 9.4], [4.8, 10.6], 8, 0.12, 0.05, false, 0.4),
    ...bundle([-5.3, 8.3], [-4.1, 8.5], 9, 0.13, 0.05, false),
    // From the chipset to the disks, the connectors and the lower edge.
    ...bundle([9.05, 7.6], [10.5, 8.2], 8, 0.11, 0.05, false),
    ...bundle([9.05, 9.6], [10.5, 10.1], 8, 0.11, 0.05, false),
    ...bundle([5.6, 10.85], [2.4, 11.9], 12, 0.1, 0.046, false, 0.15),
    ...bundle([8.0, 5.75], [11.0, 2.9], 10, 0.11, 0.046, true, 0.2),
    // Rear connectors, in differential pairs.
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => bundle([-10.1, -8.9 + i * 0.3], [-7.65, -7.1 + i * 0.26], 2, 0.075, 0.042, false, 0.3 + i * 0.012)),
    ...[0, 1, 2, 3, 4, 5].flatMap((i) => bundle([-10.1, 1.9 + i * 0.24], [-6.4, 0.5 + i * 0.22], 2, 0.075, 0.042, false, 0.24 + i * 0.012)),
    ...[0, 1, 2, 3].flatMap((i) => bundle([-8.4, 3.2 + i * 0.26], [-6.2, 3.3 + i * 0.26], 2, 0.075, 0.042, false, 0.3)),
    // Controller of the regulator, to its power stages.
    ...bundle([-4.5, -9.6], [-3.55, -9.5], 6, 0.075, 0.03, false),
    ...bundle([-4.95, -9.2], [-5.75, -7.1], 6, 0.075, 0.03, true),
    // Power, much wider.
    ...bundle([-6, -11.0], [3.4, -11.05], 2, 0.3, 0.24, false),
    ...bundle([-8.05, -10.9], [-7.9, 0.9], 2, 0.3, 0.22, true),
    ...bundle([10.75, -9.6], [10.8, 0.2], 2, 0.24, 0.16, true),
    ...bundle([5.4, 4.2], [9.6, 4.25], 2, 0.24, 0.16, false),
  ];
  for (let i = 0; i < 16; i++) traces.push(folded(2.95 + i * 0.17, -0.95, 0.1 + (i % 4) * 0.34, 0.06, 0.04));
  // Memory: long lines below the slots, folded between them.
  for (let i = 0; i < 4; i++) traces.push(folded(6.55 + i * 0.94, -10.3, 3.4, 0.1, 0.044));
  const vias: [number, number, number][] = [];
  // Copper of one layer never crosses: each line is checked against those that
  // are already near, and the ones that do not fit are left out.
  const lettering = texts.map(inked);
  const near = new Map<number, { a: Point; b: Point; half: number; owner: number }[]>();
  const cells = function* (a: Point, b: Point, margin: number) {
    const cell = (value: number) => Math.floor(value + BOARD / 2);
    for (let i = cell(Math.min(a[0], b[0]) - margin); i <= cell(Math.max(a[0], b[0]) + margin); i++) {
      for (let j = cell(Math.min(a[1], b[1]) - margin); j <= cell(Math.max(a[1], b[1]) + margin); j++) yield i * 64 + j;
    }
  };
  const clear = ({ path, width }: Trace, owner: number, gap: number) =>
    path.every((b, i) => {
      if (i === 0) return true;
      const a = path[i - 1]!;
      for (const cell of cells(a, b, 0.4)) {
        for (const other of near.get(cell) ?? []) {
          if (other.owner !== owner && apart(a, b, other.a, other.b) < other.half + width / 2 + gap) return false;
        }
      }
      return true;
    });
  const occupy = ({ path, width }: Trace, owner: number) =>
    path.forEach((b, i) => {
      if (i === 0) return;
      const a = path[i - 1]!;
      for (const cell of cells(a, b, width / 2)) {
        if (!near.has(cell)) near.set(cell, []);
        near.get(cell)!.push({ a, b, half: width / 2, owner });
      }
    });
  const wanted = traces.splice(0);
  for (const trace of wanted) {
    if (!clear(trace, -1, 0.02)) continue;
    traces.push(trace);
    occupy(trace, traces.length);
  }
  yield;
  // Each pad takes its place too, as a short and wide line.
  const own = (index: number) => 100000 + index;
  pads.forEach(({ x, z, w, d }, index) => {
    const [half, reach] = [Math.min(w, d) / 2, Math.abs(w - d) / 2];
    const [a, b]: [Point, Point] = w > d ? [[x - reach, z], [x + reach, z]] : [[x, z - reach], [x, z + reach]];
    occupy({ path: [a, b], width: half * 2 }, own(index));
  });
  const lay = (trace: Trace, owner: number): boolean => {
    const end = trace.path.at(-1)!;
    const [x, z] = end;
    if (Math.max(Math.abs(x), Math.abs(z)) > BOARD / 2 - 0.4 || trace.path.some(([px2, pz]) => within(px2, pz, keepOut, 0.1)) || within(x, z, lettering, 0.05)) return false;
    if (!clear(trace, owner, 0.025) || !clear({ path: [end, end], width: 0.1 }, owner, 0.025)) return false;
    traces.push(trace);
    occupy(trace, owner);
    occupy({ path: [end, end], width: 0.1 }, owner);
    vias.push([x, z, 0.05]);
    return true;
  };
  // From most of the pads a line leaves to a via, which takes it to other layers.
  for (let i = 0; i < pads.length; i++) {
    const { x, z, w, d, drill } = pads[i]!;
    if (i % 60 === 0) yield;
    if (drill || Math.min(w, d) > 0.3) continue;
    for (let attempt = 0; attempt < 7; attempt++) {
      const [angle, length] = [next() * 2 * Math.PI, attempt < 3 ? 0.35 + next() * 1.5 : 0.18 + next() * 0.3];
      const end: Point = [x + Math.cos(angle) * length, z + Math.sin(angle) * length];
      if (lay({ path: route([x, z], end, next() > 0.5, next()), width: Math.min(0.05, Math.min(w, d) * 0.6) }, own(i))) break;
    }
  }
  // And some go from one via to another.
  for (let i = 0; i < 1100; i++) {
    if (i % 60 === 0) yield;
    const start: Point = [(next() - 0.5) * (BOARD - 1), (next() - 0.5) * (BOARD - 1)];
    const long = next() < 0.4 ? 2.4 : 1;
    const end: Point = [start[0] + (next() - 0.5) * 2 * long, start[1] + (next() - 0.5) * 2 * long];
    const owner = 200000 + i;
    if (within(...start, keepOut, 0.1) || within(...start, lettering, 0.05) || !clear({ path: [start, start], width: 0.1 }, owner, 0.025)) continue;
    if (!lay({ path: route(start, end, next() > 0.5, next()), width: 0.028 }, owner)) continue;
    occupy({ path: [start, start], width: 0.1 }, owner);
    vias.push([start[0], start[1], 0.05]);
  }
  return { traces, vias, clear };
}

/** One image with everything: red is the height of the copper, green the
 * silkscreen and blue the bare metal. The colours are given by the material. */
function* paint({ footprints, pads, stubs, keepOut, texts }: Drawing, size: number): Steps<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const S = size / BOARD;
  const px = (value: number) => (value + BOARD / 2) * S;
  const next = random(11);

  const [LAMINATE, POUR, TRACE] = ['#480000', '#8c0000', '#c80000'];
  context.fillStyle = LAMINATE;
  context.fillRect(0, 0, size, size);
  // Ground plane over the whole board, except at the edge.
  context.fillStyle = POUR;
  context.beginPath();
  context.roundRect(px(-12.12), px(-12.12), 24.24 * S, 24.24 * S, 0.25 * S);
  context.fill();

  const { traces, vias, clear } = yield* layOut({ pads, keepOut, texts }, next);
  const lettering = texts.map(inked);
  const stroke = ({ path, width }: Trace, extra: number, style: string) => {
    context.strokeStyle = style;
    context.lineWidth = (width + extra) * S;
    context.beginPath();
    path.forEach(([x, z], index) => (index ? context.lineTo(px(x), px(z)) : context.moveTo(px(x), px(z))));
    context.stroke();
  };
  context.lineJoin = context.lineCap = 'round';
  for (const trace of traces) stroke(trace, 0.05, LAMINATE);
  yield;
  for (const { x, z, w, d } of keepOut) {
    context.fillStyle = LAMINATE;
    context.fillRect(px(x - w / 2), px(z - d / 2), w * S, d * S);
  }
  for (const trace of traces) stroke(trace, 0, TRACE);
  for (const trace of stubs) stroke(trace, 0, TRACE);

  const disc = (x: number, z: number, radius: number, style: string) => {
    context.fillStyle = style;
    context.beginPath();
    context.arc(px(x), px(z), radius * S, 0, 7);
    context.fill();
  };
  yield;
  // Vias that sew the planes together.
  for (let i = 0; i < 1764; i++) {
    const row = Math.floor(i / 42);
    const [x, z] = [-11.7 + (i % 42) * 0.56 + (row % 2) * 0.28, -11.7 + row * 0.56];
    if (i % 60 === 0) yield;
    if (within(x, z, keepOut, 0.12) || within(x, z, lettering, 0.05) || !clear({ path: [[x, z], [x, z]], width: 0.07 }, -1, 0.03)) continue;
    vias.push([x, z, 0.034]);
  }
  for (const [x, z, radius] of vias) {
    // Most are covered by the mask: only their relief is visible.
    const bare = next() < 0.35;
    disc(x, z, radius, bare ? '#b400ff' : '#d20000');
    disc(x, z, radius * 0.45, bare ? '#000000' : '#5a0000');
  }

  yield;
  // Silkscreen before the pads, which are never printed.
  context.strokeStyle = context.fillStyle = '#90ff00';
  const letters = (text: string, x: number, z: number, height: number, bold = false) => {
    context.font = `${bold ? 700 : 500} ${height * S}px "Segoe UI", Arial, sans-serif`;
    context.fillText(text, px(x), px(z));
  };
  context.lineWidth = 0.022 * S;
  for (const { x, z, w, d, bare } of footprints) {
    if (!bare) {
      const [l, r, t, b] = [px(x - w / 2 - 0.09), px(x + w / 2 + 0.09), px(z - d / 2 - 0.09), px(z + d / 2 + 0.09)];
      const c = Math.min(w, d) * 0.3 * S;
      // Only the corners, as in most boards.
      context.beginPath();
      for (const [cx, cy, sx, sy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]] as const) {
        context.moveTo(cx + sx * c, cy);
        context.lineTo(cx, cy);
        context.lineTo(cx, cy + sy * c);
      }
      context.stroke();
      if (w > 0.6) disc(x - w / 2 - 0.17, z - d / 2 - 0.17, 0.04, '#90ff00');
    }
  }
  for (const { text, x, z, size: height, bold } of texts) letters(text, x, z, height, bold);

  yield;
  for (const { x, z, w, d, drill, tight } of pads) {
    if (drill) {
      if (!tight) disc(x, z, w / 2 + 0.03, LAMINATE);
      disc(x, z, w / 2, '#b400ff');
      disc(x, z, drill, '#000000');
      continue;
    }
    context.fillStyle = LAMINATE;
    context.fillRect(px(x - w / 2 - 0.02), px(z - d / 2 - 0.02), (w + 0.04) * S, (d + 0.04) * S);
    context.fillStyle = '#b400ff';
    context.fillRect(px(x - w / 2), px(z - d / 2), w * S, d * S);
  }
  return canvas;
}

/** Distance to a segment. Far away the exact value does not matter. */
function distance(p: Point, a: Point, b: Point): number {
  const x = p[0];
  const z = p[1];
  if ((x < a[0] - 1 && x < b[0] - 1) || (x > a[0] + 1 && x > b[0] + 1)) return 1;
  if ((z < a[1] - 1 && z < b[1] - 1) || (z > a[1] + 1 && z > b[1] + 1)) return 1;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

/** Distance between two segments: none if they cross. */
export function apart(a: Point, b: Point, c: Point, d: Point): number {
  const turn = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return 0;
  return Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b));
}

/** Surface of the board. Without a canvas, as in the unit tests, it is plain. */
export function* boardMaterial(drawing: Drawing): Steps<MeshPhysicalMaterial> {
  const material = new MeshPhysicalMaterial({ color: 0x0b0b0c, roughness: 0.55, specularIntensity: 0.16, clearcoat: 0.04, clearcoatRoughness: 0.35 });
  if (typeof document === 'undefined') return material;
  const small = window.matchMedia('(max-width: 700px)').matches;
  const canvas = yield* paint(drawing, small ? SIZE / 2 : SIZE);
  if (!canvas) return material;
  const layers = new CanvasTexture(canvas);
  layers.anisotropy = 8;
  material.color.set(0xffffff);
  material.map = layers;
  material.bumpMap = layers;
  material.bumpScale = 1.6;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `vec3 layer = texture2D(map, vMapUv).rgb;
        // Sharp edges however close the camera is.
        vec2 texel = fwidth(vMapUv) * ${SIZE}.0;
        float soft = clamp(max(texel.x, texel.y), 0.35, 1.0) * 0.5;
        float metalAt = smoothstep(0.5 - soft, 0.5 + soft, layer.b);
        float ink = smoothstep(0.5 - soft, 0.5 + soft, layer.g) * (1.0 - metalAt);
        float copper = smoothstep(0.28, 0.78, layer.r);
        float drill = 1.0 - smoothstep(0.06, 0.2, layer.r);
        // Weave of the glass fibre, visible where there is no copper.
        vec2 thread = vMapUv * 24.4 * 22.0;
        float weave = 0.5 + 0.5 * sin(thread.x * 6.2832) * sin(thread.y * 6.2832);
        weave = mix(0.5, weave, clamp(1.4 - fwidth(thread.x) * 2.0, 0.0, 1.0));
        vec3 mask = mix(vec3(0.0035, 0.0033, 0.0032) * (0.8 + 0.5 * weave), vec3(0.0066, 0.0064, 0.0062), smoothstep(0.28, 0.55, layer.r));
        mask = mix(mask, vec3(0.0200, 0.0186, 0.0174), smoothstep(0.58, 0.76, layer.r));
        diffuseColor.rgb = mix(mask, vec3(0.66, 0.67, 0.67), ink);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.76, 0.70), metalAt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004), drill);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(mix(0.6, 0.46, copper), 0.75, ink), 0.3, metalAt); roughnessFactor = mix(roughnessFactor, 1.0, drill);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(metalAt, 0.0) * (1.0 - drill);')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - metalAt) * (1.0 - ink) * (1.0 - drill);',
      );
  };
  material.customProgramCacheKey = () => 'pcb';
  return material;
}

/** Drawing on a part, as a transparent image. */
export function drawn(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
