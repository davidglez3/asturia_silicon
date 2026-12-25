import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useEffect, useRef } from 'react';
import type { Workspace } from '../project/workspace';
import { positions } from './positions';
import { reveal } from './reveal';
import { setup, States } from './setup';

const states = new States();

/** C and Rust are downloaded the first time that they are needed. They are only
 * edited: there is no compiler here. */
async function languageOf(path: string): Promise<Extension> {
  if (/\.[ch]$/i.test(path)) return (await import('@codemirror/lang-cpp')).cpp();
  if (/\.rs$/i.test(path)) return (await import('@codemirror/lang-rust')).rust();
  return [];
}

/** A file that is not the program. */
export function TextEditor({ workspace, path }: { workspace: Workspace; path: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const text = workspace.textOf(path);
    const language = new Compartment();
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text,
        extensions: [
          setup(`Contenido de ${path}`, workspace.getState().phase !== 'ready'),
          language.of([]),
          positions.extension(() => path),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) workspace.edit(path, update.state.doc.toString());
          }),
        ],
      }),
    });
    const saved = states.take(path, text);
    if (saved) view.setState(saved);
    else {
      void languageOf(path).then(
        (extension) => view.dispatch({ effects: language.reconfigure(extension) }),
        // Without colours it can be edited just the same.
        () => undefined,
      );
    }
    const forget = positions.attach(view, () => path);
    const release = reveal.attach(() => path, view);
    return () => {
      release();
      forget();
      states.save(path, view.state);
      view.destroy();
    };
  }, [workspace, path]);
  return <div className="editor" ref={host} />;
}
