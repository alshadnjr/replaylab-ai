import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget =
  process.env.REPLAYLAB_API_URL || process.env.REWIND_API_URL || 'http://127.0.0.1:4100';

const src = (file: string) => path.resolve(__dirname, 'src', file);

// GitHub Pages cannot send security headers, so the demo page carries its own policy.
const demoPolicy: Plugin = {
  name: 'demo-content-security-policy',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
};

// The demo on GitHub Pages has no server, so the server code runs inside the page.
const demoAliases = [
  { find: /^\.\/demo-server$/, replacement: src('demo/server.ts') },
  {
    find: /^(node:(fs|path|crypto|http|sqlite|child_process)|express|\.\/proxy\.js)$/,
    replacement: src('demo/node.ts'),
  },
];

export default defineConfig(({ mode }) => {
  const isDemo = mode === 'demo';
  return {
    plugins: isDemo ? [react(), demoPolicy] : [react()],
    // Relative paths, because GitHub Pages serves the demo from a sub-folder
    base: isDemo ? './' : '/',
    // The in-page database loads with a top-level await
    build: isDemo ? { outDir: 'dist-demo', target: 'es2022' } : {},
    resolve: {
      alias: [
        ...(isDemo ? demoAliases : []),
        { find: '@replaylab-ai/shared', replacement: path.resolve(__dirname, '../shared/src/index.ts') },
        { find: '@rewind/shared', replacement: path.resolve(__dirname, '../shared/src/index.ts') },
      ],
    },
    server: {
      host: '127.0.0.1',
      port: Number(process.env.REPLAYLAB_WEB_PORT || process.env.REWIND_WEB_PORT || 4101),
      strictPort: true,
      proxy: {
        '/api': apiTarget,
        '/v1': apiTarget,
      },
    },
  };
});
