import { readFileSync } from 'node:fs';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { exportProject, LIMITS, readProject } from '../../../src/project/project-zip';
import { INITIAL, newIdentity, toDocument } from '../../../src/simulator/machine';
import { CACHED } from '../wasm';
import { MemoryVfs } from '../../../src/project/vfs-memory';

const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const manifest = (extra: object = {}) =>
  strToU8(
    JSON.stringify({
      format: 'astur-silicon',
      version: 1,
      name: 'p',
      architecture: 'v1',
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
    const machine = {
      config: { ...INITIAL, isa: 'rv32i' as const, caches: { instruction: null, data: { bytes: 64, lineBytes: 8, ways: 4 } } },
      identity: { id: 'una', name: 'Rápida', description: 'Con vías' },
    };
    const { name, machine: read, notes, ...contents } = await readProject(await exportProject(await source.contents(), 'demo', machine));
    await target.replaceAll(contents);
    expect({ name, machine: read, notes }).toEqual({ name: 'demo', machine, notes: [] });
    expect((await target.list()).map((e) => e.path)).toEqual(['programs', 'programs/a.asm', 'vacía']);
    expect(new TextDecoder().decode(await target.read('programs/a.asm'))).toBe('halt\n');
  });

  it('round-trips highly repetitive content without tripping its own limits', async () => {
    const source = new MemoryVfs();
    await source.write('zeros', new Uint8Array(2 * 1024 * 1024));
    const { files } = await readProject(await exportProject(await source.contents(), 'z'));
    expect(files[0]?.data.length).toBe(2 * 1024 * 1024);
  });

  it.each([
    ['../evil', /«\.\.»|«\.»/],
    ['files/../../evil', /«\.»/],
    ['/etc/passwd', /absoluta/],
    ['C:/evil', /absoluta/],
    ['files\\..\\evil', /no permitido/],
    ['files/CON', /reservado/],
    ['files/CONIN$', /reservado/],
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
    for (let i = 0; i <= LIMITS.entries + 1; i++) many[`files/${i}`] = new Uint8Array();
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
    await rejects(zip({ 'manifest.json': manifest({ version: 3 }) }), /versión 3 .* más nueva/);
    await rejects(zip({ 'manifest.json': manifest({ version: '1' }) }), /desconocida/);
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

  it.each([
    [{ scripts: ['x'] }, /mal formado/],
    [{ metadata: { created: '', autorun: true } }, /mal formado/],
    [{ architecture: 'x86' }, /Arquitectura/],
    [{ dependencies: ['otro'] }, /dependencias/],
    [{ configuration: { run: true } }, /Configuración/],
    [{ configuration: { constructor: 1 } }, /Configuración/],
    [{ configuration: { ramSize: 1e12 } }, /Configuración/],
    [{ resources: ['nada'] }, /recursos/],
    [{ name: 'x'.repeat(100) }, /mal formado/],
  ])('has a closed schema: %j', async (extra, message) => {
    await rejects(zip({ 'manifest.json': manifest(extra) }), message);
  });

  it('reads a file saved by version 1', async () => {
    const saved = readFileSync(new URL('../../fixtures/version-1.astur-silicon', import.meta.url));
    const { name, machine, notes, files } = await readProject(new Uint8Array(saved));
    expect(name).toBe('De la versión 1');
    expect(files.map(({ path }) => path)).toEqual(['suma.s', 'datos/notas.md']);
    expect(machine.config).toEqual({ isa: 'rv32i', cpu: 'pipeline', ramSize: 4096, waitStates: 4, caches: CACHED });
    expect(notes).toEqual([]);
  });

  it('says what version 1 did not indicate', async () => {
    const { machine, notes } = await readProject(zip({ 'manifest.json': manifest({ configuration: { waitStates: 3 } }) }));
    expect(machine.config).toEqual({ ...INITIAL, waitStates: 3 });
    expect(notes).toEqual([expect.stringMatching(/procesador, RAM, caché/)]);
  });

  it('does not mix both versions', async () => {
    const document = toDocument({ config: INITIAL, identity: newIdentity() });
    const { architecture: _, configuration: __, ...rest } = JSON.parse(new TextDecoder().decode(manifest()));
    const second = (extra: object) => zip({ 'manifest.json': strToU8(JSON.stringify({ ...rest, version: 2, ...extra })) });
    await expect(readProject(second({ machine: document }))).resolves.toMatchObject({ machine: { config: INITIAL } });
    await rejects(second({}), /No es una máquina/);
    await rejects(second({ machine: document, architecture: 'v1' }), /mal formado/);
    await rejects(second({ machine: { ...document, extra: 1 } }), /campo desconocido «extra»/);
    await rejects(zip({ 'manifest.json': manifest({ machine: document }) }), /mal formado/);
  });

  // It compresses 20 MiB: a busy computer needs more than the usual time.
  it('exports whatever the project accepts', { timeout: 30_000 }, async () => {
    const files = Array.from({ length: LIMITS.entries }, (_, i) => ({ path: `${i}.md`, data: new Uint8Array() }));
    expect((await readProject(await exportProject({ directories: [], files }, 'Lleno'))).files).toHaveLength(LIMITS.entries);
    // What does not compress needs as much room as it has.
    const data = new Uint8Array(4 * 1024 * 1024);
    for (let i = 0; i < data.length; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
    const big = Array.from({ length: 5 }, (_, i) => ({ path: `${i}.bin`, data }));
    expect((await readProject(await exportProject({ directories: [], files: big }, 'Grande'))).files).toHaveLength(5);
  });

  it('exports many files with long paths', async () => {
    const LONG = `${'a'.repeat(60)}/${'b'.repeat(60)}/${'c'.repeat(60)}`;
    const files = Array.from({ length: LIMITS.entries - 3 }, (_, i) => ({ path: `${LONG}/${i}.md`, data: new Uint8Array() }));
    const directories = [LONG.slice(0, 60), LONG.slice(0, 121), LONG];
    expect((await readProject(await exportProject({ directories, files }, 'Largo'))).files).toHaveLength(files.length);
  });

  it('counts the folders of the archive, and cleans the name of the project', async () => {
    const folders: Zippable = {};
    for (let i = 0; i <= LIMITS.entries + 1; i++) folders[`${i}/`] = new Uint8Array();
    await rejects(zip(folders), /Demasiadas entradas/);
    await expect(readProject(zip({ 'manifest.json': manifest({ name: 'a\u202eb\u200b\u0000' }) }))).resolves.toMatchObject({ name: 'ab' });
  });

  it('rejects a huge manifest and deceptive names', async () => {
    const padded = strToU8(new TextDecoder().decode(manifest()) + ' '.repeat(LIMITS.manifest));
    await rejects(zip({ 'manifest.json': padded }), /Manifiesto demasiado grande/);
    for (const name of ['a\u202egpj.asm', 'a\u200b.asm', '\ufeffa', 'a\u2066b']) {
      await rejects(zip({ 'manifest.json': declared(name) }), /engañoso/);
    }
    await rejects(zip({ 'manifest.json': manifest(), 'files/a\u202eb': strToU8('') }), /engañoso/);
  });

  it('reads or rejects damaged archives, always with a known error', async () => {
    const fs = new MemoryVfs();
    await fs.mkdir('d');
    await fs.write('d/a.asm', strToU8('MOV R1, #1\nHALT\n'.repeat(20)));
    const whole = await exportProject(await fs.contents(), 'p');
    let seed = 1;
    const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let rejected = 0;
    for (let i = 0; i < 1500; i++) {
      const damaged = whole.slice(0, below(4) === 0 ? below(whole.length) : undefined);
      for (let k = below(4) + 1; k > 0 && damaged.length > 0; k--) damaged[below(damaged.length)] = below(256);
      try {
        await readProject(damaged);
      } catch (error) {
        expect((error as Error).name).toBe('ImportError');
        rejected++;
      }
    }
    expect(rejected).toBeGreaterThan(500);
  });
});
