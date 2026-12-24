// Hosts v86 off the main thread. Terminating this worker is what powers the machine off.
import { V86, type V86Options } from 'v86';
import type { Command, Report } from './protocol';

let emulator: V86 | undefined;
let pending = '';

const post = (report: Report, transfer: Transferable[] = []) => self.postMessage(report, { transfer });

const image = async (name: string) => {
  const res = await fetch(`/vm/${name}`);
  if (!res.ok) throw new Error(`No se pudo cargar ${name} (${res.status}). Ejecuta «npm run assets».`);
  return { buffer: await res.arrayBuffer() };
};

function status() {
  if (emulator) {
    post({ type: 'status', running: emulator.is_running(), instructions: emulator.get_instruction_counter() });
  }
}

async function boot(ramMiB: number) {
  const [bios, vga_bios, bzimage, initrd] = await Promise.all(
    ['seabios.bin', 'vgabios.bin', 'vmlinuz', 'initramfs.gz'].map(image),
  );
  const machine = new V86({
    wasm_path: '/vm/v86.wasm',
    memory_size: ramMiB * 1024 * 1024,
    vga_memory_size: 2 * 1024 * 1024,
    bios,
    vga_bios,
    bzimage,
    initrd,
    cmdline: 'console=ttyS0 mitigations=off',
    // v86 adds an ne2k NIC by default; "none" (missing in v86.d.ts) removes it.
    net_device: { type: 'none' } as unknown as V86Options['net_device'],
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
  });
  // Serial bytes are batched so the main thread is not flooded.
  const decoder = new TextDecoder();
  let bytes: number[] = [];
  machine.add_listener('serial0-output-byte', (byte) => bytes.push(byte));
  setInterval(() => {
    if (bytes.length) {
      post({ type: 'serial', text: decoder.decode(new Uint8Array(bytes), { stream: true }) });
      bytes = [];
    }
  }, 30);
  setInterval(status, 250);
  machine.add_listener('emulator-loaded', () => {
    emulator = machine;
    if (pending) machine.serial0_send(pending);
    void machine.run();
  });
  machine.add_listener('emulator-started', status);
  machine.add_listener('emulator-stopped', status);
}

async function handle(command: Command) {
  if (command.type === 'boot') return boot(command.ramMiB);
  if (command.type === 'send') {
    if (emulator) emulator.serial0_send(command.text);
    else pending += command.text;
    return;
  }
  if (!emulator) throw new Error('La máquina aún no está lista.');
  if (command.type === 'pause') await emulator.stop();
  else if (command.type === 'resume') await emulator.run();
  else if (command.type === 'save') {
    const state = await emulator.save_state();
    post({ type: 'done', id: command.id, state }, [state]);
  } else {
    await emulator.restore_state(command.state);
    status();
    post({ type: 'done', id: command.id });
  }
}

self.onmessage = (event: MessageEvent<Command>) => {
  const command = event.data;
  handle(command).catch((error: unknown) =>
    post({ type: 'error', id: 'id' in command ? command.id : undefined, message: String(error) }),
  );
};
