// The `.astur-silicon` format: a ZIP with a versioned manifest and `files/`.
// An imported archive is untrusted: everything is checked before it is used.
import { Unzip, UnzipInflate, zipSync, type Zippable } from 'fflate';
import { keyOf, parentOf, pathError } from './paths';
import type { ProjectContents, VirtualFileSystem } from './vfs';

export const FORMAT = 'astur-silicon';
export const VERSION = 1;

export const LIMITS = {
  archive: 10 * 1024 * 1024,
  file: 5 * 1024 * 1024,
  total: 20 * 1024 * 1024,
  entries: 1000,
  /** Highest accepted expansion, applied above `ratioFloor` bytes. */
  ratio: 100,
  ratioFloor: 1024 * 1024,
};

export interface Manifest {
  format: typeof FORMAT;
  version: typeof VERSION;
  name: string;
  architecture: string;
  dependencies: string[];
  configuration: Record<string, unknown>;
  resources: string[];
  metadata: { created: string };
  directories: string[];
  files: { path: string; size: number; sha256: string }[];
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

const MANIFEST = 'manifest.json';
const PREFIX = 'files/';

async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function exportProject(fs: VirtualFileSystem, name: string): Promise<Uint8Array> {
  const manifest: Manifest = {
    format: FORMAT,
    version: VERSION,
    name,
    architecture: 'silicon-v1',
    dependencies: [],
    configuration: {},
    resources: [],
    metadata: { created: new Date().toISOString() },
    directories: [],
    files: [],
  };
  const zip: Zippable = {};
  for (const entry of await fs.list()) {
    if (entry.type === 'dir') {
      manifest.directories.push(entry.path);
      continue;
    }
    const data = await fs.read(entry.path);
    manifest.files.push({ path: entry.path, size: data.length, sha256: await sha256(data) });
    zip[PREFIX + entry.path] = data;
  }
  zip[MANIFEST] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
  let archive = zipSync(zip, { level: 6 });
  // Very repetitive content would trip our own ratio check: store it as is.
  const total = manifest.files.reduce((sum, f) => sum + f.size, 0);
  if (total > LIMITS.ratioFloor && total > archive.length * LIMITS.ratio) {
    archive = zipSync(zip, { level: 0 });
  }
  // Never produce a file that cannot be imported back.
  await readProject(archive);
  return archive;
}

/** Decompresses while counting real bytes: declared sizes are not trusted. */
function extract(archive: Uint8Array): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();
  const keys = new Set<string>();
  let total = 0;
  let open = 0;
  // fflate reports our own exceptions back to `ondata`, so keep the first one.
  let rejected: ImportError | undefined;
  const reject = (message: string): never => {
    rejected ??= new ImportError(message);
    throw rejected;
  };
  const unzip = new Unzip((file) => {
    const { name } = file;
    if (entries.size + open >= LIMITS.entries) reject('Demasiadas entradas');
    const isDirectory = name.endsWith('/');
    const error = pathError(isDirectory ? name.slice(0, -1) : name);
    if (error) reject(`Ruta rechazada «${name}»: ${error}`);
    if (keys.has(keyOf(name))) reject(`Entrada duplicada: ${name}`);
    keys.add(keyOf(name));
    if (isDirectory) return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    open++;
    file.ondata = (failure, chunk, final) => {
      if (failure) reject(`Entrada dañada: ${name}`);
      size += chunk.length;
      total += chunk.length;
      if (size > LIMITS.file) reject(`Archivo demasiado grande: ${name}`);
      if (total > LIMITS.total) reject('El proyecto descomprimido es demasiado grande');
      if (total > LIMITS.ratioFloor && total > archive.length * LIMITS.ratio) {
        reject('Compresión sospechosa (posible bomba ZIP)');
      }
      chunks.push(chunk.slice());
      if (!final) return;
      const data = new Uint8Array(size);
      let offset = 0;
      for (const c of chunks) {
        data.set(c, offset);
        offset += c.length;
      }
      entries.set(name, data);
      open--;
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Small input steps bound how far one step can overshoot the limits.
  const STEP = 1024;
  try {
    for (let i = 0; i < archive.length; i += STEP) {
      unzip.push(archive.subarray(i, i + STEP), i + STEP >= archive.length);
    }
  } catch (error) {
    if (rejected) throw rejected;
    throw new ImportError('El archivo ZIP está dañado o usa un formato no admitido');
  }
  if (open > 0) throw new ImportError('El archivo ZIP está truncado');
  return entries;
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseManifest(data: Uint8Array): Manifest {
  let m: unknown;
  try {
    m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  } catch {
    throw new ImportError('El manifiesto no es JSON válido');
  }
  if (!isObject(m) || m.format !== FORMAT) throw new ImportError('No es un proyecto AsturIA Silicon');
  if (m.version !== VERSION) {
    throw new ImportError(`Versión de manifiesto desconocida: ${String(m.version)}`);
  }
  const { files } = m;
  if (
    typeof m.name !== 'string' ||
    typeof m.architecture !== 'string' ||
    !isStrings(m.dependencies) ||
    !isObject(m.configuration) ||
    !isStrings(m.resources) ||
    !isObject(m.metadata) ||
    !isStrings(m.directories) ||
    !Array.isArray(files) ||
    !files.every(
      (f) =>
        isObject(f) &&
        typeof f.path === 'string' &&
        typeof f.size === 'number' &&
        typeof f.sha256 === 'string',
    )
  ) {
    throw new ImportError('Manifiesto incompleto o mal formado');
  }
  return m as unknown as Manifest;
}

export async function readProject(
  archive: Uint8Array,
): Promise<ProjectContents & { manifest: Manifest }> {
  if (archive.length > LIMITS.archive) throw new ImportError('El archivo es demasiado grande');
  const entries = extract(archive);
  const raw = entries.get(MANIFEST);
  if (!raw) throw new ImportError('Falta el manifiesto (o el archivo no es un ZIP)');
  const manifest = parseManifest(raw);
  if (manifest.files.length + manifest.directories.length > LIMITS.entries) {
    throw new ImportError('Demasiadas entradas');
  }

  const seen = new Set<string>();
  const directories = new Set(manifest.directories);
  for (const path of [...manifest.directories, ...manifest.files.map((f) => f.path)]) {
    const error = pathError(path);
    if (error) throw new ImportError(`Ruta rechazada «${path}»: ${error}`);
    if (seen.has(keyOf(path))) throw new ImportError(`Ruta duplicada: ${path}`);
    seen.add(keyOf(path));
    const parent = parentOf(path);
    if (parent && !directories.has(parent)) throw new ImportError(`Falta la carpeta: ${parent}`);
  }

  const files: ProjectContents['files'] = [];
  for (const { path, size, sha256: expected } of manifest.files) {
    const data = entries.get(PREFIX + path);
    if (!data) throw new ImportError(`Falta el archivo: ${path}`);
    if (data.length !== size || (await sha256(data)) !== expected) {
      throw new ImportError(`El contenido no coincide con el manifiesto: ${path}`);
    }
    files.push({ path, data });
  }
  if (entries.size !== files.length + 1) throw new ImportError('El ZIP contiene archivos no declarados');
  return { manifest, directories: manifest.directories, files };
}

export async function importProject(fs: VirtualFileSystem, archive: Uint8Array): Promise<Manifest> {
  const { manifest, directories, files } = await readProject(archive);
  await fs.replaceAll({ directories, files });
  return manifest;
}
