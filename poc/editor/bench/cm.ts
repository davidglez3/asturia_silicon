import { EditorView } from '@codemirror/view';
import { createState } from '../src/editor';
import { label, ready, source } from './common';

const state = createState('a.asm', source, EditorView.theme({ '&': { height: '400px' } }));
const view = new EditorView({ state, parent: document.querySelector('#editor')! });
view.contentDOM.setAttribute('aria-label', label);
view.focus();
ready();
