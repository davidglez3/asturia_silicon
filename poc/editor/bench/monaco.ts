// Smallest Monaco with the features CodeMirror has here.
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/gotoError/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/toggleTabFocusMode/register';
import { start } from './monaco-setup';

start(monaco as unknown as Parameters<typeof start>[0]);
