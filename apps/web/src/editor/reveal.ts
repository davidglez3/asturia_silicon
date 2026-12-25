import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** Takes the reader to a line of a file, now or when its editor appears. */
class Reveal {
  private shown: { path: () => string | null; view: EditorView } | null = null;
  private wanted: { path: string | null; line: number; column: number } | null = null;

  /** `path` may change with the name of the file. */
  attach(path: () => string | null, view: EditorView): () => void {
    this.shown = { path, view };
    this.apply();
    return () => {
      if (this.shown?.view === view) this.shown = null;
    };
  }

  at(path: string | null, line: number, column: number): void {
    this.wanted = { path, line, column };
    this.apply();
  }

  private apply(): void {
    const { shown, wanted } = this;
    if (!shown || !wanted || shown.path() !== wanted.path) return;
    this.wanted = null;
    const { doc } = shown.view.state;
    const { from, to } = doc.line(Math.min(Math.max(1, wanted.line), doc.lines));
    const at = Math.min(from + wanted.column - 1, to);
    shown.view.dispatch({ selection: EditorSelection.cursor(at), effects: EditorView.scrollIntoView(at, { y: 'center' }) });
    shown.view.focus();
  }
}

export const reveal = new Reveal();
