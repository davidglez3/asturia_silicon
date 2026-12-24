import { RangeSet, StateEffect, StateField, type EditorState } from '@codemirror/state';
import { EditorView, gutter, GutterMarker, keymap } from '@codemirror/view';

const toggle = StateEffect.define<number>();

class Marker extends GutterMarker {
  override toDOM() {
    const dot = document.createElement('span');
    dot.className = 'breakpoint';
    dot.textContent = '●';
    return dot;
  }
}
const marker = new Marker();

/** Positions of line starts; they follow the text when it is edited. */
const field = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, transaction) {
    let result = set.map(transaction.changes);
    if (transaction.docChanged) {
      // Joining lines can leave markers mid-line or repeated: keep one per line.
      const { doc } = transaction.state;
      const starts = new Set<number>();
      result.between(0, doc.length, (from) => void starts.add(doc.lineAt(from).from));
      result = RangeSet.of([...starts].sort((a, b) => a - b).map((at) => marker.range(at)));
    }
    for (const effect of transaction.effects) {
      if (!effect.is(toggle)) continue;
      const at = effect.value;
      let exists = false;
      result.between(at, at, () => {
        exists = true;
      });
      result = result.update(
        exists ? { filter: (from) => from !== at } : { add: [marker.range(at)] },
      );
    }
    return result;
  },
});

export function breakpointLines(state: EditorState): number[] {
  const lines: number[] = [];
  state.field(field).between(0, state.doc.length, (from) => {
    lines.push(state.doc.lineAt(from).number);
  });
  return lines;
}

export function breakpoints(initial: number[], onChange: (lines: number[]) => void) {
  return [
    field.init((state) =>
      RangeSet.of(
        initial
          .filter((line) => line <= state.doc.lines)
          .map((line) => marker.range(state.doc.line(line).from)),
        true,
      ),
    ),
    gutter({
      class: 'cm-breakpoints',
      markers: (view) => view.state.field(field),
      initialSpacer: () => marker,
      domEventHandlers: {
        mousedown(view, line) {
          view.dispatch({ effects: toggle.of(line.from) });
          return true;
        },
      },
    }),
    keymap.of([
      {
        key: 'F7',
        preventDefault: true,
        run(view) {
          const { state } = view;
          const at = state.doc.lineAt(state.selection.main.head).from;
          view.dispatch({ effects: toggle.of(at) });
          return true;
        },
      },
    ]),
    EditorView.updateListener.of((update) => {
      const before = breakpointLines(update.startState);
      const after = breakpointLines(update.state);
      if (before.join() !== after.join()) onChange(after);
    }),
  ];
}
