import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../src');
const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name));

interface Import {
  /** From the root of the sources, without extension. */
  to: string;
  typeOnly: boolean;
}

/** Files of the project that a text imports, in any of the ways to do it. */
function imports(file: string, text: string): Import[] {
  const found = text.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\bfrom\s*)?['"](\.[^'"]+)['"]|\b(?:import|require)\(\s*['"`](\.[^'"`]+)['"`]|new URL\(\s*['"](\.[^'"]+)['"]/gm);
  return [...found].map(([, type, from, lazy, url]) => ({
    to: relative(ROOT, resolve(ROOT, file, '..', (from ?? lazy ?? url)!)).replaceAll('\\', '/').replace(/\.[jt]sx?$/, ''),
    typeOnly: type !== undefined,
  }));
}
const importsOf = (folder: string, typesToo = true) =>
  files
    .filter((file) => file.replaceAll('\\', '/').startsWith(`${folder}/`))
    .flatMap((file) => imports(file, readFileSync(join(ROOT, file), 'utf8')).filter(({ typeOnly }) => typesToo || !typeOnly).map(({ to }) => ({ file, to })))
    .filter(({ to }) => !to.startsWith(`${folder}/`));
const goesTo = (...places: string[]) => ({ to }: { to: string }) => places.some((place) => to === place || to.startsWith(`${place}/`));

describe('rules of dependency', () => {
  it('finds every way to import', () => {
    const text = `import '../workers/a';
import { x } from "../workers/b";
import {
  y,
} from '../workers/c';
import type { T } from '../workers/d';
export * from '../workers/e';
const lazy = () => import('../workers/f');
new Worker(new URL('../workers/g.ts', import.meta.url));`;
    const found = imports('rendering/example.ts', text);
    expect(found.map(({ to }) => to)).toEqual([...'abcdefg'].map((name) => `workers/${name}`));
    expect(found.filter(({ typeOnly }) => typeOnly)).toEqual([{ to: 'workers/d', typeOnly: true }]);
    expect(importsOf('components').some(goesTo('simulator'))).toBe(true);
    expect(importsOf('rendering').length).toBeGreaterThan(3);
  });

  it('the scene cannot give orders to the engine', () => {
    const forbidden = goesTo('workers', 'wasm', 'components', 'app', 'editor', 'lab', 'simulator/session', 'simulator/client');
    expect(importsOf('rendering', false).filter(forbidden)).toEqual([]);
  });

  it('the engine and its session know nothing about what is drawn', () => {
    for (const folder of ['workers', 'simulator']) {
      expect(importsOf(folder).filter(goesTo('rendering', 'components', 'app', 'lab', 'editor')), folder).toEqual([]);
    }
  });
});
