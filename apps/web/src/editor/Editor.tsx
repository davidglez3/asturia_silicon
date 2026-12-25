import { setDiagnostics } from '@codemirror/lint';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { useEffect, useRef } from 'react';
import type { Session, SessionState } from '../simulator/session';
import { breakpointLines, breakpoints } from './breakpoints';
import { assembly } from './assembly';
import { languages } from './language';
import { positions } from './positions';
import { reveal } from './reveal';
import { setup, States } from './setup';

const states = new States();
/** Time without writing before looking for errors. */
const CHECK_MS = 500;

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

export function Editor({ session, readOnly = false }: { session: Session; readOnly?: boolean }) {
  const host = useRef<HTMLDivElement>(null);

  // The editor owns the text while it is mounted; `documentId` remounts it.
  useEffect(() => {
    const { source, breakpointLines: initial, config, documentId } = session.getState();
    let { file } = session.getState();
    // The loose program of each architecture is a different text.
    const place = () => file ?? `*${config.isa}`;
    let checking: ReturnType<typeof setTimeout> | undefined;
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: source,
        extensions: [
          breakpoints(initial),
          assembly(config.isa),
          setup('Código ensamblador', readOnly),
          languages[config.isa],
          currentLine,
          positions.extension(place),
          EditorView.updateListener.of((update) => {
            // The text goes first: the new lines do not match the loaded program.
            if (update.docChanged) {
              session.setSource(update.state.doc.toString());
              clearTimeout(checking);
              checking = setTimeout(() => void session.checkSource(), CHECK_MS);
            }
            const lines = breakpointLines(update.state);
            if (lines.join() !== breakpointLines(update.startState).join()) {
              session.setBreakpointLines(lines);
            }
          }),
        ],
      }),
    });

    const saved = states.take(place(), source);
    if (saved && breakpointLines(saved).join() === initial.join()) view.setState(saved);
    const forget = positions.attach(view, place);
    const release = reveal.attach(() => file, view);

    let shownLine: number | null = null;
    let shownDiagnostics: SessionState['diagnostics'] = [];
    const sync = () => {
      const state = session.getState();
      if (state.documentId === documentId) file = state.file; // It may have another name.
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
      clearTimeout(checking);
      release();
      forget();
      unsubscribe();
      view.dispatch(setDiagnostics(view.state, []), { effects: setCurrentLine.of(null) });
      states.save(place(), view.state);
      view.destroy();
    };
  }, [session, readOnly]);

  return <div className="editor" ref={host} />;
}
