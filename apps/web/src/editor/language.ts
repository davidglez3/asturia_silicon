import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import type { Isa } from '../workers/protocol';

const MNEMONIC =
  /^(?:nop|halt|movhi|mov|load|store|add|sub|and|or|xor|not|shl|shr|sar|cmp|jmp|jeq|jne|jltu|jlt|jgeu|jge|jvs|jvc|li|rti)\b/i;

const v1 = StreamLanguage.define({
  name: 'silicon',
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^;.*/)) return 'comment';
    if (stream.match(/^[A-Za-z_]\w*(?=\s*:)/)) return 'labelName';
    if (stream.match(/^\.\w+/)) return 'meta';
    if (stream.match(MNEMONIC)) return 'keyword';
    if (stream.match(/^r[0-7]\b/i)) return 'variableName';
    if (stream.match(/^#?[-+]?(?:0x[0-9a-f]+|0b[01]+|\d+)\b/i)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) return 'labelName';
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: ';' } },
});

const REGISTER = /^(?:x(?:[12]?\d|3[01])|zero|ra|[sgtf]p|t[0-6]|a[0-7]|s(?:1[01]|\d))\b/;

/** GNU syntax. The first word of a statement is its mnemonic. */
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
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)+'/)) return 'number';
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

export const languages: Record<Isa, StreamLanguage<unknown>> = {
  v1,
  rv32i: riscv as StreamLanguage<unknown>,
};

export const highlighting = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.comment, class: 'tok-comment' },
    { tag: tags.labelName, class: 'tok-label' },
    { tag: tags.meta, class: 'tok-directive' },
    { tag: tags.keyword, class: 'tok-mnemonic' },
    { tag: tags.variableName, class: 'tok-register' },
    { tag: [tags.number, tags.string], class: 'tok-number' },
    { tag: tags.typeName, class: 'tok-register' },
  ]),
);
