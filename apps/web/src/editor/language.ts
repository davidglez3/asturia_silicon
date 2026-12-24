import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const MNEMONIC =
  /^(?:nop|halt|movhi|mov|load|store|add|sub|and|or|xor|not|shl|shr|sar|cmp|jmp|jeq|jne|jltu|jlt|jgeu|jge|jvs|jvc|li)\b/i;

export const assembly = StreamLanguage.define({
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

export const highlighting = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.comment, class: 'tok-comment' },
    { tag: tags.labelName, class: 'tok-label' },
    { tag: tags.meta, class: 'tok-directive' },
    { tag: tags.keyword, class: 'tok-mnemonic' },
    { tag: tags.variableName, class: 'tok-register' },
    { tag: tags.number, class: 'tok-number' },
  ]),
);
