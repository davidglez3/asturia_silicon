// Path rules shared by the virtual file system and the project importer.
// Paths are relative, '/'-separated and must survive extraction on Windows.
export const MAX_PATH = 240;
export const MAX_SEGMENT = 80;
export const MAX_DEPTH = 16;

const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;
// oxlint-disable-next-line no-control-regex
const FORBIDDEN = /[\x00-\x1f\x7f<>:"|?*\\]/;

/** Invisible characters and those that change the direction of the text: a name
 * could look like another one. */
const DECEPTIVE = /[\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{Cs}\u115f\u1160\u3164\uffa0\u2800]/u;

export function pathError(path: string): string | null {
  if (path === '') return 'ruta vacía';
  if (path.length > MAX_PATH) return 'ruta demasiado larga';
  if (path.startsWith('/') || /^[a-z]:/i.test(path)) return 'ruta absoluta';
  const segments = path.split('/');
  if (segments.length > MAX_DEPTH) return 'demasiados niveles';
  for (const s of segments) {
    if (s === '..' || s === '.') return 'la ruta contiene «.» o «..»';
    if (s === '') return 'segmento vacío';
    if (s.length > MAX_SEGMENT) return 'nombre demasiado largo';
    if (FORBIDDEN.test(s)) return 'carácter no permitido';
    if (DECEPTIVE.test(s)) return 'carácter invisible o engañoso';
    if (/[. ]$/.test(s)) return 'el nombre no puede acabar en punto o espacio';
    if (RESERVED.test(s)) return 'nombre reservado';
  }
  return null;
}

export const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** Collision key: two paths that differ only in case or Unicode form are the same file. */
export const keyOf = (path: string): string => path.normalize('NFC').toLowerCase().replaceAll('ς', 'σ');

/** A name that is only shown, without what could deceive. */
export const cleanName = (name: string): string => name.replace(new RegExp(`${DECEPTIVE.source}|\\p{Cc}`, 'gu'), '').trim();
