import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';

interface Position {
  /** Cursor, and start of the first line in sight. */
  at: number;
  top: number;
  /** Of the text: in another one, the position means nothing. */
  length: number;
}

const KEY = 'asturia-silicon:positions';
const MAX = 50;
const SAVE_MS = 400;

function read(): Map<string, Position> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '');
    if (!Array.isArray(saved)) return new Map();
    return new Map(saved.filter(([key, value]) => typeof key === 'string' && Number.isInteger(value?.at) && Number.isInteger(value?.top)).slice(-MAX) as [string, Position][]);
  } catch {
    return new Map();
  }
}

/** Where the reader was in each text, also after closing the page. */
class Positions {
  private known: Map<string, Position> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Goes to where it was, and remembers from then on. `key` may change with
   * the name of the file. */
  attach(view: EditorView, key: () => string): () => void {
    const saved = this.all().get(key());
    const { length } = view.state.doc;
    if (saved && saved.length === length && saved.at >= 0 && saved.top >= 0) {
      view.dispatch({
        selection: view.state.selection.main.head === 0 ? { anchor: Math.min(saved.at, length) } : undefined,
        effects: EditorView.scrollIntoView(Math.min(saved.top, length), { y: 'start', yMargin: 0 }),
      });
    }
    const onScroll = () => this.keep(view, key());
    view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
    return () => view.scrollDOM.removeEventListener('scroll', onScroll);
  }

  extension(key: () => string): Extension {
    return EditorView.updateListener.of(({ view, selectionSet, docChanged }) => {
      if (selectionSet || docChanged) this.keep(view, key());
    });
  }

  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.known) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify([...this.known].slice(-MAX)));
    } catch {
      // It will be at the start next time.
    }
  }

  private all(): Map<string, Position> {
    return (this.known ??= read());
  }

  private keep(view: EditorView, key: string): void {
    // An editor that is not on the page says that it is at the top.
    if (!view.dom.isConnected) return;
    const known = this.all();
    known.delete(key);
    known.set(key, { at: view.state.selection.main.head, top: view.lineBlockAtHeight(view.scrollDOM.scrollTop).from, length: view.state.doc.length });
    this.timer ??= setTimeout(() => this.flush(), SAVE_MS);
  }
}

export const positions = new Positions();
