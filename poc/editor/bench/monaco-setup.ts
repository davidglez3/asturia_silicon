import type * as Monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { lintAsm } from '../src/asm';
import { label, ready, source } from './common';

export function start(monaco: typeof Monaco, worker: (name: string) => Worker = () => new EditorWorker()) {
  self.MonacoEnvironment = { getWorker: (_id, name) => worker(name) };
  monaco.languages.register({ id: 'asm' });
  monaco.languages.setMonarchTokensProvider('asm', {
    tokenizer: {
      root: [
        [/;.*/, 'comment'],
        [/[A-Za-z_]\w*(?=:)/, 'type'],
        [/r[0-7]\b/, 'variable'],
        [/\d+/, 'number'],
        [/[A-Za-z_]\w*/, 'keyword'],
      ],
    },
  });
  const editor = monaco.editor.create(document.querySelector<HTMLElement>('#editor')!, {
    value: source,
    language: 'asm',
    ariaLabel: label,
    minimap: { enabled: false },
  });
  monaco.editor.setModelMarkers(
    editor.getModel()!,
    'asm',
    lintAsm(source).map((p) => ({
      startLineNumber: p.line,
      endLineNumber: p.line,
      startColumn: p.from + 1,
      endColumn: p.to + 1,
      message: p.message,
      severity: monaco.MarkerSeverity.Error,
    })),
  );
  editor.focus();
  ready();
}
