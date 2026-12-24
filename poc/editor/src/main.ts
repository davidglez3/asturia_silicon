import { redo, undo } from '@codemirror/commands';
import type { EditorState, Extension, Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { createState } from './editor';
import { languageOf } from './languages';
import { exportProject, importProject } from './project-zip';
import type { Entry } from './vfs';
import { IndexedDbVfs } from './vfs-idb';
import './style.css';

interface Tab {
  path: string;
  state: EditorState;
  saved: Text;
  timer?: number;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const autosave = $<HTMLInputElement>('autosave');
const delay = $<HTMLInputElement>('delay');
const encoder = new TextEncoder();

const fs = await IndexedDbVfs.open('asturia-poc-editor');
const tabs: Tab[] = [];
let active: Tab | undefined;
let selected = '';
/** Number of the last request to open something: the earlier ones are dropped. */
let request = 0;
let entries: Entry[] = [];

const view = new EditorView({ parent: $('editor') });
$('editor').hidden = true;

const status = (message: string) => ($('status').textContent = message);
const isDirty = (tab: Tab) => !tab.state.doc.eq(tab.saved);
const isWithin = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

/** Runs a user action and shows its error instead of losing it. */
const run = (action: () => unknown) => async () => {
  try {
    await action();
  } catch (error) {
    status(`Error: ${error instanceof Error ? error.message : String(error)}`);
  }
};

/** For what changes the files themselves: meanwhile nothing can be written, nor
 * opened by a request that was already on its way. */
async function alone(action: () => Promise<void>): Promise<void> {
  const editor = $('editor');
  const focused = editor.contains(document.activeElement);
  request++;
  editor.inert = true;
  try {
    // Leaves no pending timer.
    await saveAll();
    await action();
  } finally {
    editor.inert = false;
    if (focused) view.focus();
  }
}

async function save(tab: Tab): Promise<void> {
  clearTimeout(tab.timer);
  if (!isDirty(tab)) return;
  const { doc } = tab.state;
  await fs.write(tab.path, encoder.encode(doc.toString()));
  tab.saved = doc;
  status(`Guardado: ${tab.path}`);
  renderTabs();
}

const saveAll = async () => {
  for (const tab of tabs) await save(tab);
};

function changed(tab: Tab): void {
  clearTimeout(tab.timer);
  if (autosave.checked) {
    tab.timer = window.setTimeout(run(() => save(tab)), Number(delay.value) || 0);
  }
  renderTabs();
}

function newState(tab: { path: string }, text: string, language: Extension = []): EditorState {
  return createState(tab.path, text, [
    language,
    keymap.of([{ key: 'Mod-s', run: () => (void run(() => active && save(active))(), true) }]),
    EditorView.updateListener.of((update) => {
      if (!active) return;
      active.state = update.state;
      if (!update.docChanged) return;
      // Whoever goes on writing wants to stay in this file.
      request++;
      changed(active);
    }),
  ]);
}

function show(tab: Tab | undefined): void {
  request++;
  active = tab;
  $('editor').hidden = !tab;
  if (tab) view.setState(tab.state);
  renderTabs();
}

/** Whether it is on screen: another request may have come later. */
async function open(path: string): Promise<boolean> {
  const mine = ++request;
  let tab = tabs.find((t) => t.path === path);
  if (!tab) {
    let state: EditorState;
    try {
      const language = await languageOf(path)?.load();
      // Non UTF-8 content is refused rather than corrupted on the next save.
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await fs.read(path));
      if (mine !== request) return false;
      state = newState({ path }, text, language);
    } catch (error) {
      if (mine !== request) return false;
      throw error;
    }
    tab = { path, state, saved: state.doc };
    tabs.push(tab);
  }
  selected = path;
  show(tab);
  renderTree();
  return true;
}

async function close(tab: Tab): Promise<void> {
  await save(tab);
  tabs.splice(tabs.indexOf(tab), 1);
  if (active === tab) show(tabs.at(-1));
  else renderTabs();
}

function button(label: string, onClick: () => unknown, current = false): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  if (current) element.setAttribute('aria-current', 'true');
  element.onclick = run(onClick);
  return element;
}

