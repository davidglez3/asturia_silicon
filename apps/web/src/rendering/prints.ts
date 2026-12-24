import {
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type BufferAttribute,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { drawn } from './pcb';

/** Draws in centimetres, with the origin in the corner. */
type Draw = (context: CanvasRenderingContext2D, width: number, height: number) => void;

interface Print {
  w: number;
  h: number;
  draw: Draw;
  matrix: Matrix4;
}

const SIDE = 2048;

/** Marks and labels of all the parts, in one image and one drawing. */
export class Prints {
  private readonly items: Print[] = [];

  /** On a horizontal surface. */
  flat(x: number, y: number, z: number, w: number, h: number, draw: Draw, turn = 0): void {
    const matrix = new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeRotationX(-Math.PI / 2)).setPosition(x, y, z);
    this.items.push({ w, h, draw, matrix });
  }

  /** On a vertical surface that looks to the left (-1) or to the right (1). */
  side(x: number, y: number, z: number, w: number, h: number, facing: 1 | -1, draw: Draw): void {
    this.items.push({ w, h, draw, matrix: new Matrix4().makeRotationY((facing * Math.PI) / 2).setPosition(x, y, z) });
  }

  build(data: Record<string, unknown>, scale: number, roughness = 0.6): Mesh | null {
    if (this.items.length === 0) return null;
    // Rows of similar height.
    const sorted = [...this.items].sort((a, b) => b.h - a.h);
    let [x, y, row] = [2, 2, 0];
    const places = new Map<Print, [number, number]>();
    for (const item of sorted) {
      const [w, h] = [item.w * scale, item.h * scale];
      if (x + w + 2 > SIDE) [x, y, row] = [2, y + row + 3, 0];
      places.set(item, [x, y]);
      x += w + 3;
      row = Math.max(row, h);
    }
    const height = Math.min(4096, Math.ceil((y + row + 2) / 4) * 4);
    const texture = drawn(SIDE, height, (context) => {
      for (const [item, [left, top]] of places) {
        context.save();
        context.translate(left, top);
        context.scale(scale, scale);
        context.beginPath();
        context.rect(0, 0, item.w, item.h);
        context.clip();
        item.draw(context, item.w, item.h);
        context.restore();
      }
    });
    if (!texture) return null;
    const pieces: BufferGeometry[] = [];
    for (const [{ w, h, matrix }, [left, top]] of places) {
      const plane = new PlaneGeometry(w, h);
      const uv = plane.getAttribute('uv') as BufferAttribute;
      for (let i = 0; i < 4; i++) {
        uv.setXY(i, (left + uv.getX(i) * w * scale) / SIDE, 1 - (top + (1 - uv.getY(i)) * h * scale) / height);
      }
      pieces.push(plane.applyMatrix4(matrix));
    }
    const material = new MeshStandardMaterial({
      map: texture, transparent: true, roughness, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false,
    });
    const mesh = new Mesh(mergeGeometries(pieces), material);
    for (const piece of pieces) piece.dispose();
    mesh.receiveShadow = true;
    Object.assign(mesh.userData, data);
    return mesh;
  }
}

/** Lines of text, one under the other. Sizes in cm. */
export const lines =
  (colour: string, ...texts: [text: string, size: number, bold?: boolean][]): Draw =>
  (context, width, height) => {
    context.fillStyle = colour;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const total = texts.reduce((sum, [, size]) => sum + size * 1.25, 0);
    let y = (height - total) / 2;
    for (const [text, size, bold] of texts) {
      // Browsers do not accept fonts smaller than a pixel.
      context.save();
      context.translate(width / 2, y + size * 0.62);
      context.scale(size / 20, size / 20);
      context.font = `${bold ? 700 : 500} 20px "Segoe UI", Arial, sans-serif`;
      context.fillText(text, 0, 0);
      context.restore();
      y += size * 1.25;
    }
  };
