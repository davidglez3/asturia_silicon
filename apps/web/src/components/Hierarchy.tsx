import { COMPONENT_IDS, COMPONENTS, isInstalled, type ComponentId } from '../simulator/components';
import { hasCache } from '../simulator/machine';
import { useSession, type Session } from '../simulator/session';

function Item({ session, id }: { session: Session; id: ComponentId }) {
  const selected = useSession(session, (state) => state.selected === id);
  const active = useSession(session, (state) => state.snapshot?.active.has(id) ?? false);
  const config = useSession(session, (state) => state.config);
  const children = COMPONENT_IDS.filter(
    (child) => COMPONENTS[child].parent === id && isInstalled(child, config.isa, hasCache(config)),
  );
  return (
    <li>
      <button
        aria-current={selected ? 'true' : undefined}
        data-active={active}
        onClick={() => session.select(id)}
      >
        {COMPONENTS[id].name}
      </button>
      {children.length > 0 && (
        <ul>
          {children.map((child) => (
            <Item key={child} session={session} id={child} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Hierarchy({ session }: { session: Session }) {
  return (
    <nav className="panel hierarchy" aria-labelledby="componentes">
      <header>
        <h2 id="componentes">Componentes</h2>
      </header>
      <ul>
        {COMPONENT_IDS.filter((id) => COMPONENTS[id].parent === null).map((id) => (
          <Item key={id} session={session} id={id} />
        ))}
      </ul>
    </nav>
  );
}
