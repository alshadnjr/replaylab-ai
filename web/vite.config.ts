import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget =
  process.env.REPLAYLAB_API_URL || process.env.REWIND_API_URL || 'http://127.0.0.1:4100';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@replaylab-ai/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      '@rewind/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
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
});
