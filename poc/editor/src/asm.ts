// Example diagnostics only: this is not the real assembler of the simulator.
export interface Problem {
  line: number;
  from: number;
  to: number;
  message: string;
}

const MNEMONICS = new Set(
  'nop halt movhi mov load store add sub and or xor not shl shr sar cmp jmp jeq jne jltu jlt jgeu jge jvs jvc li rti'.split(' '),
);
const LABEL = /^\s*([A-Za-z_]\w*):/;

export function lintAsm(source: string): Problem[] {
  const lines = source.split('\n').map((l) => l.replace(/;.*/, ''));
  const labels = new Set(lines.flatMap((l) => LABEL.exec(l)?.[1] ?? []));
  const problems: Problem[] = [];
  lines.forEach((full, index) => {
    const label = LABEL.exec(full)?.[0] ?? '';
    const match = /^(\s*)([.\w]+)(.*)$/.exec(full.slice(label.length));
    if (!match) return;
    const [, space = '', word = '', rest = ''] = match;
    if (word.startsWith('.')) return;
    const start = label.length + space.length;
    const add = (from: number, text: string, message: string) =>
      problems.push({ line: index + 1, from, to: from + text.length, message });
    const name = word.toLowerCase();
    if (!MNEMONICS.has(name)) return add(start, word, `Instrucción desconocida: ${word}`);
    const offset = start + word.length;
    for (const r of rest.matchAll(/\br(\d+)\b/gi)) {
      if (Number(r[1]) > 7) add(offset + r.index, r[0], `Registro inexistente: ${r[0]}`);
    }
    const target = name.startsWith('j') ? /^(\s*)([A-Za-z_]\w*)\s*$/.exec(rest) : null;
    if (target?.[2] && !/^r[0-7]$/i.test(target[2]) && !labels.has(target[2])) {
      add(offset + (target[1]?.length ?? 0), target[2], `Etiqueta no definida: ${target[2]}`);
    }
  });
  return problems;
}