const item = (child: HTMLElement) => {
  const li = document.createElement('li');
  li.append(child);
  return li;
};

function renderTabs(): void {
  $('tabs').replaceChildren(
    ...tabs.flatMap((tab) => {
      const name = button(`${tab.path}${isDirty(tab) ? ' •' : ''}`, () => show(tab), tab === active);
      const x = button('×', () => close(tab));
      x.setAttribute('aria-label', `Cerrar ${tab.path}`);
      return [name, x];
    }),
  );
}

function renderTree(): void {
  const sorted = [...entries].sort((a, b) =>
    a.path.replaceAll('/', '\0').localeCompare(b.path.replaceAll('/', '\0')),
  );
  $('tree').replaceChildren(
    ...sorted.map((entry) => {
      const parts = entry.path.split('/');
      const label = `${parts.at(-1)}${entry.type === 'dir' ? '/' : ''}`;
      const node = button(
        label,
        () => {
          if (entry.type === 'file') return open(entry.path);
          selected = entry.path;
          renderTree();
        },
        entry.path === selected,
      );
      node.style.paddingLeft = `${(parts.length - 1) * 16}px`;
      node.dataset.path = entry.path;
      return item(node);
    }),
  );
}

async function refresh(): Promise<void> {
  entries = await fs.list();
  const focused = (document.activeElement as HTMLElement | null)?.dataset.path;
  renderTree();
  if (focused) document.querySelector<HTMLElement>(`[data-path="${CSS.escape(focused)}"]`)?.focus();
}

/** Folder where new items go: the selected one, or the parent of the file. */
function currentFolder(): string {
  const entry = entries.find((e) => e.path === selected);
  if (!entry) return '';
  return entry.type === 'dir' ? `${entry.path}/` : entry.path.slice(0, entry.path.lastIndexOf('/') + 1);
}

async function create(type: 'file' | 'dir'): Promise<void> {
  const what = type === 'file' ? 'archivo' : 'carpeta';
  const path = prompt(`Ruta del nuevo ${what}:`, currentFolder());
  if (!path) return;
  if (entries.some((e) => e.path === path)) throw new Error(`Ya existe: ${path}`);
  if (type === 'dir') await fs.mkdir(path);
  else await fs.write(path, new Uint8Array());
  await refresh();
  status(`Creado: ${path}`);
  if (type === 'file') await open(path);
  else {
    selected = path;
    renderTree();
  }
}

$('new-file').onclick = run(() => create('file'));
$('new-dir').onclick = run(() => create('dir'));

$('rename').onclick = run(async () => {
  if (!selected) return status('Selecciona antes un archivo o carpeta.');
  const from = selected;
  const to = prompt('Nueva ruta:', from);
  if (!to || to === from) return;
  const renamed = (tab: Tab) => to + tab.path.slice(from.length);
  const moved = () => tabs.filter((tab) => isWithin(tab.path, from));
  // Downloaded first, while the editor can still be used.
  await Promise.all(moved().map((tab) => languageOf(renamed(tab))?.load()));
  await alone(async () => {
    const inside = moved();
    const languages = await Promise.all(inside.map((tab) => languageOf(renamed(tab))?.load()));
    await fs.rename(from, to);
    // The language depends on the name, so the state is rebuilt (undo is lost).
    inside.forEach((tab, i) => {
      const { doc, selection } = tab.state;
      tab.path = renamed(tab);
      tab.state = newState(tab, doc.toString(), languages[i]).update({ selection }).state;
    });
  });
  selected = to;
  show(active);
  await refresh();
  status(`Renombrado: ${from} → ${to}`);
});

