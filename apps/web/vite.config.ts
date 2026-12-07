import { defineConfig } from 'vite';
import { resolve } from 'node:path';

const page = (name: string) => resolve(import.meta.dirname, 'src', name);

export default defineConfig({
  root: 'src',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: page('index.html'),
        play: page('play.html'),
        host: page('host.html'),
        create: page('create.html'),
        embed: page('embed.html'),
        'embed-builder': page('embed-builder.html'),
      },
    },
  },
});
