// The `.astur-silicon` format: a ZIP with a versioned manifest and `files/`.
// An imported archive is untrusted: everything is checked before it is used.
import { Unzip, UnzipInflate, zipSync, type Zippable } from 'fflate';
import { cleanName, keyOf, MAX_SEGMENT, parentOf, pathError } from './paths';
import { fromOldSettings, INITIAL, newIdentity, readDocument, toDocument, type Machine, type OldSettings } from '../simulator/machine';
import { ISAS } from '../workers/protocol';
import type { ProjectContents } from './vfs';

export const FORMAT = 'astur-silicon';
export const VERSION = 2;

export const LIMITS = {
  /** More than `total`: what does not compress must be exportable too. */
  archive: 21 * 1024 * 1024,
  file: 5 * 1024 * 1024,
  total: 20 * 1024 * 1024,
  /** Files and folders. */
  entries: 1000,
  /** Enough for `entries` with the longest paths. */
  manifest: 2 * 1024 * 1024,
  /** Highest accepted expansion, applied above `ratioFloor` bytes. */
  ratio: 100,
  ratioFloor: 1024 * 1024,
};

export interface Manifest {
  format: typeof FORMAT;
  version: typeof VERSION;
  name: string;
  /** Checked with `readDocument`. */
  machine: unknown;
  /** Always empty so far. */
  dependencies: string[];
  resources: string[];
  metadata: { created: string };
  directories: string[];
  files: { path: string; size: number; sha256: string }[];
}

/** A project already checked, except whether its machine is possible, which the
 * simulator says. */
export type ImportedProject = ProjectContents & {
  name: string;
  machine: Machine;
  /** What the user has to know about how it was read. */
  notes: string[];
};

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

export async function exportProject(
  { directories, files }: ProjectContents,
  name: string,
  machine: Machine = { config: INITIAL, identity: newIdentity() },
): Promise<Uint8Array> {
  const manifest: Manifest = {
    format: FORMAT,
    version: VERSION,
    name,
    machine: toDocument(machine),
    dependencies: [],
    resources: [],
    metadata: { created: new Date().toISOString() },
    directories,
    files: [],
  };
  const zip: Zippable = {};
  for (const { path, data } of files) {
    manifest.files.push({ path, size: data.length, sha256: await sha256(data) });
    zip[PREFIX + path] = data;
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
    // Folders too; one more, for the manifest.
    if (keys.size > LIMITS.entries) reject('Demasiadas entradas');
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
      // The manifest has its own limit.
      if (name !== MANIFEST) total += chunk.length;
      if (name === MANIFEST && size > LIMITS.manifest) reject('Manifiesto demasiado grande');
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
  } catch {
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

const hasOnly = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const isWhole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Version 1 had some settings, all optional. */
function readOldMachine({ architecture, configuration }: Record<string, unknown>, name: unknown): { machine: Machine; notes: string[] } {
  const isa = ISAS.find((item) => item === architecture);
  if (!isa) throw new ImportError('Arquitectura desconocida');
  const settings = ['cpu', 'ramSize', 'waitStates', 'cache'];
  if (!isObject(configuration) || !hasOnly(configuration, settings)) throw new ImportError('Configuración no válida');
  const { config, replaced } = fromOldSettings(isa, configuration as OldSettings);
  // What is missing has its initial value; what is wrong is not accepted.
  if (replaced.length > settings.length - Object.keys(configuration).length) throw new ImportError('Configuración no válida');
  const notes = replaced.length > 0 ? [`El proyecto es de una versión anterior y no indica: ${replaced.join(', ')}. Se usa el valor inicial.`] : [];
  return { machine: { config, identity: newIdentity(`Máquina de ${String(name)}`.slice(0, 80)) }, notes };
}

/** The schema is closed: what is not known is rejected, not ignored. */
function parseManifest(data: Uint8Array): { manifest: Manifest; machine: Machine; notes: string[] } {
  let m: unknown;
  try {
    m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  } catch {
    throw new ImportError('El manifiesto no es JSON válido');
  }
  if (!isObject(m) || m.format !== FORMAT) throw new ImportError('No es un proyecto AsturIA Silicon');
  const isOld = m.version === 1;
  if (m.version !== VERSION && !isOld) {
    throw new ImportError(
      isWhole(m.version, VERSION + 1, Number.MAX_SAFE_INTEGER)
        ? `El proyecto usa la versión ${String(m.version)} del formato: hace falta una aplicación más nueva`
        : 'Versión de manifiesto desconocida',
    );
  }
  const { files } = m;
  if (
    !hasOnly(m, ['format', 'version', 'name', ...(isOld ? ['architecture', 'configuration'] : ['machine']), 'dependencies', 'resources', 'metadata', 'directories', 'files']) ||
    typeof m.name !== 'string' ||
    m.name.length > MAX_SEGMENT ||
    !isStrings(m.dependencies) ||
    !isObject(m.metadata) ||
    !hasOnly(m.metadata, ['created']) ||
    typeof (m.metadata.created ?? '') !== 'string' ||
    !isStrings(m.directories) ||
    !isStrings(m.resources) ||
    !Array.isArray(files) ||
    !files.every(
      (f) =>
        isObject(f) &&
        hasOnly(f, ['path', 'size', 'sha256']) &&
        typeof f.path === 'string' &&
        isWhole(f.size, 0, LIMITS.file) &&
        typeof f.sha256 === 'string',
    )
  ) {
    throw new ImportError('Manifiesto incompleto o mal formado');
  }
  if (m.dependencies.length > 0) throw new ImportError('Esta versión no admite dependencias');
  const declared = new Set(files.map((f) => f.path));
  if (!m.resources.every((path) => declared.has(path))) throw new ImportError('El manifiesto cita recursos que no existen');
  let machine: Machine;
  let notes: string[] = [];
  if (isOld) {
    ({ machine, notes } = readOldMachine(m, m.name));
  } else {
    try {
      machine = readDocument(m.machine);
    } catch (error) {
      throw new ImportError((error as Error).message);
    }
  }
  return { manifest: m as unknown as Manifest, machine, notes };
}

export async function readProject(
  archive: Uint8Array,
): Promise<ImportedProject> {
  if (archive.length > LIMITS.archive) throw new ImportError('El archivo es demasiado grande');
  const entries = extract(archive);
  const raw = entries.get(MANIFEST);
  if (!raw) throw new ImportError('Falta el manifiesto (o el archivo no es un ZIP)');
  const { manifest, machine, notes } = parseManifest(raw);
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
  return { name: cleanName(manifest.name), machine, notes, directories: manifest.directories, files };
}
