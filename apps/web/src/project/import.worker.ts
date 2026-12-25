import { readProject } from './project-zip';

/** An archive is not trusted, so it is read apart and the page can stop it. */
const scope = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<Uint8Array>) => void) | null;
};

scope.onmessage = ({ data }) => {
  readProject(data).then(
    (project) => scope.postMessage({ project }),
    (error: unknown) => scope.postMessage({ error: error instanceof Error && error.name === 'ImportError' ? error.message : 'No se ha podido leer el proyecto' }),
  );
};
