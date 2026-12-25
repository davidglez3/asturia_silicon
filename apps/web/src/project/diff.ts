export interface Line {
  kind: 'same' | 'old' | 'new';
  text: string;
}

/** Larger differences are shown as everything old and everything new. */
const MAX_CELLS = 4_000_000;

/** Lines that are only in one of two texts, in order. */
export function diff(before: string, after: string): Line[] {
  const [a, b] = [before.split('\n'), after.split('\n')];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  const mark = (kind: Line['kind']) => (text: string): Line => ({ kind, text });
  let middle: Line[] = [];
  // As arguments, so many would not fit.
  if (x.length * y.length > MAX_CELLS) middle = x.map(mark('old')).concat(y.map(mark('new')));
  else {
    // Length of the longest common part from each pair of lines to the end.
    const width = y.length + 1;
    const common = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        common[i * width + j] = x[i] === y[j] ? common[(i + 1) * width + j + 1]! + 1 : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
      }
    }
    for (let i = 0, j = 0; i < x.length || j < y.length; ) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        middle.push(mark('same')(x[i++]!));
        j++;
      }
      else if (j >= y.length || (i < x.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) middle.push(mark('old')(x[i++]!));
      else middle.push(mark('new')(y[j++]!));
    }
  }
  return [...a.slice(0, start).map(mark('same')), ...middle, ...a.slice(a.length - end).map(mark('same'))];
}
