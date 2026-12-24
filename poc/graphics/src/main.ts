import { Group, Mesh, Scene, Vector3, type Material, type Object3D } from 'three';
import { Board } from '../../../apps/web/src/rendering/board';
import { createMaterials } from '../../../apps/web/src/rendering/materials';
import { Stage, type Mood } from '../../../apps/web/src/rendering/stage';
import { CATALOG, type PartId } from './catalog';
import { BOARD_AT, buildParts, nameMaterials, ownMaterials } from './parts';

const MOOD: Mood = {
  background: ['#7d868e', '#23292e'],
  exposure: 1.9,
  environment: 0.85,
  key: { from: new Vector3(0.35, 0.75, 1), intensity: 2.6, size: 0.24 },
  dome: 1.7,
  front: 0.6,
  aperture: 0.0016,
};
const VIEWS: Record<string, Vector3> = { Libre: new Vector3(0.62, 0.32, 1), Lateral: new Vector3(0, 0, 1), Trasera: new Vector3(-1, 0.25, 0.75), Frontal: new Vector3(1, 0.2, 0.35), Superior: new Vector3(0, 1, 0.25) };
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const host = element('view');
const query = new URLSearchParams(location.search);

const scene = new Scene();
const parts = new Map<PartId, Group>();
const materials = createMaterials();
const own = ownMaterials();
nameMaterials(materials, own);
const marks: Record<string, number> = {};
const time = async (name: string, work: () => unknown) => {
  const start = performance.now();
  await work();
  marks[name] = performance.now() - start;
};

/** The board of the application, hung from the tray. */
function hangBoard(): Group {
  const board = new Board();
  const group = new Group();
  board.setDetail('system');
  // Only the real parts: neither the table nor the functional view.
  for (const child of [...board.scene.children]) if (child.visible && child.type === 'Group') group.add(child);
  group.rotation.x = Math.PI / 2;
  group.position.set(BOARD_AT.x, BOARD_AT.y, 0);
  return new Group().add(group);
}

const stage = new Stage(host, scene, {
  label: 'Ordenador en 3D. Usa la lista de piezas para seleccionar con el teclado.',
  minDistance: 8, maxDistance: 220, mood: MOOD, key: null,
  shadow: { centre: new Vector3(8, -4, 7), radius: 40 },
  pickable: () => { const found: Object3D[] = []; scene.traverseVisible((o) => { if (o instanceof Mesh && o.userData.part && o.userData.part !== 'glass') found.push(o); }); return found; },
  pick: (object) => select(object.userData.part as PartId),
  camera: () => {}, animate: () => false,
  lost: () => { host.textContent = 'La tarjeta gráfica ha dejado de responder.'; },
});

await time('build', async () => {
  if (query.has('glb')) {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('meshoptimizer')]);
    const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/pc.glb');
    const known: Record<string, Material> = { ...materials, ...own };
    // The grain is not in the file: the materials of the application are used.
    model.traverse((o) => { if (o instanceof Mesh) { const material = known[(o.material as Material).name]; if (material) o.material = material; o.castShadow = o.receiveShadow = true; } });
    for (const child of [...model.children]) parts.set(child.name as PartId, child as Group);
  } else {
    for (const [id, group] of Object.entries(buildParts(materials, own, query.get('detail') === 'low' ? 0 : 1))) parts.set(id as PartId, group);
  }
});
if (!query.has('noboard')) await time('board', () => parts.set('board', hangBoard()));
for (const [id, group] of parts) {
  group.name = id;
  group.traverse((o) => { o.userData.part = id; });
  scene.add(group);
}

let selected: PartId = 'board';
let isolated = false;
function select(id: PartId): void {
  selected = id;
  const entry = CATALOG.find((item) => item.id === id)!;
  for (const button of document.querySelectorAll<HTMLButtonElement>('#list button')) button.setAttribute('aria-pressed', String(button.dataset.id === id));
  const rows: [string, string][] = [
    ['Categoría', entry.category],
    ['Medidas', `${entry.size.map((n) => n.toLocaleString('es')).join(' × ')} cm`],
    ['Materiales', entry.materials.join(', ')],
    ['Se conecta con', entry.connects.map((other) => CATALOG.find((item) => item.id === other)!.name).join(', ')],
    ['Simulación', entry.simulation === 'motor' ? 'En la aplicación muestra datos del motor; aquí, no' : 'Ilustración, sin simulación'],
    ['Procedencia', entry.source],
  ];
  const [title, about, list] = [document.createElement('h2'), document.createElement('p'), document.createElement('dl')];
  title.textContent = entry.name;
  about.textContent = entry.about;
  for (const [name, text] of rows) { const [dt, dd] = [document.createElement('dt'), document.createElement('dd')]; dt.textContent = name; dd.textContent = text; list.append(dt, dd); }
  element('info').replaceChildren(title, about, list);
  show();
}
function show(): void {
  const glass = element('glass').getAttribute('aria-pressed') === 'true';
  for (const [id, group] of parts) group.visible = (!isolated || id === selected) && (id !== 'glass' || glass || (isolated && selected === 'glass'));
  stage.added();
}
const view = (name: string) => stage.moveTo(stage.framing([new Vector3(-9, -26, -3), new Vector3(29, 13, 16)], VIEWS[name]!, 1.02));

for (const { id, name } of CATALOG) {
  const [item, button] = [document.createElement('li'), document.createElement('button')];
  button.textContent = name;
  button.dataset.id = id;
  button.onclick = () => select(id);
  item.append(button);
  element('list').append(item);
}
for (const name of Object.keys(VIEWS)) { const button = document.createElement('button'); button.textContent = name; button.onclick = () => view(name); element('views').append(button); }
element<HTMLInputElement>('explode').oninput = ({ target }) => {
  const share = Number((target as HTMLInputElement).value) / 100;
  for (const { id, apart } of CATALOG) parts.get(id)?.position.copy(apart).multiplyScalar(share);
  parts.get('fans')?.getObjectByName('rear')?.position.setX(-6.2 - 29 * share);
  stage.added();
};
for (const id of ['glass', 'isolate']) element(id).onclick = ({ currentTarget }) => {
  const button = currentTarget as HTMLButtonElement;
  button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
  if (id === 'isolate') isolated = button.getAttribute('aria-pressed') === 'true';
  show();
};

select('board');
await time('compile', () => stage.open());
stage.moveTo(stage.framing([new Vector3(-9, -26, -3), new Vector3(29, 13, 16)], VIEWS.Libre!, 1.02), false);
stage.complete();
let triangles = 0;
scene.traverse((o) => { if (o instanceof Mesh) triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3; });
Object.assign(window, {
  poc: {
    marks, triangles,
    /** For the script that makes the file: what is not the board. */
    async export(): Promise<string> {
      const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
      const root = new Group();
      for (const [id, group] of parts) if (id !== 'board') { group.visible = true; root.add(group.clone()); }
      const file = (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
      let text = '';
      const bytes = new Uint8Array(file);
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(text);
    },
  },
});
host.dataset.ready = 'true';
