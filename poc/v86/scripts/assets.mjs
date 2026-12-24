// Downloads the official images, verifies them and builds public/vm/ (kernel, initramfs, firmware).
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'vm');
const ALPINE = 'https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/x86';
// Same commit as the npm package: 0.5.494+g3d290f2.
const V86 = 'https://raw.githubusercontent.com/copy/v86/3d290f2fcdde31e41a70374fc87fc6ba19bc6849';

const FILES = [
  ['images/alpine/alpine-minirootfs-3.25.1-x86.tar.gz', ALPINE, '791a9ba30055c227a16aa05a0a21fc8c5c25c148861b0ce238c6082ca892d17e'],
  ['images/alpine/alpine-virt-3.25.1-x86.iso', ALPINE, '267606022be1de0c214b9414b787292cf1e5101952c621071a3fb735657c20af'],
  ['images/v86-bios/seabios.bin', `${V86}/bios`, '73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98'],
  ['images/v86-bios/vgabios.bin', `${V86}/bios`, 'a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880'],
  ['images/v86-bios/COPYING.LESSER', `${V86}/bios`, 'a853c2ffec17057872340eee242ae4d96cbf2b520ae27d903e1b2fef1a5f9d1c'],
];

async function verified([path, base, sha]) {
  const file = join(root, path);
  if (!existsSync(file)) {
    const res = await fetch(`${base}/${path.split('/').pop()}`);
    if (!res.ok) throw new Error(`${res.status} ${res.url}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const data = readFileSync(file);
  const got = createHash('sha256').update(data).digest('hex');
  if (got !== sha) throw new Error(`SHA-256 incorrecta en ${path}: ${got}`);
  return data;
}

// Minimal ISO 9660 reader with Rock Ridge names.
function isoFile(iso, path) {
  let dir = iso.subarray(16 * 2048 + 156, 16 * 2048 + 190);
  for (const part of path.split('/')) {
    const start = dir.readUInt32LE(2) * 2048;
    const end = start + dir.readUInt32LE(10);
    let found;
    for (let at = start; at < end && !found; ) {
      const len = iso[at];
      if (!len) { at = (Math.floor(at / 2048) + 1) * 2048; continue; }
      const rec = iso.subarray(at, at + len);
      const nameLen = rec[32];
      let name = '';
      for (let p = 33 + nameLen + (nameLen % 2 ? 0 : 1); p + 4 <= len && rec[p + 2]; p += rec[p + 2]) {
        if (rec.toString('latin1', p, p + 2) === 'NM') name += rec.toString('latin1', p + 5, p + rec[p + 2]);
      }
      if (name === part) found = rec;
      at += len;
    }
    if (!found) throw new Error(`No está en la ISO: ${path}`);
    dir = found;
  }
  const start = dir.readUInt32LE(2) * 2048;
  return iso.subarray(start, start + dir.readUInt32LE(10));
}

// newc cpio entry, the format of a Linux initramfs.
let inode = 0;
function cpio(name, mode, data = Buffer.alloc(0), rdev = [0, 0]) {
  const fields = [++inode, mode, 0, 0, 1, 0, data.length, 0, 0, rdev[0], rdev[1], name.length + 1, 0];
  const head = Buffer.from('070701' + fields.map((v) => v.toString(16).padStart(8, '0')).join('') + name + '\0');
  const pad = (n) => Buffer.alloc((4 - (n % 4)) % 4);
  return Buffer.concat([head, pad(head.length), data, pad(data.length)]);
}

function tarToCpio(tar) {
  const entries = [];
  const files = new Map();
  const text = (b) => b.toString('utf8').replace(/\0.*$/s, '');
  let longName, longLink;
  for (let at = 0; at + 512 <= tar.length && tar[at]; ) {
    const h = tar.subarray(at, at + 512);
    const size = parseInt(text(h.subarray(124, 136)).trim() || '0', 8);
    const data = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    const type = String.fromCharCode(h[156] || 48);
    if (type === 'L') { longName = text(data); continue; }
    if (type === 'K') { longLink = text(data); continue; }
    if (type === 'x') {
      longName = /\d+ path=([^\n]*)\n/.exec(data.toString())?.[1] ?? longName;
      longLink = /\d+ linkpath=([^\n]*)\n/.exec(data.toString())?.[1] ?? longLink;
      continue;
    }
    if (type === 'g') continue;
    const prefix = text(h.subarray(345, 500));
    const clean = (p) => p.replace(/^\.?\//, '').replace(/\/$/, '');
    const name = clean(longName ?? (prefix ? `${prefix}/` : '') + text(h.subarray(0, 100)));
    const link = longLink ?? text(h.subarray(157, 257));
    longName = longLink = undefined;
    const perm = parseInt(text(h.subarray(100, 108)).trim(), 8) & 0o7777;
    if (!name || name === '.') continue;
    if (type === '5') entries.push(cpio(name, 0o040000 | perm));
    else if (type === '2') entries.push(cpio(name, 0o120777, Buffer.from(link)));
    else if (type === '0') { files.set(name, [perm, data]); entries.push(cpio(name, 0o100000 | perm, data)); }
    else if (type === '1') { const [p, d] = files.get(clean(link)); entries.push(cpio(name, 0o100000 | p, d)); }
    else throw new Error(`Tipo tar no previsto: ${type} (${name})`);
  }
  return entries;
}

const data = [];
for (const f of FILES) data.push(await verified(f));
const [tarGz, isoData] = data;

const init = readFileSync(join(root, 'guest', 'init'), 'utf8').replace(/\r/g, '');
const initramfs = gzipSync(Buffer.concat([
  ...tarToCpio(gunzipSync(tarGz)),
  cpio('dev/console', 0o020600, undefined, [5, 1]),
  cpio('init', 0o100755, Buffer.from(init)),
  cpio('TRAILER!!!', 0),
]), { level: 9 });

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'vmlinuz'), isoFile(isoData, 'boot/vmlinuz-virt'));
writeFileSync(join(out, 'initramfs.gz'), initramfs);
writeFileSync(join(root, 'images', 'alpine', 'config-virt'), isoFile(isoData, 'boot/config-7.3.9-0-virt'));
for (const name of ['seabios.bin', 'vgabios.bin', 'COPYING.LESSER']) copyFileSync(join(root, 'images', 'v86-bios', name), join(out, name));
copyFileSync(join(root, 'node_modules', 'v86', 'build', 'v86.wasm'), join(out, 'v86.wasm'));
copyFileSync(join(root, 'node_modules', 'v86', 'LICENSE'), join(out, 'LICENSE.v86'));
console.log('public/vm preparado');
