import { keepForOffline, machineKept } from './offline';
import { keyToSerial, Terminal } from './terminal';
import { RAM_OPTIONS_MIB, VirtualMachine, type MachineState, type Snapshot } from './VirtualMachine';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const screen = $('terminal');
const ram = $<HTMLSelectElement>('ram');
const terminal = new Terminal(screen);
let snapshot: Snapshot | undefined;

for (const size of RAM_OPTIONS_MIB) ram.add(new Option(`${size} MiB`, String(size), size === 128, size === 128));

const message = (text: string) => ($('message').textContent = text);

function show(state: MachineState, instructions: number) {
  if ($('state').textContent !== state) void showOffline(true);
  $('state').textContent = state;
  $('instructions').textContent = String(instructions);
  const on = state !== 'apagada';
  const ready = state === 'en marcha' || state === 'en pausa';
  ram.disabled = $<HTMLButtonElement>('start').disabled = on;
  $<HTMLButtonElement>('off').disabled = $<HTMLButtonElement>('reset').disabled = !on;
  $<HTMLButtonElement>('pause').disabled = state !== 'en marcha';
  $<HTMLButtonElement>('resume').disabled = state !== 'en pausa';
  $<HTMLButtonElement>('save').disabled = !ready;
  $<HTMLButtonElement>('restore').disabled = !ready || !snapshot;
}

let page = false;
async function showOffline(booted = false) {
  const machine = page && (await machineKept(booted));
  $('offline').textContent = !page ? 'no disponible' : machine ? 'página y máquina guardadas' : 'solo la página; enciende la máquina una vez';
}

const vm = new VirtualMachine({
  serial: (text) => terminal.write(text),
  state: show,
  error: (text) => message(`Error: ${text}`),
});

async function timed(label: string, action: () => Promise<string>) {
  const start = performance.now();
  try {
    const detail = await action();
    message(`${label} en ${Math.round(performance.now() - start)} ms${detail}`);
  } catch (error) {
    message(`Error: ${error instanceof Error ? error.message : String(error)}`);
  }
  show(vm.state, Number($('instructions').textContent));
}

const actions: Record<string, () => void> = {
  start: () => {
    terminal.clear();
    message('');
    vm.start(Number(ram.value));
    screen.focus();
  },
  pause: () => vm.pause(),
  resume: () => vm.resume(),
  reset: () => {
    terminal.clear();
    vm.reset();
  },
  off: () => vm.powerOff(),
  save: () =>
    void timed('Estado guardado', async () => {
      snapshot = await vm.save();
      return ` (${snapshot.data.byteLength} bytes)`;
    }),
  restore: () =>
    void timed('Estado restaurado', async () => {
      await vm.restore(snapshot!);
      terminal.write('\n[estado restaurado]\n');
      return '';
    }),
};
for (const [id, action] of Object.entries(actions)) $(id).addEventListener('click', action);

screen.addEventListener('keydown', (event) => {
  const text = keyToSerial(event);
  if (text === undefined) return;
  event.preventDefault();
  vm.type(text);
});
screen.addEventListener('paste', (event) => {
  event.preventDefault();
  vm.type((event.clipboardData?.getData('text') ?? '').replace(/\r?\n/g, '\r'));
});

show('apagada', 0);
keepForOffline()
  .then((kept) => (page = kept), () => (page = false))
  .then(showOffline);
