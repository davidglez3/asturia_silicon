import { fileURLToPath } from 'node:url';

// Same copy of Three.js as the application, whose stage and materials are used.
const three = fileURLToPath(new URL('../../apps/web/node_modules/three', import.meta.url));

export default {
  resolve: { alias: [{ find: /^three\/addons/, replacement: `${three}/examples/jsm` }, { find: /^three$/, replacement: `${three}/build/three.module.js` }] },
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2023', assetsInlineLimit: 0 },
};