$('remove').onclick = run(async () => {
  if (!selected) return status('Selecciona antes un archivo o carpeta.');
  const path = selected;
  if (!confirm(`¿Borrar «${path}»? No se puede deshacer.`)) return;
  await alone(async () => {
    await fs.remove(path);
    for (const tab of tabs.filter((t) => isWithin(t.path, path))) tabs.splice(tabs.indexOf(tab), 1);
  });
  selected = '';
  show(active && tabs.includes(active) ? active : tabs.at(-1));
  await refresh();
  status(`Borrado: ${path}`);
});

$('save').onclick = run(() => active && save(active));
$('undo').onclick = () => void (active && undo(view));
$('redo').onclick = () => void (active && redo(view));
autosave.onchange = run(() => (autosave.checked ? saveAll() : tabs.forEach((t) => clearTimeout(t.timer))));

$('export').onclick = run(async () => {
  await saveAll();
  const archive = await exportProject(fs, 'mi-computador');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([archive.slice()], { type: 'application/zip' }));
  link.download = 'mi-computador.astur-silicon';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
  status('Proyecto exportado.');
});

const importInput = $<HTMLInputElement>('import');
importInput.onchange = run(async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file || !confirm('Importar sustituye el proyecto actual. ¿Continuar?')) return;
  const archive = new Uint8Array(await file.arrayBuffer());
  await alone(async () => {
    const manifest = await importProject(fs, archive);
    tabs.length = 0;
    selected = '';
    show(undefined);
    await refresh();
    status(`Importado: ${manifest.name}`);
  });
});

$<HTMLFormElement>('search').onsubmit = (event) => {
  event.preventDefault();
  void run(async () => {
    const query = $<HTMLInputElement>('query').value.toLowerCase();
    const found: HTMLElement[] = [];
    await saveAll();
    for (const entry of query ? entries : []) {
      if (entry.type !== 'file') continue;
      const lines = new TextDecoder().decode(await fs.read(entry.path)).split('\n');
      lines.forEach((line, index) => {
        const column = line.toLowerCase().indexOf(query);
        if (column < 0) return;
        const hit = button(`${entry.path}:${index + 1}: ${line.trim()}`, async () => {
          if (!(await open(entry.path))) return;
          const from = view.state.doc.line(index + 1).from + column;
          view.dispatch({ selection: { anchor: from, head: from + query.length }, scrollIntoView: true });
          view.focus();
        });
        found.push(item(hit));
      });
    }
    $('results').replaceChildren(...found);
    status(`${found.length} coincidencias`);
  })();
};

addEventListener('beforeunload', (event) => {
  if (tabs.some(isDirty)) event.preventDefault();
});
addEventListener('visibilitychange', () => {
  if (document.hidden && autosave.checked) void run(saveAll)();
});

async function seed(): Promise<void> {
  const directories = ['hardware', 'firmware', 'circuits', 'programs', 'operating-system', 'experiments'];
  const files = [
    { path: 'README.md', data: encoder.encode('# Mi computador\n') },
    { path: 'programs/suma.s', data: encoder.encode('# Suma de 1 a 10\n_start:\n  li a0, 0\n  li t0, 10\n1:\n  add a0, a0, t0\n  addi t0, t0, -1\n  bnez t0, 1b\n  ebreak\n') },
    { path: 'programs/suma.c', data: encoder.encode('/* Suma de 1 a n */\nint suma(int n) {\n  int total = 0;\n  while (n > 0) total += n--;\n  return total;\n}\n') },
    { path: 'programs/suma.rs', data: encoder.encode('/// Suma de 1 a n.\nfn suma(n: u32) -> u32 {\n    let mut total = 0;\n    for i in 1..=n { total += i; }\n    total\n}\n') },
    { path: 'programs/suma.asm', data: encoder.encode('inicio:\n  li r1, 2\n  add r1, r1, r9\n  jmp fin\n') },
  ];
  await fs.replaceAll({ directories, files });
}

if (!localStorage.getItem('asturia-poc-seeded') && (await fs.list()).length === 0) await seed();
localStorage.setItem('asturia-poc-seeded', '1');
await refresh();
status('Listo.');
