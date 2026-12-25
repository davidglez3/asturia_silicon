import { useEffect, useRef } from 'react';

const INSTRUCTIONS: [string, string][] = [
  ['MOV R1, #5', 'Copia un valor o un registro'],
  ['LI R1, #0x12345678', 'Carga una constante de 32 bits o una etiqueta'],
  ['LOAD R1, [R2 + #4]', 'Lee una palabra de la RAM'],
  ['STORE R1, [R2]', 'Escribe una palabra en la RAM'],
  ['ADD, SUB, AND, OR, XOR', 'Operan: ADD R1, R2, #3'],
  ['SHL, SHR, SAR', 'Desplazan: SHL R1, R1, #2'],
  ['NOT R1, R2', 'Invierte los bits'],
  ['CMP R1, R2', 'Compara y actualiza los flags'],
  ['JMP, JEQ, JNE', 'Saltan siempre, si es igual o si es distinto'],
  ['JLT, JGE, JLTU, JGEU', 'Saltan si es menor o si es mayor o igual, con y sin signo'],
  ['JVS, JVC', 'Saltan si hay o no desbordamiento'],
  ['NOP, HALT', 'No hace nada; detiene la máquina'],
];

const RISC_V: [string, string][] = [
  ['li a0, 5; la a1, datos', 'Cargan una constante o una dirección'],
  ['lw, lh, lb, lhu, lbu', 'Leen 4, 2 o 1 bytes: lw a0, 4(sp)'],
  ['sw, sh, sb', 'Escriben 4, 2 o 1 bytes: sb a0, 0(a1)'],
  ['add, sub, and, or, xor', 'Operan: add a0, a1, a2; addi a0, a1, 3'],
  ['sll, srl, sra', 'Desplazan: slli a0, a0, 2'],
  ['slt, sltu', 'Dan 1 si es menor, con y sin signo'],
  ['beq, bne, blt, bge', 'Comparan dos registros y saltan: beq a0, a1, fin'],
  ['call f, ret, j fin', 'Llaman a una función, vuelven y saltan'],
  ['ebreak, ecall', 'Detienen la máquina'],
];

const SHORTCUTS: [string, string][] = [
  ['F8', 'Ejecutar o pausar'],
  ['F9', 'Avanzar una microfase'],
  ['Mayús + F9', 'Avanzar un ciclo'],
  ['F10', 'Avanzar una instrucción'],
  ['Alt + 1 a Alt + 6', 'Cambiar de espacio de trabajo'],
  ['Ctrl + Intro', 'Ensamblar'],
  ['Ctrl + F', 'Buscar y sustituir en el archivo'],
  ['Ctrl + Espacio', 'Ver sugerencias; Tab acepta una'],
  ['F12', 'Ir a la definición de la etiqueta'],
  ['F7', 'Poner o quitar un breakpoint en la línea del editor'],
];

export function HelpDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  return (
    <dialog ref={dialog} onCancel={onClose} onClose={() => !dialog.current?.open && onClose()} aria-labelledby="ayuda">
      <header>
        <h2 id="ayuda">Ayuda</h2>
        <button onClick={onClose}>Cerrar</button>
      </header>
      {import.meta.env.VITE_PREVIEW && (
        <p>
          <strong>Esto es una vista previa.</strong> Es una versión de prueba, sin terminar. Tus
          proyectos solo se guardan en este navegador y no pasarán a la dirección definitiva:
          expórtalos si quieres conservarlos.
        </p>
      )}
      <h3>Cómo empezar</h3>
      <p>
        Abre un ejemplo y pulsa «Microfase» varias veces: verás qué parte de la máquina actúa en cada
        paso. Cuando lo entiendas, pulsa «Ejecutar». Selecciona cualquier componente para saber qué
        hace.
      </p>
      <h3>Espacios de trabajo</h3>
      <p>
        Cada espacio ordena la misma máquina para una tarea y recuerda sus paneles, tamaños, vista y cámara. El
        programa, la ejecución y el componente elegido son comunes a todos. «Paneles» añade o quita partes, y los
        separadores cambian su tamaño con el ratón o con las flechas.
      </p>
      <h3>Atajos de teclado</h3>
      <dl className="pairs">
        {SHORTCUTS.map(([key, action]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      <h3>Instrucciones de AsturIA v1</h3>
      <dl className="pairs">
        {INSTRUCTIONS.map(([syntax, meaning]) => (
          <div key={syntax}>
            <dt>
              <code>{syntax}</code>
            </dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
      <p>
        Los comentarios empiezan por <code>;</code> y las etiquetas terminan en <code>:</code>. Las
        directivas <code>.org</code> y <code>.word</code> colocan datos en la memoria.
      </p>
      <h3>Instrucciones de RISC-V</h3>
      <p>
        Se eligen en «Arquitectura». Es el juego RV32I completo, con la sintaxis de GNU: puedes pegar lo que
        genera un compilador con <code>-march=rv32i</code> o abrir un ejecutable ELF. Los comentarios empiezan
        por <code>#</code>. La pila no está preparada: el programa debe dar un valor a <code>sp</code>.
      </p>
      <dl className="pairs">
        {RISC_V.map(([syntax, meaning]) => (
          <div key={syntax}>
            <dt>
              <code>{syntax}</code>
            </dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
      <h3>Procesadores</h3>
      <ul>
        <li>
          <strong>Multiciclo:</strong> termina una instrucción antes de empezar la siguiente.
        </li>
        <li>
          <strong>Pipeline:</strong> reparte el trabajo en cinco etapas y solapa las instrucciones. Usa
          forwarding: pasa un resultado a quien lo necesita antes de guardarlo en su registro.
        </li>
        <li>
          <strong>Pipeline sin forwarding:</strong> cada instrucción espera a que sus datos estén en los
          registros. Compara los ciclos con los del anterior.
        </li>
      </ul>
      <p>El resultado del programa es el mismo; solo cambia cuántos ciclos tarda. La excepción son los programas
        que consultan la consola o el temporizador, porque lo que leen depende del ciclo.</p>
      <h3>Caché y periféricos</h3>
      <p>
        El botón «Máquina» cambia el procesador, la RAM y las cachés, cada una con su tamaño, línea y vías.
        Compara los ciclos con y sin ellas, sobre todo cuando la RAM tiene espera. La consola, el temporizador y la pantalla se manejan leyendo y escribiendo en memoria;
        hay ejemplos para las dos arquitecturas.
      </p>
      <h3>Puertas y transistores</h3>
      <p>
        Los botones «Puertas» y «Transistores» abren circuitos pequeños con los que se construye una CPU.
        Son laboratorios aparte: no están conectados al programa que ejecuta el ordenador.
      </p>
      <h3>Qué es exacto y qué no</h3>
      <ul>
        <li>
          <strong>Exacto:</strong> registros, flags, memoria, buses y resultados siguen al pie de la
          letra la arquitectura elegida: una educativa propia de 32 bits, o RV32I de RISC-V.
        </li>
        <li>
          <strong>Modelo temporal:</strong> los ciclos y las microfases ordenan lo que ocurre; no miden
          tiempos reales.
        </li>
        <li>
          <strong>Aproximado:</strong> las tensiones, corrientes y tiempos de los transistores.
        </li>
        <li>
          <strong>Conceptual:</strong> la forma, el tamaño y la posición de las piezas. Las animaciones
          muestran datos lógicos, no electrones.
        </li>
      </ul>
    </dialog>
  );
}
