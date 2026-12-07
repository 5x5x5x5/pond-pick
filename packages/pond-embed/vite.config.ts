import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      name: 'PondActionBowl',
      formats: ['iife', 'es'],
      fileName: (format) => (format === 'iife' ? 'pond-action-bowl.js' : 'pond-action-bowl.es.js'),
    },
  },
});
