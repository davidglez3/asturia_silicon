// Dumb terminal: enough for a busybox shell (no cursor addressing).
const ESCAPES = /\x1b\[[0-9;?]*[A-Za-z]|\x1b[()][A-Z0-9]|\x1b./g;
const MAX_CHARS = 40_000;

export class Terminal {
  #text = '';
  #tail = '';

  constructor(private readonly element: HTMLElement) {}

  write(chunk: string): void {
    let data = this.#tail + chunk;
    // Keep an unfinished escape sequence for the next chunk.
    const cut = /\x1b(\[[0-9;?]*)?$/.exec(data);
    this.#tail = cut ? cut[0] : '';
    if (cut) data = data.slice(0, cut.index);
    for (const char of data.replace(ESCAPES, '')) {
      if (char === '\b') this.#text = this.#text.slice(0, -1);
      else if (char === '\n' || char === '\t' || char >= ' ') this.#text += char;
    }
    if (this.#text.length > MAX_CHARS) this.#text = this.#text.slice(-MAX_CHARS);
    this.element.textContent = this.#text;
    this.element.scrollTop = this.element.scrollHeight;
  }

  clear(): void {
    this.#text = this.#tail = '';
    this.element.textContent = '';
  }
}

/** Translates a key press into the bytes a serial terminal would send. */
export function keyToSerial(event: KeyboardEvent): string | undefined {
  if (event.metaKey || event.altKey) return undefined;
  if (event.ctrlKey) {
    const key = event.key.toLowerCase();
    return key === 'c' || key === 'd' ? String.fromCharCode(key.charCodeAt(0) - 96) : undefined;
  }
  if (event.key.length === 1) return event.key;
  return { Enter: '\r', Backspace: '\x7f', ArrowUp: '\x1b[A', ArrowDown: '\x1b[B' }[event.key];
}
