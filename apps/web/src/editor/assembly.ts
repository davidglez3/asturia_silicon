import { acceptCompletion, autocompletion, type Completion, type CompletionContext } from '@codemirror/autocomplete';
import { EditorSelection, type Extension, type Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { registerName } from '../simulator/decode';
import type { Isa } from '../workers/protocol';

type Entry = [names: string, detail: string];

const WORDS: Record<Isa, Entry[]> = {
  v1: [
    ['MOV', 'copia un valor o un registro'],
    ['MOVHI', 'cambia la mitad alta'],
    ['LI', 'constante de 32 bits o etiqueta'],
    ['LOAD', 'lee una palabra'],
    ['STORE', 'escribe una palabra'],
    ['ADD SUB AND OR XOR NOT', 'operación de la ALU'],
    ['SHL SHR SAR', 'desplazamiento'],
    ['CMP', 'compara y cambia los flags'],
    ['JMP', 'salta siempre'],
    ['JEQ JNE JLT JGE JLTU JGEU JVS JVC', 'salta según los flags'],
    ['RTI', 'termina una interrupción'],
    ['NOP', 'no hace nada'],
    ['HALT', 'detiene la máquina'],
  ],
  rv32i: [
    ['li la lui auipc mv', 'carga un valor o una dirección'],
    ['lw lh lb lhu lbu', 'lee de memoria'],
    ['sw sh sb', 'escribe en memoria'],
    ['add sub and or xor slt sltu', 'operación con registros'],
    ['addi andi ori xori slti sltiu', 'operación con una constante'],
    ['sll srl sra slli srli srai', 'desplazamiento'],
    ['beq bne blt bge bltu bgeu beqz bnez', 'salta según una comparación'],
    ['j jal jalr call ret', 'salta, llama o vuelve'],
    ['nop fence', 'sin efecto en esta máquina'],
    ['ecall ebreak', 'detiene la máquina'],
  ],
};

const REGISTERS: Record<Isa, string[]> = {
  v1: Array.from({ length: 8 }, (_, i) => registerName('v1', i)),
  rv32i: Array.from({ length: 32 }, (_, i) => registerName('rv32i', i)),
};

const instructions = (isa: Isa): Completion[] =>
  WORDS[isa].flatMap(([names, detail]) => names.split(' ').map((label) => ({ label, detail, type: 'keyword' })));

/** Labels of a program and the position where each one is defined. */
export function labelsOf(doc: Text, isa: Isa): Map<string, number> {
  const labels = new Map<string, number>();
  const definition = isa === 'v1' ? /^\s*([A-Za-z_]\w*)\s*:/ : /^\s*([\w.$]+)\s*:/;
  for (let number = 1; number <= doc.lines; number++) {
    const { from, text } = doc.line(number);
    const [whole, name] = definition.exec(text) ?? [];
    if (name && !labels.has(name)) labels.set(name, from + whole!.indexOf(name));
  }
  return labels;
}

/** An instruction at the start of a statement, and an operand after it. */
function complete(isa: Isa) {
  const words = instructions(isa);
  const registers = REGISTERS[isa].map((label): Completion => ({ label, type: 'variable' }));
  return (context: CompletionContext) => {
    const word = context.matchBefore(/[\w.$]+/);
    if (!word && !context.explicit) return null;
    const from = word?.from ?? context.pos;
    const { text, from: start } = context.state.doc.lineAt(context.pos);
    const before = text.slice(0, from - start);
    if (before.includes(isa === 'v1' ? ';' : '#')) return null;
    const first = /^\s*(?:[\w.$]+\s*:\s*)*$/.test(before);
    const labels = [...labelsOf(context.state.doc, isa).keys()].map((label): Completion => ({ label, type: 'function', detail: 'etiqueta' }));
    const options = first ? words : [...registers, ...labels];
    // A finished word needs no help.
    const finished = (typed: string) => options.some(({ label }) => label.toLowerCase() === typed.toLowerCase());
    if (word && !context.explicit && finished(word.text)) return null;
    return { from, options, validFor: (typed: string) => /^[\w.$]*$/.test(typed) && !finished(typed) };
  };
}

/** Moves to the definition of the label under the cursor. */
const goToLabel = (isa: Isa) => (view: EditorView) => {
  const { state } = view;
  const { text, from } = state.doc.lineAt(state.selection.main.head);
  const column = state.selection.main.head - from;
  const name = [...text.matchAll(/[\w.$]+/g)].find(({ index, 0: word }) => index <= column && column <= index + word.length)?.[0];
  const target = name === undefined ? undefined : labelsOf(state.doc, isa).get(name);
  if (target === undefined) return false;
  view.dispatch({ selection: EditorSelection.cursor(target), effects: EditorView.scrollIntoView(target, { y: 'center' }) });
  return true;
};

export const assembly = (isa: Isa): Extension => [
  autocompletion({ override: [complete(isa)], icons: false }),
  keymap.of([
    { key: 'Tab', run: acceptCompletion },
    { key: 'F12', run: goToLabel(isa), preventDefault: true },
  ]),
];
