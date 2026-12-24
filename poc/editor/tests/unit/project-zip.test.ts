import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportProject, importProject, LIMITS, readProject } from '../../src/project-zip';
import { MemoryVfs } from '../../src/vfs-memory';

const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const manifest = (extra: object = {}) =>
  strToU8(
    JSON.stringify({
      format: 'astur-silicon',
      version: 1,
      name: 'p',
      architecture: 'silicon-v1',
      dependencies: [],
      configuration: {},
      resources: [],
      metadata: {},
      directories: [],
      files: [],
      ...extra,
    }),
  );
const declared = (path: string, size = 0, sha256 = EMPTY_SHA) =>
  manifest({ files: [{ path, size, sha256 }] });
const zip = (entries: Zippable) => zipSync(entries);
const rejects = (archive: Uint8Array, message: RegExp) =>
  expect(readProject(archive)).rejects.toThrow(message);

/** Rewrites every declared uncompressed size, as a hostile archive would. */
function lie(archive: Uint8Array, size: number): Uint8Array {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.length);
  for (let i = 0; i + 30 < archive.length; i++) {
    const signature = view.getUint32(i, true);
    if (signature === 0x04034b50) view.setUint32(i + 22, size, true);
    if (signature === 0x02014b50) view.setUint32(i + 24, size, true);
  }
  return archive;
}

describe('.astur-silicon', () => {
  it('round-trips files and empty directories', async () => {
    const source = new MemoryVfs();
    await source.mkdir('programs');
    await source.mkdir('vacía');
    await source.write('programs/a.asm', strToU8('halt\n'));
    const target = new MemoryVfs();
    await target.write('old', strToU8('x'));
    const result = await importProject(target, await exportProject(source, 'demo'));
    expect(result.name).toBe('demo');
    expect((await target.list()).map((e) => e.path)).toEqual(['programs', 'programs/a.asm', 'vacía']);
    expect(new TextDecoder().decode(await target.read('programs/a.asm'))).toBe('halt\n');
  });

  it('round-trips highly repetitive content without tripping its own limits', async () => {
    const source = new MemoryVfs();
    await source.write('zeros', new Uint8Array(2 * 1024 * 1024));
    const { files } = await readProject(await exportProject(source, 'z'));
    expect(files[0]?.data.length).toBe(2 * 1024 * 1024);
  });

  it.each([
    ['../evil', /«\.\.»|«\.»/],
    ['files/../../evil', /«\.»/],
    ['/etc/passwd', /absoluta/],
    ['C:/evil', /absoluta/],
    ['files\\..\\evil', /no permitido/],
    ['files/CON', /reservado/],
    ['files/aux.txt', /reservado/],
  ])('rejects the ZIP entry %s', async (name, message) => {
    await rejects(zip({ 'manifest.json': manifest(), [name]: strToU8('x') }), message);
  });

  it('rejects unsafe paths inside the manifest', async () => {
    await rejects(zip({ 'manifest.json': declared('../x') }), /Ruta rechazada/);
    await rejects(zip({ 'manifest.json': manifest({ directories: ['/abs'] }) }), /absoluta/);
  });

  it('rejects names that collide on case-insensitive systems', async () => {
    await rejects(
      zip({ 'manifest.json': manifest(), 'files/a': strToU8(''), 'files/A': strToU8('') }),
      /duplicada/,
    );
  });

  it('rejects a file, a total and an entry count over the limits', async () => {
    const random = (n: number) => {
      const data = new Uint8Array(n);
      for (let i = 0; i < n; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
      return data;
    };
    await rejects(zip({ 'files/big': new Uint8Array(LIMITS.file + 1) }), /demasiado grande|bomba/);
    await rejects(random(LIMITS.archive + 1), /El archivo es demasiado grande/);
    const many: Zippable = {};
    for (let i = 0; i <= LIMITS.entries; i++) many[`files/${i}`] = new Uint8Array();
    await rejects(zip(many), /Demasiadas entradas/);
    // Five files under the per-file limit whose sum exceeds the total.
    const half = random(64 * 1024);
    const chunk = new Uint8Array(LIMITS.file - 1);
    for (let i = 0; i < chunk.length; i += half.length) {
      chunk.set(half.subarray(0, chunk.length - i), i);
    }
    const entries: Zippable = {};
    for (let i = 0; i < 5; i++) entries[`files/${i}`] = [chunk, { level: 0 }];
    await expect(readProject(zip(entries))).rejects.toThrow(/demasiado grande/);
  });

  it('rejects a ZIP bomb, even when it declares a tiny size', async () => {
    const bomb = () => zip({ 'manifest.json': manifest(), 'files/b': new Uint8Array(4 * 1024 * 1024) });
    await rejects(bomb(), /bomba/);
    await rejects(lie(bomb(), 10), /bomba/);
  });

  it('rejects unknown versions, foreign and broken manifests', async () => {
    await rejects(zip({ 'manifest.json': manifest({ version: 2 }) }), /desconocida: 2/);
    await rejects(zip({ 'manifest.json': manifest({ format: 'otro' }) }), /No es un proyecto/);
    await rejects(zip({ 'manifest.json': strToU8('{') }), /JSON/);
    await rejects(zip({ 'manifest.json': manifest({ files: [null] }) }), /mal formado/);
    await rejects(zip({ 'files/a': strToU8('') }), /Falta el manifiesto/);
  });

  it('rejects missing, altered, undeclared, truncated and non-ZIP content', async () => {
    await rejects(zip({ 'manifest.json': declared('a') }), /Falta el archivo/);
    await rejects(zip({ 'manifest.json': declared('a'), 'files/a': strToU8('x') }), /no coincide/);
    await rejects(zip({ 'manifest.json': manifest(), extra: strToU8('') }), /no declarados/);
    const whole = zip({ 'manifest.json': manifest() });
    await rejects(whole.slice(0, 60), /truncado|dañad|Falta/);
    await rejects(strToU8('esto no es un zip'), /Falta el manifiesto|dañado/);
  });

  it('leaves the current project untouched when the import fails', async () => {
    const fs = new MemoryVfs();
    await fs.write('keep', strToU8('1'));
    await expect(importProject(fs, zip({ 'manifest.json': declared('a') }))).rejects.toThrow();
    expect((await fs.list()).map((e) => e.path)).toEqual(['keep']);
  });
});
