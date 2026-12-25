// The `.astur-silicon` format: a ZIP with a versioned manifest and `files/`.
// An imported archive is untrusted: everything is checked before it is used.
import { Unzip, UnzipInflate, zipSync, type Zippable } from 'fflate';
import { sha256 } from './hash';
import { cleanName, keyOf, MAX_SEGMENT, parentOf, pathError } from './paths';
import { fromOldSettings, INITIAL, newIdentity, readDocument, toDocument, type Machine, type OldSettings } from '../simulator/machine';
import { ISAS } from '../workers/protocol';
import { readExperiment, type Experiment } from '../experiments/experiment';
import type { ProjectContents } from './vfs';

export const FORMAT = 'astur-silicon';
/** The one with several machines, or with experiments. Otherwise, version 2 is written, which an
 * earlier application can also read. */
export const VERSION = 3;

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
  machines: 64,
  experiments: 50,
  /** Enough for all of them with the longest programs. */
  experimentBytes: 32 * 1024 * 1024,
};

export interface Manifest {
  format: typeof FORMAT;
  version: 2 | typeof VERSION;
  name: string;
  /** Checked with `readDocument`. In version 2. */
  machine?: unknown;
  /** The same, in version 3. */
  machines?: unknown[];
  /** Identifier of one of them. */
  activeMachine?: string;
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
  /** The one in use, which is one of `machines`. */
  machine: Machine;
  machines: Machine[];
  experiments: Experiment[];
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
const EXPERIMENTS = 'experiments.json';
const PREFIX = 'files/';
/** What is not a file of the project has its own limit. */
const OWN = new Map([[MANIFEST, LIMITS.manifest], [EXPERIMENTS, LIMITS.experimentBytes]]);

export async function exportProject(
  { directories, files }: ProjectContents,
  name: string,
  machine: Machine = { config: INITIAL, identity: newIdentity() },
  machines: Machine[] = [machine],
  experiments: Experiment[] = [],
): Promise<Uint8Array> {
  const manifest: Manifest = {
    format: FORMAT,
    ...(machines.length === 1 && experiments.length === 0
      ? { version: 2, machine: toDocument(machine) }
      : { version: VERSION, machines: machines.map(toDocument), activeMachine: machine.identity.id }),
    name,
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
  if (experiments.length > 0) zip[EXPERIMENTS] = new TextEncoder().encode(JSON.stringify(experiments));
  let archive = zipSync(zip, { level: 6 });
  // Very repetitive content would trip our own ratio check: store it as is.
  const total = manifest.files.reduce((sum, f) => sum + f.size, 0) + ((zip[EXPERIMENTS] as Uint8Array | undefined)?.length ?? 0);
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
    // Folders too; one more, for the manifest. The experiments do not take a place.
    if (name !== EXPERIMENTS && keys.size - (keys.has(EXPERIMENTS) ? 1 : 0) > LIMITS.entries) reject('Demasiadas entradas');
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
      const own = OWN.get(name);
      if (own === undefined) total += chunk.length;
      else if (size > own) reject(name === MANIFEST ? 'Manifiesto demasiado grande' : 'Experimentos demasiado grandes');
      if (own === undefined && size > LIMITS.file) reject(`Archivo demasiado grande: ${name}`);
      if (total > LIMITS.total) reject('El proyecto descomprimido es demasiado grande');
      const largest = name === EXPERIMENTS ? total + size : total;
      if (largest > LIMITS.ratioFloor && largest > archive.length * LIMITS.ratio) {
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

function readMachines(m: Record<string, unknown>): { machine: Machine; machines: Machine[] } {
  const documents = m.version === 2 ? [m.machine] : m.machines;
  if (!Array.isArray(documents) || documents.length === 0 || documents.length > LIMITS.machines) throw new ImportError('Lista de máquinas no válida');
  let machines: Machine[];
  try {
    machines = documents.map((document) => {
      const { config, identity } = readDocument(document);
      return { config, identity: { ...identity, name: cleanName(identity.name) || 'Máquina', description: cleanName(identity.description) } };
    });
  } catch (error) {
    throw new ImportError((error as Error).message);
  }
  if (new Set(machines.map(({ identity }) => identity.id)).size < machines.length) throw new ImportError('Dos máquinas tienen el mismo identificador');
  const machine = m.version === 2 ? machines[0] : machines.find(({ identity }) => identity.id === m.activeMachine);
  if (!machine) throw new ImportError('La máquina en uso no está en el proyecto');
  return { machine, machines };
}

const MACHINE_FIELDS = { 1: ['architecture', 'configuration'], 2: ['machine'], 3: ['machines', 'activeMachine'] };

/** The schema is closed: what is not known is rejected, not ignored. */
function parseManifest(data: Uint8Array): { manifest: Manifest; machine: Machine; machines: Machine[]; notes: string[] } {
  let m: unknown;
  try {
    m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  } catch {
    throw new ImportError('El manifiesto no es JSON válido');
  }
  if (!isObject(m) || m.format !== FORMAT) throw new ImportError('No es un proyecto AsturIA Silicon');
  const { version } = m;
  if (version !== 1 && version !== 2 && version !== VERSION) {
    throw new ImportError(
      isWhole(m.version, VERSION + 1, Number.MAX_SAFE_INTEGER)
        ? `El proyecto usa la versión ${String(m.version)} del formato: hace falta una aplicación más nueva`
        : 'Versión de manifiesto desconocida',
    );
  }
  const { files } = m;
  if (
    !hasOnly(m, ['format', 'version', 'name', ...MACHINE_FIELDS[version], 'dependencies', 'resources', 'metadata', 'directories', 'files']) ||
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
  const manifest = m as unknown as Manifest;
  if (version !== 1) return { manifest, ...readMachines(m), notes: [] };
  const old = readOldMachine(m, m.name);
  return { manifest, ...old, machines: [old.machine] };
}

function parseExperiments(data: Uint8Array): Experiment[] {
  try {
    const list: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.experiments) throw new Error('Lista de experimentos no válida');
    const experiments = list.map(readExperiment);
    if (new Set(experiments.map(({ id }) => id)).size < experiments.length) throw new Error('Dos experimentos tienen el mismo identificador');
    return experiments;
  } catch (error) {
    throw new ImportError(error instanceof SyntaxError || error instanceof TypeError ? 'Los experimentos no son JSON válido' : (error as Error).message);
  }
}

export async function readProject(
  archive: Uint8Array,
): Promise<ImportedProject> {
  if (archive.length > LIMITS.archive) throw new ImportError('El archivo es demasiado grande');
  const entries = extract(archive);
  const raw = entries.get(MANIFEST);
  if (!raw) throw new ImportError('Falta el manifiesto (o el archivo no es un ZIP)');
  const { manifest, machine, machines, notes } = parseManifest(raw);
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
  const lab = manifest.version === VERSION ? entries.get(EXPERIMENTS) : undefined;
  if (entries.size !== files.length + 1 + (lab ? 1 : 0)) throw new ImportError('El ZIP contiene archivos no declarados');
  return { name: cleanName(manifest.name), machine, machines, experiments: lab ? parseExperiments(lab) : [], notes, directories: manifest.directories, files };
}
