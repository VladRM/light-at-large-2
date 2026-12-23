import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5203,
    host: '127.0.0.1',
    strictPort: false,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
});
