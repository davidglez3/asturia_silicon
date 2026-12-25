import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { highlighting } from './language';

const phrases = EditorState.phrases.of({
  Find: 'Buscar',
  Replace: 'Sustituir',
  next: 'siguiente',
  previous: 'anterior',
  all: 'todo',
  'match case': 'mayúsculas',
  regexp: 'expresión regular',
  'by word': 'palabra completa',
  replace: 'sustituir',
  'replace all': 'sustituir todo',
  close: 'cerrar',
  'current match': 'coincidencia actual',
  'replaced $ matches': '$ coincidencias sustituidas',
  'replaced match on line $': 'coincidencia sustituida en la línea $',
  'on line': 'en la línea',
  Completions: 'Sugerencias',
});

/** What every editor has. */
export const setup = (label: string, readOnly = false): Extension => [
  lineNumbers(),
  history(),
  drawSelection(),
  search({ top: true }),
  highlightSelectionMatches(),
  highlighting,
  phrases,
  EditorState.readOnly.of(readOnly),
  // Tab is not captured, so that the keyboard can leave the editor.
  // Ctrl+Enter assembles (see App); by default it would add a line.
  keymap.of([{ key: 'Mod-Enter', run: () => true }, ...searchKeymap, ...defaultKeymap, ...historyKeymap]),
  EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
];

/** States of the files that were open, to come back with the cursor and what
 * can be undone. Only for the same text. */
export class States {
  private readonly states = new Map<string, EditorState>();

  save(key: string, state: EditorState): void {
    this.states.delete(key);
    this.states.set(key, state);
    if (this.states.size > 20) this.states.delete(this.states.keys().next().value!);
  }

  take(key: string, text: string): EditorState | null {
    const state = this.states.get(key);
    return state && state.doc.toString() === text ? state : null;
  }
}
