import {
  AgXToneMapping,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  OneMinusSrcAlphaFactor,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Spherical,
  ShaderMaterial,
  SrcAlphaFactor,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Labels } from './labels';

const FLIGHT_MS = 900;
export const CUT_MS = 220;
const MAX_PIXEL_RATIO = 2;
/** Images averaged while nothing moves: they give soft shadows, occlusion,
 * depth of field and smooth edges. */
const SAMPLES = 72;
/** Without a fast graphics card there are fewer: each image is slow. */
const FEW = 12;
const SLOW_MS = 45;
/** Without any graphics card the processor draws, and the page has to go on
 * answering: small images, few of them, and as much rest as work. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i;
const SOFTWARE_SAMPLES = 3;
const SOFTWARE_PIXEL_RATIO = 0.5;
const MAX_REST_MS = 250;
/** When only the data changes, how much of the average is kept. */
const HISTORY = 10;
/** Images until the previous data has disappeared from the average. */
const SETTLING_MS = 300;
const FADE_MS = 55;
/** Changes closer than this are a stream; it is over when they stop. */
const STREAM_MS = 120;
/** Shortest time between images of a stream of data. */
const STREAM_FRAME_MS = 30;

export interface Pose {
  position: Vector3;
  target: Vector3;
}

/** Light and background of a scene. */
export interface Mood {
  /** Centre and edge of the background. */
  background: [string, string];
  exposure: number;
  /** Reflections and even light. */
  environment: number;
  /** Direction towards the main light, its strength and its apparent size. */
  key: { from: Vector3; intensity: number; size: number };
  /** Light of the whole room, which leaves the corners dark. */
  dome: number;
  /** Light from the side of the viewer, for scenes seen from the front. */
  front?: number;
  /** Lens opening in relation to the distance: blurs what is not in focus. */
  aperture: number;
}

export interface StageOptions {
  label: string;
  minDistance: number;
  maxDistance: number;
  mood: Mood;
  /** Centre and half of the side of the area with shadows. */
  shadow: { centre: Vector3; radius: number };
  pick(object: Object3D): void;
  pickable(): Object3D[];
  /** The camera moved or the proportions changed. */
  camera(): void;
  /** Moves what is animated; returns whether something is still moving. */
  animate(now: number): boolean;
  /** Where the names of numbered callouts go. */
  key?: HTMLElement | null;
  /** The graphics context was lost. */
  lost(): void;
}

/** Lets the browser attend to everything else for a moment. */
export function breathe(delay = 0): Promise<void> {
  return new Promise((resolve) => {
    if (delay > 0) {
      setTimeout(resolve, delay);
      return;
    }
    // Browsers delay repeated timers; messages, no.
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Photographic studio: a dim room with large soft panels, which is what metals
 * and polished surfaces reflect. */
function studio(): Scene {
  const scene = new Scene();
  const box = new BoxGeometry(1, 1, 1);
  const panel = (intensity: number, tint: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new Mesh(box, new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(intensity) }));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    scene.add(mesh);
  };
  const room = new Mesh(box, new MeshBasicMaterial({ color: new Color(0.17, 0.17, 0.175), side: BackSide }));
  room.scale.set(24, 16, 24);
  scene.add(room);
  // Narrow strips instead of a whole bright ceiling: surfaces show gradients.
  panel(9, 0xfff4e4, -5.5, 7.4, -7.5, 6, 0.2, 2.4);
  panel(5, 0xffffff, 4.5, 7.4, -3, 1.4, 0.2, 9);
  panel(3, 0xf4f7ff, -3, 7.4, 4.5, 7, 0.2, 1.4);
  panel(3, 0xe9f1ff, -11.6, 1.5, 1, 0.2, 5, 9);
  panel(4.5, 0xffecd8, 11.6, 2, -5, 0.2, 5, 4);
  panel(1.6, 0xffffff, 1, 2, 11.6, 9, 3, 0.2);
  return scene;
}

function disposeScene(scene: Scene): void {
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    (object.material as MeshBasicMaterial).dispose();
  });
}

