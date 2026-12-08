import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      // separate pages: each one loads only what it needs (compare and charts hold no full-detail car)
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        compare: resolve(import.meta.dirname, 'compare.html'),
        charts: resolve(import.meta.dirname, 'charts.html'),
      },
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
