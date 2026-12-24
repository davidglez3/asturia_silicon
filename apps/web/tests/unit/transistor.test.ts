import { Matrix4, Mesh } from 'three';
import { expect, it } from 'vitest';
import { decodeSamples, type Cell } from '../../src/lab/model';
import { FinStructure } from '../../src/rendering/finfet';
import { CellStructure } from '../../src/rendering/transistor';
import { wasm } from './wasm';

function open() {
  const lab = new wasm.CmosLab('inverter');
  const cell = JSON.parse(lab.describe()) as Cell;
  return { cell, structure: new CellStructure(cell, 'inverter'), samples: decodeSamples(lab.setInput(0, true), cell) };
}

it('shows the channel, the current and the voltages of every simulated instant', () => {
  const { cell, structure, samples } = open();
  const matrix = new Matrix4();
  let arrows = 0;
  for (const sample of samples) {
    structure.update(sample);
    for (const { device, channel, arrows: marks } of structure.channels) {
      const current = sample.currents[device.transistor]!;
      expect(channel.visible).toBe(sample.conducting[device.transistor]);
      if (!marks.visible) {
        expect(Math.abs(current)).toBeLessThan(1);
        continue;
      }
      arrows++;
      // The arrow points to the end that receives the current.
      const [first, second] = cell.transistors[device.transistor]!.ends;
      const target = current > 0 ? second : first;
      expect(marks.userData.way === 1 ? device.right : device.left).toBe(target);
      marks.getMatrixAt(8, matrix);
      // The mark in the middle of the channel turns to that side.
      expect(Math.sign(matrix.elements[0]!)).toBe(marks.userData.way);
    }
    const shine = (node: number) => structure.metals.get(node)!.emissiveIntensity;
    expect(shine(0)).toBe(0);
    expect(shine(3) / shine(1)).toBeCloseTo(sample.voltages[3]! / sample.voltages[1]!, 5);
  }
  expect(arrows).toBeGreaterThan(0);
  structure.dispose();
});

it('places each device between the nodes that it connects', () => {
  const { cell, structure } = open();
  for (const { device } of structure.channels) {
    expect([device.left, device.right].sort()).toEqual([...cell.transistors[device.transistor]!.ends].sort());
  }
  structure.dispose();
});

it('the FinFET has no simulated values', () => {
  const structure = new FinStructure();
  expect(structure.names.some(({ node, transistor }) => node !== undefined || transistor !== undefined)).toBe(false);
  structure.scene.traverse(({ userData }) => expect(userData.illustrative).toBe(true));
  structure.dispose();
});

it.each([['planar', () => open().structure], ['finfet', () => new FinStructure()]] as const)('frees every geometry and material once: %s', (_, create) => {
  const structure = create();
  const resources = new Map<object, number>();
  structure.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const resource of [object.geometry, object.material]) {
      if (resources.has(resource)) continue;
      resources.set(resource, 0);
      resource.addEventListener('dispose', () => resources.set(resource, resources.get(resource)! + 1));
    }
  });
  structure.dispose();
  expect(resources.size).toBeGreaterThan(10);
  expect([...resources.values()].every((times) => times === 1)).toBe(true);
  expect(structure.scene.children).toHaveLength(0);
});
