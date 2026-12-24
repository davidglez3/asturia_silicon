// What the Linux guest of poc/v86 lets us observe. From the root of the repository, after
// `npm ci`, `npm run assets` and `npm run build` in poc/v86: node docs/audit/datos/linux-observabilidad.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../poc/v86/', import.meta.url);
const { chromium } = createRequire(root)('@playwright/test');
const T = '/sys/kernel/tracing';
const COMMANDS = [
  'uname -r; ps | wc -l; grep -E "^(Name|State|PPid)" /proc/1/status /proc/$$/status',
  'head -2 /proc/meminfo; head -2 /proc/1/maps',
  'ls -l /proc/self/pagemap; dd if=/proc/self/pagemap bs=8 count=1 2>/dev/null | wc -c',
  'head -5 /proc/interrupts',
  `mount -t tracefs t ${T}; echo rc=$?; cat ${T}/available_tracers; wc -l < ${T}/available_events; ls ${T}/events | tr "\\n" " "`,
  `cd ${T}; for e in raw_syscalls sched/sched_switch irq/irq_handler_entry; do echo 1 > events/$e/enable; done; echo hola | cat > /tmp/p; cat /tmp/p; echo 0 > tracing_on; echo 0 > events/enable; cd /`,
  `grep -v "^#" ${T}/trace | wc -l; for n in 3 4 5 6; do echo "entradas NR $n: $(grep -c "sys_enter: NR $n " ${T}/trace)"; done; echo "salidas: $(grep -c sys_exit ${T}/trace)"`,
  `for e in "sys_enter: NR 3 " "sys_enter: NR 4 " "sys_enter: NR 5 " sys_exit sched_switch irq_handler; do grep "$e" ${T}/trace | head -1; done`,
  'ls /dev/ttyS*; which strace gdb perf || echo "sin strace, gdb ni perf"',
];

const server = spawn(process.execPath, [fileURLToPath(new URL('node_modules/vite/bin/vite.js', root)), 'preview', '--port', '4731', '--strictPort'], { cwd: fileURLToPath(root) });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (text) => String(text).includes('4731') && resolve());
  server.on('exit', () => reject(new Error('El servidor no ha arrancado')));
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4731');
  await page.selectOption('#ram', '128');
  await page.click('#start');
  const terminal = page.locator('#terminal');
  const wait = (text) => page.waitForFunction((text) => document.querySelector('#terminal').textContent.includes(text), text, { timeout: 60_000 });
  await wait('asturia#');
  await terminal.focus();
  console.log(`Chrome ${browser.version()}, 128 MiB, root`);
  for (const [index, command] of COMMANDS.entries()) {
    // The marks are split so that the echo of the command does not contain them.
    await page.keyboard.type(`echo "INI""CIO${index}"; ${command}; echo "FI""N${index}"\n`);
    await wait(`FIN${index}`);
    const text = await terminal.textContent();
    console.log(`\n# ${command}\n${text.split(`INICIO${index}`)[1].split(`FIN${index}`)[0].trim()}`);
  }
} finally {
  await browser.close();
  server.kill();
}
