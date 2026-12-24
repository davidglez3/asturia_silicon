// The same document and readiness criterion for every editor.
export const label = 'Código';
export const source = `${Array.from({ length: 200 }, (_, i) => `l${i}: add r1, r1, r2 ; línea ${i}`).join('\n')}\n  add r9, r1, r1\n`;

/** Ready: the editor has focus and two frames have been painted. */
export function ready(): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      (window as unknown as { readyAt: number }).readyAt = performance.now();
    }),
  );
}
