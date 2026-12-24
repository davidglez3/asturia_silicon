import { Vector3, type PerspectiveCamera } from 'three';

/** Text next to a point of the scene. */
export interface Label {
  readonly element: HTMLElement;
  readonly at: Vector3;
  /** Column on that side of the view; without it, just above the point. */
  side: 'left' | 'right' | null;
  /** The lowest go first when they do not all fit. */
  priority: number;
  visible: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GAP = 6;
const MARGIN = 12;
/** Narrower than this, callouts are numbers with a key under the drawing. */
const COMPACT = 620;
/** The functional view has more names than fit between its blocks. */
const CROWDED = 1040;
/** Where a number can go when others are too close. */
const NEARBY = [[0, 0], [24, 0], [-24, 0], [0, 23], [0, -23], [48, 0], [-48, 0], [24, 23], [-24, 23]] as const;
const projected = new Vector3();

const overlap = (a: Box, b: Box, gap = GAP) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + 2 && b.y < a.y + a.h + 2;

/** Labels that do not cover each other, joined to their point by a line. */
export class Labels {
  readonly root = document.createElement('div');
  private readonly lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly items: Label[] = [];
  private readonly sizes = new Map<HTMLElement, { text: string; w: number; h: number }>();

  /** Names of the numbered callouts, in order, each time they change. */
  constructor(private readonly key: HTMLElement | null = null) {
    this.root.className = 'labels3d';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.append(this.lines);
  }

  add(text: string, at: Vector3, options: Partial<Pick<Label, 'side' | 'priority'>> & { className?: string } = {}): Label {
    const element = document.createElement('span');
    element.textContent = text;
    if (options.className) element.className = options.className;
    this.root.append(element);
    const label: Label = { element, at, side: options.side ?? null, priority: options.priority ?? 1, visible: true };
    this.items.push(label);
    return label;
  }