function gradient([centre, edge]: [string, string]): CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const fade = context.createRadialGradient(128, 138, 10, 128, 128, 185);
  fade.addColorStop(0, centre);
  fade.addColorStop(1, edge);
  context.fillStyle = fade;
  context.fillRect(0, 0, 256, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Evenly spread points: the average improves with each new one. */
const spread = (index: number, step: number) => (0.5 + index * step) % 1;

/** Canvas, light, camera, labels and pointer of a 3D view. It draws only when
 * something changes, and then refines the image until it is finished. */
export class Stage {
  readonly camera = new PerspectiveCamera(28, 1, 0.1, 300);
  readonly controls: OrbitControls;
  readonly labels: Labels;
  readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly renderer: WebGLRenderer;
  private readonly image = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  private readonly average = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly blend = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { image: { value: null }, weight: { value: 1 } },
      vertexShader: VERTEX,
      // Tiny reflections far brighter than the rest would leave specks.
      fragmentShader: `uniform sampler2D image; uniform float weight; varying vec2 vUv;
        void main() { gl_FragColor = vec4(min(texture2D(image, vUv).rgb, vec3(5.0)), weight); }`,
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  private readonly output = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { image: { value: null } },
      vertexShader: VERTEX,
      fragmentShader: `uniform sampler2D image; varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          gl_FragColor = vec4(texture2D(image, vUv).rgb * (1.0 - 0.45 * dot(p, p)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // Contrast and saturation of a photograph.
          float grey = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 rich = max(mix(vec3(grey), gl_FragColor.rgb, 1.42), 0.0);
          gl_FragColor.rgb = mix(rich, rich * rich * (3.0 - 2.0 * rich), 0.62);
          // Hides the steps of soft gradients.
          gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        }`,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private readonly environment: WebGLRenderTarget;
  private readonly background: CanvasTexture | null;
  private readonly key: DirectionalLight;
  private readonly dome: DirectionalLight;
  private readonly resize: ResizeObserver;
  private frame = 0;
  private cutting = 0;
  private frames = 0;
  private changes = 0;
  /** Images in the average. */
  private count = 0;
  /** When the data changed, and until when the old image is fading. */
  private changed = 0;
  private settled = 0;
  private previous = 0;
  /** The data does not stop changing: refining each image would be wasted, and
   * would take time from the simulation. */
  private streaming = false;
  /** The machine is running: data will keep changing. */
  private running = false;
  private pause = 0;
  /** Something moves: every image counts. */
  private eager = false;
  private aperture: number;
  private samples = SAMPLES;
  private readonly software: boolean;
  /** The last image, while it is being drawn, and until when to rest. */
  private fence: WebGLSync | null = null;
  private rest = 0;
  /** When the current average began. */
  private began = 0;
  private sequence = 0;
  private dirty = true;
  /** The shaders are ready; null if their compilation has not started. */
  private opened = false;
  private completed = false;
  private disposed = false;
  private hidden = false;
  private resized = false;
  /** The shadows are those of the still light and of what is shown. */
  private shaded = false;
  /** Programs that have already been asked for their uniforms. */
  private readonly known = new WeakSet<object>();
  private flight: { from: Pose; to: Pose; start: number; end: () => void } | null = null;
  private pointerDown: { x: number; y: number } | null = null;

  /** Throws if WebGL2 is not available. */
  constructor(
    private readonly host: HTMLElement,
    private readonly scene: Scene,
    private readonly options: StageOptions,
  ) {
    const { mood, shadow } = options;
    this.labels = new Labels(options.key);
    this.aperture = mood.aperture;
    const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer = renderer;
    const context = renderer.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    this.software = SOFTWARE.test(String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)));
    if (this.software) {
      this.samples = SOFTWARE_SAMPLES;
      this.image.samples = 0;
    }
    host.dataset.software = String(this.software);
    renderer.setPixelRatio(this.software ? SOFTWARE_PIXEL_RATIO : Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    // Asking for errors would wait for each shader.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.toneMapping = AgXToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    const generator = new PMREMGenerator(renderer);
    const room = studio();
    this.environment = generator.fromScene(room, 0.02);
    generator.dispose();
    disposeScene(room);
    scene.environment = this.environment.texture;

    const light = (size: number) => {
      const lamp = new DirectionalLight(0xffffff, 1);
      const { radius, centre } = shadow;
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(size, size);
      lamp.shadow.normalBias = 0.0025 * radius;
      lamp.shadow.bias = -0.0004;
      Object.assign(lamp.shadow.camera, {
        left: -radius, right: radius, top: radius, bottom: -radius, near: radius * 0.5, far: radius * 5.5,
      });
      lamp.target.position.copy(centre);
      scene.add(lamp, lamp.target);
      return lamp;
    };
    this.key = light(this.software ? 512 : 2048);
    this.key.color.set(0xfff1df);
    this.dome = light(this.software ? 256 : 1024);
    this.dome.color.set(0xe9f1ff);
    if (mood.front) {
      const fill = new DirectionalLight(0xffffff, mood.front);
      fill.position.set(-0.25, 0.3, 1);
      scene.add(fill);
    }
    this.background = gradient(mood.background);
    scene.background = this.background ?? new Color(mood.background[1]);
    renderer.toneMappingExposure = mood.exposure;
    scene.environmentIntensity = mood.environment;

    const canvas = renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', options.label);
    host.append(canvas, this.labels.root);

    this.controls = new OrbitControls(this.camera, canvas);
    // Inertia advances with each image: with few of them it would last for long.
    this.controls.enableDamping = !this.reducedMotion.matches && !this.software;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = options.minDistance;
    this.controls.maxDistance = options.maxDistance;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('change', this.onCamera);
    this.controls.addEventListener('start', this.stopFlight);
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', this.onKey);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('webglcontextlost', this.onLost);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  /** Adapts to the size of the page. */
  fit(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width === 0 || height === 0) return;
    this.resized = true;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.onCamera();
  }

  /** Together with the next image: changing the size empties the canvas. */
  private applySize(): void {
    this.resized = false;
    this.renderer.setSize(this.host.clientWidth, this.host.clientHeight);
    const { width, height } = this.renderer.getDrawingBufferSize(new Vector2());
    this.image.setSize(width, height);
    this.average.setSize(width, height);
  }

  /** While the machine runs the light stays still, and the image is refined
   * when it stops: otherwise the shadows would tremble. */
  setRunning(running: boolean): void {
    if (running === this.running) return;
    this.running = running;
    this.request();
  }

  /** Out of the page nothing is drawn, but everything stays ready. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.cancel();
      cancelAnimationFrame(this.frame);
      clearTimeout(this.pause);
      this.frame = 0;
      this.streaming = false;
    } else {
      this.fit();
      this.restart();
    }
  }

  /** The data changed, but not the point of view. */
  invalidate(): void {
    const now = performance.now();
    this.streaming = now - this.changed < STREAM_MS;
    if (this.reducedMotion.matches) this.count = 0;
    if (this.count > 0) this.settled = now + SETTLING_MS;
    this.changed = now;
    this.count = Math.min(this.count, HISTORY);
    this.dirty = true;
    this.request();
  }

  /** Something appeared or disappeared: the average is no longer valid. */
  restart(): void {
    this.shaded = false;
    this.again();
  }

  private again(): void {
    this.count = 0;
    this.eager = true;
    this.settled = 0;
    this.invalidate();
  }

  /** Changes the light, for example when a different scale is shown. */
  setMood({ background, exposure, environment, aperture }: Pick<Mood, 'background' | 'exposure' | 'environment' | 'aperture'>): void {
    const context = (this.background?.image as HTMLCanvasElement | undefined)?.getContext('2d');
    if (context && this.background) {
      const next = gradient(background);
      if (next) context.drawImage(next.image as HTMLCanvasElement, 0, 0);
      next?.dispose();
      this.background.needsUpdate = true;
    }
    this.renderer.toneMappingExposure = exposure;
    this.scene.environmentIntensity = environment;
    this.aperture = aperture;
    this.restart();
  }

  moveTo(to: Pose, animated = true, end: () => void = () => {}): void {
    if (!animated || this.reducedMotion.matches) {
      this.flight = null;
      this.place(to);
      end();
      return;
    }
    const from = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.flight = { from, to, start: performance.now(), end };
    this.request();
  }

  /** Changes what is shown while the image is dark: the two scales are not
   * the same space, so the camera does not pretend to travel between them. */
  cut(change: () => void): void {
    if (this.reducedMotion.matches) {
      change();
      return;
    }
    const canvas = this.renderer.domElement;
    clearTimeout(this.cutting);
    canvas.style.opacity = '0';
    this.labels.root.style.opacity = '0';
    this.cutting = window.setTimeout(() => {
      change();
      canvas.style.opacity = this.labels.root.style.opacity = '';
    }, CUT_MS);
  }

  /** Forgets the flight and the cut in progress. */
  cancel(): void {
    this.flight = null;
    clearTimeout(this.cutting);
    this.renderer.domElement.style.opacity = this.labels.root.style.opacity = '';
  }

  /** Ends the flight where the camera is. */
  land(): void {
    this.stopFlight();
  }

  /** Gets an object ready before it is added, so that drawing it for the first
   * time does not stop the page: the browser compiles in parallel. */
  async prepare(object: Object3D): Promise<void> {
    const { renderer } = this;
    object.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      for (const value of Object.values(item.material as Material)) if (value instanceof Texture) renderer.initTexture(value);
    });
    renderer.setRenderTarget(this.image);
    renderer.compile(object, this.camera, this.scene);
    renderer.setRenderTarget(null);
    await this.programs();
  }

  /** Lets the drawing begin. */
  async open(): Promise<void> {
    for (const [quad, target] of [[this.blend, this.average], [this.output, null]] as const) {
      this.renderer.setRenderTarget(target);
      this.renderer.compile(new Mesh(undefined, quad.material as Material), this.camera);
    }
    await this.prepare(this.scene);
    if (this.disposed) return;
    this.opened = true;
    this.request();
  }

  /** Until then, no image is considered finished. */
  complete(): void {
    if (this.disposed) return;
    this.completed = true;
    this.invalidate();
  }

  /** Something was added: only the shadows depend on it. */
  added(): void {
    this.shaded = false;
    if (this.opened) this.restart();
  }

  private async programs(): Promise<void> {
    type Program = { isReady(): boolean; getUniforms(): unknown };
    for (const program of Array.from((this.renderer.info.programs ?? []) as unknown as Program[])) {
      if (this.known.has(program)) continue;
      while (!program.isReady()) {
        await breathe(4);
        if (this.disposed) return;
      }
      program.getUniforms();
      this.known.add(program);
    }
  }

  /** Pose from a direction in which all the corners of a box are visible. */
  framing([a, b]: [Vector3, Vector3], direction: Vector3, margin: number): Pose {
    const target = a.clone().add(b).multiplyScalar(0.5);
    const back = direction.clone().normalize();
    const right = new Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const vertical = Math.tan((this.camera.fov * Math.PI) / 360);
    const horizontal = vertical * this.camera.aspect;
    let distance = 0;
    for (const x of [a.x, b.x]) {
      for (const y of [a.y, b.y]) {
        for (const z of [a.z, b.z]) {
          const corner = new Vector3(x, y, z).sub(target);
          const across = Math.max(Math.abs(corner.dot(right)) / horizontal, Math.abs(corner.dot(up)) / vertical);
          distance = Math.max(distance, corner.dot(back) + across * margin);
        }
      }
    }
    const { minDistance, maxDistance } = this.controls;
    const length = Math.min(maxDistance, Math.max(minDistance, distance));
    return { target, position: back.multiplyScalar(length).add(target) };
  }

  /** Point that the camera looks at. */
  get target(): Vector3 {
    return this.controls.target;
  }

  /** Camera movements available without a pointer. */
  orbit(angle: number, tilt = 0): void {
    const { position, target } = this.aimed();
    const offset = new Spherical().setFromVector3(position.sub(target));
    offset.theta += angle;
    offset.phi = Math.min(this.controls.maxPolarAngle, Math.max(0.02, offset.phi + tilt));
    this.moveTo({ position: new Vector3().setFromSpherical(offset).add(target), target });
  }

  zoom(factor: number): void {
    const { minDistance, maxDistance } = this.controls;
    const { position, target } = this.aimed();
    const offset = position.sub(target);
    offset.setLength(Math.min(maxDistance, Math.max(minDistance, offset.length() * factor)));
    this.moveTo({ position: offset.add(target), target });
  }

  /** Where the camera is, or where it is going: quick orders add up. */
  aimed(): Pose {
    const { position, target } = this.flight?.to ?? { position: this.camera.position, target: this.controls.target };
    return { position: position.clone(), target: target.clone() };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.cutting);
    clearTimeout(this.pause);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('keydown', this.onKey);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('webglcontextlost', this.onLost);
    this.resize.disconnect();
    this.controls.dispose();
    this.scene.environment = null;
    this.scene.background = null;
    for (const quad of [this.blend, this.output]) {
      (quad.material as ShaderMaterial).dispose();
      quad.dispose();
    }
    for (const resource of [this.environment, this.background, this.image, this.average, this.key, this.dome]) resource?.dispose();
    this.renderer.dispose();
    // Browsers allow few contexts: do not wait for garbage collection.
    this.renderer.forceContextLoss();
    canvas.remove();
    this.labels.root.remove();
  }

  /** Where the controls cover the drawing. */
  private covered(): { x: number; y: number; w: number; h: number }[] {
    const { left, top } = this.host.getBoundingClientRect();
    const controls = this.host.closest('.viewport, .cell3d')?.querySelectorAll('.views, .camera, .about') ?? [];
    return Array.from(controls, (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x: x - left, y: y - top, w: width, h: height };
    }).filter(({ x, y, w, h }) => w > 0 && x < this.host.clientWidth && y < this.host.clientHeight && x + w > 0 && y + h > 0);
  }

  private request(): void {
    if (this.hidden) return;
    this.frame ||= requestAnimationFrame(this.draw);
  }

  private place({ position, target }: Pose): void {
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.controls.update();
    this.onCamera();
  }

  private readonly stopFlight = () => {
    const { flight } = this;
    this.flight = null;
    flight?.end();
  };

  private readonly onCamera = () => {
    // Depth is imprecise if the range starts much closer than the scene: layers
    // of a board, tenths of a millimetre apart, would show through each other.
    const near = Math.max(0.1, this.camera.position.distanceTo(this.controls.target) * 0.05);
    if (Math.abs(near / this.camera.near - 1) > 0.05) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.options.camera();
    this.again();
  };

  /** Arrows turn the view and the signs change the distance. */
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = Math.PI / 12;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.orbit(-step),
      ArrowRight: () => this.orbit(step),
      ArrowUp: () => this.orbit(0, -step),
      ArrowDown: () => this.orbit(0, step),
      '+': () => this.zoom(0.8),
      '-': () => this.zoom(1.25),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    this.pointerDown = { x: event.clientX, y: event.clientY };
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    const start = this.pointerDown;
    this.pointerDown = null;
    // Dragging moves the camera; only a click selects.
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    const pointer = new Vector2(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
    const ray = new Raycaster();
    ray.setFromCamera(pointer, this.camera);
    const hit = ray.intersectObjects(this.options.pickable(), false)[0];
    if (hit) this.options.pick(hit.object);
  };

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.options.lost();
  };

  /** Moves the lights and the lens slightly, differently in every image. */
  private vary(first: boolean): void {
    const { mood, shadow } = this.options;
    const index = ++this.sequence;
    const [a, b, c, d] = [0.7548776662, 0.569840291, 0.8191725134, 0.6710436067].map((step) => spread(index, step)) as [number, number, number, number];
    const aim = (light: DirectionalLight, direction: Vector3) =>
      light.position.copy(direction).setLength(shadow.radius * 3).add(shadow.centre);

    const from = mood.key.from.clone().normalize();
    const side = new Vector3(0, 1, 0).cross(from).normalize();
    const up = from.clone().cross(side);
    const reach = first ? 0 : Math.sqrt(a) * mood.key.size;
    aim(this.key, from.addScaledVector(side, reach * Math.cos(b * 2 * Math.PI)).addScaledVector(up, reach * Math.sin(b * 2 * Math.PI)));
    this.key.intensity = mood.key.intensity;
    this.key.shadow.radius = first ? 6 : 1.5;

    const height = Math.sqrt(1 - 0.94 * c);
    const flat = Math.sqrt(1 - height * height);
    aim(this.dome, first ? new Vector3(0.25, 1, 0.35) : new Vector3(flat * Math.cos(d * 2 * Math.PI), height, flat * Math.sin(d * 2 * Math.PI)));
    this.dome.intensity = mood.dome;
    this.dome.shadow.radius = first ? 9 : 2;
    // From the point of view of the light nothing changes when the camera moves.
    this.renderer.shadowMap.needsUpdate = !first || !this.shaded;
    this.shaded = first;
  }

  /** Asking for images faster than they are drawn would block the page. */
  private busy(now: number): boolean {
    if (this.fence) {
      const context = this.renderer.getContext() as WebGL2RenderingContext;
      if (context.getSyncParameter(this.fence, context.SYNC_STATUS) !== context.SIGNALED && !context.isContextLost()) return true;
      context.deleteSync(this.fence);
      this.fence = null;
      // Seen late if nothing was asked for meanwhile: that was not work.
      this.rest = now + Math.min(now - this.previous, MAX_REST_MS);
    }
    return now < this.rest;
  }

  private readonly draw = () => {
    this.frame = 0;
    if (!this.opened) return;
    const now = performance.now();
    if (this.software && this.busy(now)) {
      this.request();
      return;
    }
    if ((this.streaming || this.running) && !this.eager && !this.flight && now - this.previous < STREAM_FRAME_MS) {
      this.request();
      return;
    }
    if (this.flight) {
      const { from, to, start, end } = this.flight;
      const linear = Math.min(1, Math.max(0, (now - start) / FLIGHT_MS));
      const eased = linear * linear * linear * (linear * (6 * linear - 15) + 10);
      if (linear === 1) this.flight = null;
      const target = from.target.clone().lerp(to.target, eased);
      // Around the target, not through it.
      const [a, b] = [from, to].map((pose) => new Spherical().setFromVector3(pose.position.clone().sub(pose.target))) as [Spherical, Spherical];
      const turn = Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta));
      const between = (p: number, q: number) => p + (q - p) * eased;
      const offset = new Spherical(between(a.radius, b.radius), between(a.phi, b.phi), a.theta + turn * eased);
      this.place({ position: linear === 1 ? to.position.clone() : new Vector3().setFromSpherical(offset).add(target), target });
      if (linear === 1) end();
    } else {
      // Inertia; its changes ask for the next drawing.
      this.controls.update();
    }
    if (this.resized) this.applySize();
    const moving = this.options.animate(now);
    if (moving) this.invalidate();
    this.eager = moving;

    const { renderer, camera } = this;
    const first = this.count === 0;
    if (first) {
      this.began = now;
      // With few images, each of them is noticed: always the same ones.
      if (this.software) this.sequence = 0;
    }
    // A page that comes back from the background says nothing about speed.
    else if (!this.software && this.count === 6 && now - this.began < 9000) this.samples = now - this.began > 6 * SLOW_MS ? FEW : SAMPLES;
    // With a fixed light and lens, consecutive images differ only in the data.
    const still = first || moving || this.running || this.streaming || now < this.settled;
    this.vary(still);
    const { width, height } = this.image;
    const position = camera.position.clone();
    const rotation = camera.quaternion.clone();
    if (!still) {
      const [a, b, c, d] = [0.8191725134, 0.6710436067, 0.7548776662, 0.569840291].map((step) => spread(this.sequence, step)) as [number, number, number, number];
      camera.setViewOffset(width, height, a - 0.5, b - 0.5, width, height);
      // Around the lens, always looking at the same point.
      const lens = Math.sqrt(c) * this.aperture * position.distanceTo(this.controls.target);
      camera.translateX(lens * Math.cos(d * 2 * Math.PI));
      camera.translateY(lens * Math.sin(d * 2 * Math.PI));
      // With its own vertical: seen from above, the one of the scene would make
      // each image turn by a different angle.
      camera.up.set(0, 1, 0).applyQuaternion(rotation);
      camera.lookAt(this.controls.target);
      camera.up.set(0, 1, 0);
    }
    renderer.setRenderTarget(this.image);
    renderer.render(this.scene, camera);
    camera.clearViewOffset();
    camera.position.copy(position);
    camera.quaternion.copy(rotation);
    camera.updateMatrixWorld();

    // The old image fades with time, not with the number of images drawn.
    this.count = still ? Math.min(this.count + 1, HISTORY) : this.count + 1;
    const passed = Math.max(0, now - (this.streaming || this.running ? this.previous : Math.max(this.previous, this.changed)));
    this.previous = now;
    const blend = (this.blend.material as ShaderMaterial).uniforms;
    blend.image!.value = this.image.texture;
    blend.weight!.value = first ? 1 : still ? 1 - Math.exp(-passed / FADE_MS) : 1 / this.count;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.average);
    this.blend.render(renderer);
    renderer.setRenderTarget(null);
    (this.output.material as ShaderMaterial).uniforms.image!.value = this.average.texture;
    this.output.render(renderer);
    renderer.autoClear = true;
    if (this.software) {
      const context = renderer.getContext() as WebGL2RenderingContext;
      this.fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
    }

    if (this.dirty) {
      this.dirty = false;
      this.labels.layout(camera, this.host.clientWidth, this.host.clientHeight, this.covered());
      // Images in which something has moved or changed.
      this.host.dataset.changes = String(++this.changes);
    }
    // Every image, also those that only refine the last one.
    this.host.dataset.frames = String(++this.frames);
    // Finished images are not drawn again.
    this.host.dataset.refined = String(this.completed && this.count >= this.samples);
    if (this.running && !moving && !this.flight) {
      // The image that has just changed still fades in.
      if (now - this.changed < 4 * FADE_MS) this.request();
    } else if (this.streaming && !moving && !this.flight) {
      clearTimeout(this.pause);
      this.pause = window.setTimeout(() => {
        this.streaming = false;
        this.request();
      }, STREAM_MS);
    } else if (moving || this.flight || this.count < this.samples) this.request();
  };
}
