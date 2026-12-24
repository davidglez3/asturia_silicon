/** Hash of the files of the machine. */
declare const __MACHINE__: string;

/** Longer than it takes to answer when all goes well. */
const WAIT_MS = 3000;
const MACHINE = ['v86.wasm', 'seabios.bin', 'vgabios.bin', 'vmlinuz', 'initramfs.gz'].map((file) => `/vm/${file}`);

/** Only what this version has kept: that of an earlier one is about to be deleted. */
async function kept(urls: string[]): Promise<boolean> {
  const cache = await caches.open(`poc-v86-${__MACHINE__}`);
  return (await Promise.all(urls.map((url) => cache.match(url, { ignoreVary: true })))).every(Boolean);
}

/** Keeping goes on after the answer, so it is looked at more than once. */
async function soon(urls: string[]): Promise<boolean> {
  for (const end = performance.now() + WAIT_MS; performance.now() < end; ) {
    if (await kept(urls)) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return kept(urls);
}

/** Files of the first visit are loaded before the service worker exists, so they are asked for again. */
export async function keepForOffline(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const { serviceWorker } = navigator;
  await serviceWorker.register(`/sw.js?v=${__MACHINE__}`);
  await serviceWorker.ready;
  const mine = () => serviceWorker.controller?.scriptURL.endsWith(`?v=${__MACHINE__}`);
  // After a forced reload it never takes control, though what was kept is still there.
  for (const end = performance.now() + WAIT_MS; !mine() && performance.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const loaded = performance.getEntriesByType('resource').map(({ name }) => new URL(name));
  const own = loaded.filter(({ origin, pathname }) => origin === location.origin && pathname !== '/sw.js' && !pathname.startsWith('/vm/'));
  const urls = [...new Set([location.pathname, ...own.map(({ pathname }) => pathname)])];
  await Promise.all(urls.map((url) => fetch(url)));
  return soon(urls);
}

/** The images, unlike the page, are kept only once the machine has been switched on. */
export const machineKept = (wait: boolean): Promise<boolean> => (wait ? soon(MACHINE) : kept(MACHINE));
