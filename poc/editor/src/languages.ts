import { StreamLanguage } from '@codemirror/language';
import type { Extension } from '@codemirror/state';

const REGISTER = /^(?:x(?:[12]?\d|3[01])|zero|ra|[sgtf]p|t[0-6]|a[0-7]|s(?:1[01]|\d))\b/;

/** RISC-V in GNU syntax; the same rules as in the application. */
const riscv = StreamLanguage.define<{ inOperands: boolean; inComment: boolean }>({
  name: 'riscv',
  startState: () => ({ inOperands: false, inComment: false }),
  token(stream, state) {
    if (state.inComment) {
      if (stream.skipTo('*/')) {
        stream.match('*/');
        state.inComment = false;
      } else stream.skipToEnd();
      return 'comment';
    }
    if (stream.sol()) state.inOperands = false;
    if (stream.eatSpace()) return null;
    if (stream.match(/^(?:#|\/\/).*/)) return 'comment';
    if (stream.match('/*')) {
      state.inComment = true;
      return 'comment';
    }
    if (stream.eat(';')) {
      state.inOperands = false;
      return null;
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)+'/)) return 'string';
    if (!state.inOperands) {
      if (stream.match(/^[\w.$]+(?=\s*[:=])/)) return 'labelName';
      state.inOperands = true;
      if (stream.match(/^\.\w+/)) return 'meta';
      if (stream.match(/^[a-z][\w.]*/i)) return 'keyword';
    }
    if (stream.match(REGISTER)) return 'variableName';
    if (stream.match(/^%\w+/)) return 'meta';
    if (stream.match(/^\d+[bf]\b/)) return 'labelName';
    if (stream.match(/^-?(?:0x[0-9a-f]+|0b[01]+|\d+)\b/i)) return 'number';
    if (stream.match(/^[A-Za-z_.$][\w.$]*/)) return 'labelName';
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: '#' } },
});

/** Language of a file by its extension. C and Rust are downloaded the first time they are needed. */
export function languageOf(path: string): { name: string; load: () => Promise<Extension> } | null {
  const extension = /\.([^./]+)$/.exec(path)?.[1]?.toLowerCase();
  if (extension === 's') return { name: 'RISC-V', load: async () => riscv };
  if (extension === 'c' || extension === 'h') return { name: 'C', load: async () => (await import('@codemirror/lang-cpp')).cpp() };
  if (extension === 'rs') return { name: 'Rust', load: async () => (await import('@codemirror/lang-rust')).rust() };
  return null;
}
