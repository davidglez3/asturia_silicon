import { Vector3 } from 'three';

/** Entry of the library of components, as asked by the specification. */
export interface Entry {
  id: PartId;
  name: string;
  category: string;
  /** Width, height and depth in cm. */
  size: [number, number, number];
  materials: string[];
  connects: PartId[];
  about: string;
  /** What the application really simulates of it. */
  simulation: 'motor' | 'ninguna';
  source: string;
  /** Where it goes when the parts are separated. */
  apart: Vector3;
}

export type PartId = 'case' | 'glass' | 'board' | 'cooler' | 'gpu' | 'psu' | 'fans' | 'ssd' | 'cables';

const OWN = 'Modelo propio generado por código, MIT';

export const CATALOG: Entry[] = [
  { id: 'case', name: 'Chasis', category: 'Estructura', size: [38, 38, 19.5], materials: ['acero pintado'], connects: ['board', 'psu', 'fans', 'ssd'], about: 'Sujeta las piezas, las une a masa y conduce el aire de delante hacia atrás.', simulation: 'ninguna', source: OWN, apart: new Vector3(0, 0, -16) },
  { id: 'glass', name: 'Panel lateral', category: 'Estructura', size: [38, 38, 0.4], materials: ['vidrio templado'], connects: ['case'], about: 'Cierra el chasis. Sin él, el aire no sigue el recorrido previsto.', simulation: 'ninguna', source: OWN, apart: new Vector3(0, 0, 26) },
  { id: 'board', name: 'Placa base micro-ATX', category: 'Placa', size: [24.4, 24.4, 4], materials: ['fibra de vidrio', 'cobre', 'estaño'], connects: ['cooler', 'gpu', 'psu', 'ssd'], about: 'Une procesador, memoria y periféricos. Es la misma placa de la aplicación.', simulation: 'motor', source: 'apps/web/src/rendering, MIT', apart: new Vector3(0, 0, 0) },
  { id: 'cooler', name: 'Disipador de la CPU', category: 'Refrigeración', size: [8, 12, 14.5], materials: ['aluminio', 'cobre niquelado'], connects: ['board'], about: 'Los tubos llevan el calor de la base a las aletas y el ventilador lo expulsa hacia atrás.', simulation: 'ninguna', source: OWN, apart: new Vector3(0, 3, 13) },
  { id: 'gpu', name: 'Tarjeta gráfica', category: 'Expansión', size: [25, 4.6, 12], materials: ['plástico', 'aluminio', 'fibra de vidrio'], connects: ['board', 'psu'], about: 'Se conecta a la ranura PCIe. Un cable directo desde la fuente le da la potencia que la ranura no puede dar.', simulation: 'ninguna', source: OWN, apart: new Vector3(4, -6, 15) },
  { id: 'psu', name: 'Fuente de alimentación', category: 'Alimentación', size: [14, 8.6, 15], materials: ['acero pintado'], connects: ['board', 'gpu', 'ssd'], about: 'Convierte la corriente alterna de la red en 12, 5 y 3,3 voltios de continua.', simulation: 'ninguna', source: OWN, apart: new Vector3(-6, -13, 6) },
  { id: 'fans', name: 'Ventiladores', category: 'Refrigeración', size: [2.5, 12, 12], materials: ['plástico'], connects: ['case', 'board'], about: 'Los delanteros meten aire frío y el trasero saca el caliente.', simulation: 'ninguna', source: OWN, apart: new Vector3(13, 0, 0) },
  { id: 'ssd', name: 'Unidad SSD de 2,5"', category: 'Almacenamiento', size: [7, 10, 0.7], materials: ['aluminio'], connects: ['board', 'psu'], about: 'Guarda los datos sin alimentación, en celdas de memoria flash.', simulation: 'ninguna', source: OWN, apart: new Vector3(10, 7, 6) },
  { id: 'cables', name: 'Cables de alimentación', category: 'Alimentación', size: [22, 20, 12], materials: ['cobre', 'PVC'], connects: ['psu', 'board', 'gpu'], about: 'Llevan la corriente de la fuente a la placa, al procesador y a la tarjeta gráfica.', simulation: 'ninguna', source: OWN, apart: new Vector3(0, 0, 6) },
];
