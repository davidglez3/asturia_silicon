import { Vector3 } from 'three';
import type { Cell, Sample } from '../lab/model';
import { FinStructure } from './finfet';
import type { Label } from './labels';
import type { Name } from './section';
import { Stage, type Mood } from './stage';
import { CellStructure } from './transistor';

export type Structure = 'planar' | 'finfet';

const MOOD: Mood = {
  background: ['#48525c', '#14181d'],
  exposure: 1.2,
  environment: 0.62,
  key: { from: new Vector3(-0.55, 1, 0.35), intensity: 1.9, size: 0.3 },
  dome: 1.5,
  front: 1.15,
  aperture: 0.0025,
};

const volts = (value: number) => value.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A semiconductor structure on a page. Throws without WebGL2. */
export class StructureView {
  private readonly cell: CellStructure | null;
  private readonly fin: FinStructure | null;
  private readonly stage: Stage;
  private readonly labels: { label: Label; name: Name }[] = [];

  constructor(host: HTMLElement, cell: Cell, id: string, private readonly kind: Structure, onLost: () => void, key: HTMLElement | null = null) {
    this.cell = kind === 'planar' ? new CellStructure(cell, id) : null;
    this.fin = kind === 'finfet' ? new FinStructure() : null;
    const { scene, names } = (this.cell ?? this.fin)!;
    const radius = kind === 'planar' ? 15 : 22;
    this.stage = new Stage(host, scene, {
      label:
        kind === 'planar'
          ? 'Corte en 3D de los transistores del inversor. El esquema contiene los mismos datos.'
          : 'Ilustración en 3D de un transistor FinFET, sin simulación.',
      minDistance: 8,
      maxDistance: 140,
      mood: MOOD,
      key,
      shadow: { centre: new Vector3(0, 0, kind === 'planar' ? -4.5 : 0), radius },
      pickable: () => [],
      pick: () => {},
      camera: () => {},
      animate: () => false,
      lost: onLost,
    });
    for (const name of names) {
      const className = name.node !== undefined ? 'live' : name.transistor !== undefined ? 'title' : undefined;
      this.labels.push({ name, label: this.stage.labels.add(name.text, name.at, { side: name.side, priority: name.priority, className }) });
    }
    this.stage.fit();
    this.show(false);
    // Drawing starts when the graphics card has everything ready.
    this.stage.open().then(() => this.stage.complete(), onLost);
  }

  /** Only the planar structure has simulated data. */
  update(sample: Sample): void {
    if (!this.cell) return;
    this.cell.update(sample);
    for (const { label: { element }, name: { node, transistor, text } } of this.labels) {
      if (node !== undefined) element.textContent = `${text}  ${volts(sample.voltages[node]!)} V`;
      if (transistor !== undefined) {
        const current = Math.round(Math.abs(sample.currents[transistor]!));
        const on = sample.conducting[transistor]!;
        element.textContent = `${text} · ${on ? 'conduce' : 'corte'}${current > 0 ? `  ${current} µA` : ''}`;
        element.dataset.on = String(on);
      }
    }
    this.stage.invalidate();
  }

  show(animated = true): void {
    const [box, direction]: [[Vector3, Vector3], Vector3] =
      this.kind === 'planar'
        ? [[new Vector3(-12.6, -6.4, 0), new Vector3(12.6, 8.4, -7)], new Vector3(-0.2, 0.3, 1)]
        : [[new Vector3(-15, -9, 11), new Vector3(15, 14.5, -11)], new Vector3(0.5, 0.42, 1)];
    this.stage.moveTo(this.stage.framing(box, direction, 1.04), animated);
  }

  orbit(angle: number): void {
    this.stage.orbit(angle);
  }

  zoom(factor: number): void {
    this.stage.zoom(factor);
  }

  dispose(): void {
    this.stage.dispose();
    this.cell?.dispose();
    this.fin?.dispose();
  }
}
