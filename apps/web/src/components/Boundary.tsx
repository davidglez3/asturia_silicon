import { Component, lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react';

/** Falls back to the diagram if the 3D view fails or cannot be downloaded. */
export class Boundary extends Component<{ children: ReactNode; onError(): void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface OnDemandProps<P extends object> {
  load(): Promise<{ default: ComponentType<P> }>;
  props: P;
}

/** A part of the page that is downloaded when it is needed. If that fails, the
 * rest goes on working. */
export function OnDemand<P extends object>({ load, props }: OnDemandProps<P>) {
  // `lazy` remembers a failed download, so each attempt needs a new one.
  const [View, setView] = useState<ComponentType<P>>(() => lazy(load) as unknown as ComponentType<P>);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="notice" role="alert">
        <p>No se ha podido descargar esta parte. Comprueba la conexión. Si sigue fallando, recarga la página: tu programa se conserva.</p>
        <button
          onClick={() => {
            setView(() => lazy(load) as unknown as ComponentType<P>);
            setFailed(false);
          }}
        >
          Reintentar
        </button>
      </div>
    );
  }
  return (
    <Boundary onError={() => setFailed(true)}>
      <Suspense fallback={<p>Cargando…</p>}>
        <View {...props} />
      </Suspense>
    </Boundary>
  );
}
