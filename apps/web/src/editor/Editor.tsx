import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { setDiagnostics } from '@codemirror/lint';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  keymap,
  lineNumbers,
  type DecorationSet,
} from '@codemirror/view';
import { useEffect, useRef } from 'react';
import type { Session, SessionState } from '../simulator/session';
import { breakpointLines, breakpoints } from './breakpoints';
import { highlighting, languages } from './language';

const setCurrentLine = StateEffect.define<number | null>();

const currentLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let result = decorations.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (!effect.is(setCurrentLine)) continue;
      const line = effect.value;
      result =
        line === null || line > transaction.state.doc.lines
          ? Decoration.none
          : Decoration.set([
              Decoration.line({ class: 'cm-running' }).range(transaction.state.doc.line(line).from),
            ]);
    }
    return result;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** Line of the instruction in progress, unless the text has changed since. */
function runningLine({ dirty, snapshot, lineOf }: SessionState): number | null {
  if (dirty || !snapshot || snapshot.aggregated) return null;
  return lineOf.get(snapshot.machine.current) ?? null;
}

export function Editor({ session }: { session: Session }) {
  const host = useRef<HTMLDivElement>(null);

  // The editor owns the text while it is mounted; `documentId` remounts it.
  useEffect(() => {
    const { source, breakpointLines: initial, config } = session.getState();
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: source,
        extensions: [
          breakpoints(initial),
          lineNumbers(),
          history(),
          drawSelection(),
          languages[config.isa],
          highlighting,
          currentLine,
          // Tab is not captured, so that the keyboard can leave the editor.
          // Ctrl+Enter assembles (see App); by default it would add a line.
          keymap.of([{ key: 'Mod-Enter', run: () => true }, ...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ 'aria-label': 'Código ensamblador', tabindex: '0' }),
          EditorView.updateListener.of((update) => {
            // The text goes first: the new lines do not match the loaded program.
            if (update.docChanged) session.setSource(update.state.doc.toString());
            const lines = breakpointLines(update.state);
            if (lines.join() !== breakpointLines(update.startState).join()) {
              session.setBreakpointLines(lines);
            }
          }),
        ],
      }),
    });

    let shownLine: number | null = null;
    let shownDiagnostics: SessionState['diagnostics'] = [];
    const sync = () => {
      const state = session.getState();
      const line = runningLine(state);
      if (line !== shownLine) {
        shownLine = line;
        view.dispatch({ effects: setCurrentLine.of(line) });
      }
      if (state.diagnostics !== shownDiagnostics) {
        shownDiagnostics = state.diagnostics;
        const { doc } = view.state;
        view.dispatch(
          setDiagnostics(
            view.state,
            state.diagnostics
              .filter(({ line: number }) => number <= doc.lines)
              .map(({ line: number, column, message }) => {
                const { from, to } = doc.line(number);
                const at = Math.min(from + column - 1, to);
                return { from: at, to: Math.max(at, to), severity: 'error', message };
              }),
          ),
        );
      }
    };
    // Editing already notifies the session from inside an update, and
    // CodeMirror does not allow a new transaction at that point.
    const unsubscribe = session.subscribe(() => queueMicrotask(() => alive && sync()));
    let alive = true;
    sync();
    return () => {
      alive = false;
      unsubscribe();
      view.destroy();
    };
  }, [session]);

  return <div className="editor" ref={host} />;
}