  layout(camera: PerspectiveCamera, width: number, height: number, covered: Box[] = []): void {
    const table = this.items.some(({ element, visible }) => visible && element.classList.contains('row'));
    const compact = width < (table ? CROWDED : COMPACT);
    this.root.classList.toggle('compact', compact);
    const placed: Box[] = [...covered];
    const listed: [name: string, value: string][] = [];
    const values: [name: string, value: string][] = [];
    let path = '';
    let dots = '';
    const shown = this.items.flatMap((label) => {
      projected.copy(label.at).project(camera);
      const x = ((projected.x + 1) / 2) * width;
      const y = ((1 - projected.y) / 2) * height;
      const inside = projected.z < 1 && x > 0 && x < width && y > 0 && y < height;
      delete label.element.dataset.number;
      if (!label.visible || !inside) {
        label.element.style.display = 'none';
        return [];
      }
      label.element.style.display = '';
      const { classList } = label.element;
      const held = compact ? label.element.querySelector('b') : null;
      const name = label.element.firstChild?.textContent ?? '';
      if (compact && classList.contains('row')) {
        if (held) values.push([name, held.textContent]);
      } else if (compact && !classList.contains('live') && !classList.contains('title')) {
        listed.push([name, held?.textContent ?? '']);
        label.element.dataset.number = String(listed.length);
      }
      return [{ label, x, y, ...this.measure(label.element) }];
    });
    const put = ({ label, x, y, w, h }: (typeof shown)[number], box: Box) => {
      label.element.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
      placed.push({ ...box, w, h });
      const [cx, cy] = [Math.min(box.x + w, Math.max(box.x, x)), Math.min(box.y + h, Math.max(box.y, y))];
      if (Math.hypot(cx - x, cy - y) < 5) return;
      dots += `M${x - 2} ${y}a2 2 0 1 0 4 0a2 2 0 1 0-4 0`;
      if (!label.side || compact) path += `M${cx} ${cy}L${x} ${y}`;
      else {
        const from = label.side === 'left' ? box.x + w : box.x;
        const middle = box.y + h / 2;
        const elbow = label.side === 'left' ? Math.min(from + 16, x) : Math.max(from - 16, x);
        path += `M${from} ${middle}H${elbow}L${x} ${y}`;
      }
    };

    if (compact) {
      for (const item of shown) {
        if (!item.label.side && !item.label.element.dataset.number) continue;
        const { x, y, w, h } = item;
        const boxes = NEARBY.map(([dx, dy]) => ({ x: x - w / 2 + dx, y: y - h / 2 + dy, w, h }));
        put(item, boxes.find((box) => !placed.some((other) => overlap(box, other, 0))) ?? boxes[0]!);
      }
    }
    this.showKey(listed, values);

    // The rows of a table stay where they are, or none is shown: moved, they
    // would name another row.
    const rows = shown.filter(({ label }) => label.element.classList.contains('row')).sort((a, b) => a.y - b.y);
    const fit = !compact && rows.every((row, i) => i === 0 || row.y - rows[i - 1]!.y >= row.h - 2);
    for (const { label, x, y, w, h } of rows) {
      if (!fit) label.element.style.display = 'none';
      else {
        label.element.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h - 2)}px)`;
        placed.push({ x: x - w / 2, y: y - h - 2, w, h });
      }
    }

    // Columns: in the order of their points, pushed down if they touch.
    for (const side of ['left', 'right'] as const) {
      const column = shown.filter(({ label }) => !compact && label.side === side);
      const beside = covered.filter(({ x, w }) => (side === 'left' ? x < width * 0.3 : x + w > width * 0.7));
      const start = Math.max(MARGIN, ...beside.filter(({ y }) => y < height / 2).map(({ y, h }) => y + h + GAP));
      const stop = Math.min(height - MARGIN, ...beside.filter(({ y }) => y >= height / 2).map(({ y }) => y - GAP));
      const room = Math.floor((stop - start) / 30);
      const kept = column.sort((a, b) => a.label.priority - b.label.priority).slice(0, room);
      for (const { label } of column.slice(room)) label.element.style.display = 'none';
      kept.sort((a, b) => a.y - b.y);
      const tops: number[] = [];
      for (const { y, h } of kept) tops.push(Math.max(y - h / 2, start, (tops.at(-1) ?? -Infinity) + h + GAP));
      let limit = stop;
      for (let i = kept.length - 1; i >= 0; i--) {
        tops[i] = Math.min(tops[i]!, limit - kept[i]!.h);
        limit = tops[i]! - GAP;
      }
      kept.forEach((item, i) => {
        const x = side === 'left' ? MARGIN : width - MARGIN - item.w;
        put(item, { x, y: tops[i]!, w: item.w, h: item.h });
      });
    }

    const free = shown.filter(({ label }) => !label.side && !label.element.classList.contains('row') && !(compact && label.element.dataset.number)).sort((a, b) => a.label.priority - b.label.priority || a.y - b.y);
    for (const item of free) {
      const { x, y, w, h, label } = item;
      const left = Math.min(width - w - 4, Math.max(4, x - w / 2));
      const options = [-h - 4, -h - 22, 10, -h - 40, 28, -h - 58, 46, -h - 76];
      const box = options
        .map((offset) => ({ x: left, y: y + offset, w, h }))
        .find((candidate) => candidate.y > 2 && candidate.y + h < height && !placed.some((other) => overlap(candidate, other)));
      if (box) put(item, box);
      else label.element.style.display = 'none';
    }
    this.lines.innerHTML = `<path class="leader" d="${path}"/><path class="dot" d="${dots}"/>`;
  }

  private showKey(names: [name: string, value: string][], values: [name: string, value: string][]): void {
    const text = [...names.flat(), '', ...values.flat()].join('\n');
    if (!this.key || (this.key.dataset.names ?? '') === text) return;
    this.key.dataset.names = text;
    const item = (className: string) => ([name, value]: [string, string]) => {
      const element = document.createElement('li');
      element.className = className;
      const strong = document.createElement('b');
      strong.textContent = value;
      element.append(...(value ? [`${name} `, strong] : [name]));
      return element;
    };
    this.key.replaceChildren(...names.map(item('')), ...values.map(item('unnumbered')));
  }

  private measure(element: HTMLElement): { w: number; h: number } {
    const text = `${element.textContent}${this.root.classList.contains('compact')}`;
    const known = this.sizes.get(element);
    if (known?.text === text && known.w > 0) return known;
    const size = { text, w: element.offsetWidth, h: element.offsetHeight };
    this.sizes.set(element, size);
    return size;
  }
}
