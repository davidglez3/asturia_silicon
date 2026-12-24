import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { defaultHighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { linter, lintGutter, lintKeymap } from '@codemirror/lint';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { lintAsm } from './asm';

const phrases = EditorState.phrases.of({
  Find: 'Buscar',
  Replace: 'Sustituir',
  next: 'siguiente',
  previous: 'anterior',
  all: 'todo',
  'match case': 'distinguir mayúsculas',
  regexp: 'expresión regular',
  'by word': 'palabra completa',
  replace: 'sustituir',
  'replace all': 'sustituir todo',
  close: 'cerrar',
  Diagnostics: 'Diagnósticos',
  'No diagnostics': 'Sin diagnósticos',
});

const asm = StreamLanguage.define({
  token(stream) {
    if (stream.match(/^;.*/)) return 'comment';
    if (stream.match(/^[A-Za-z_]\w*(?=:)/)) return 'labelName';
    if (stream.match(/^r[0-7]\b/i)) return 'variableName';
    if (stream.match(/^#?-?(?:0x[\da-f]+|\d+)\b/i)) return 'number';
    if (stream.match(/^[A-Za-z_]\w*/)) return 'keyword';
    stream.next();
    return null;
  },
});

const asmDiagnostics = linter(
  (view) =>
    lintAsm(view.state.doc.toString()).map(({ line, from, to, message }) => {
      const start = view.state.doc.line(line).from;
      return { from: start + from, to: start + to, severity: 'error', message };
    }),
  { delay: 200 },
);

/** Editor state of one open file. Each tab keeps its own undo history. */
export function createState(path: string, doc: string, extra: Extension): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      lineNumbers(),
      history(),
      drawSelection(),
      search({ top: true }),
      highlightSelectionMatches(),
      syntaxHighlighting(defaultHighlightStyle),
      path.toLowerCase().endsWith('.asm') ? [asm, asmDiagnostics, lintGutter()] : [],
      phrases,
      // Tab is not captured, so that the keyboard can leave the editor.
      keymap.of([...searchKeymap, ...lintKeymap, ...defaultKeymap, ...historyKeymap]),
      EditorView.contentAttributes.of({ 'aria-label': `Contenido de ${path}`, tabindex: '0' }),
      extra,
    ],
  });
}
