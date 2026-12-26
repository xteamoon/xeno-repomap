import { readFileSync } from 'node:fs';
import path from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  root: path.resolve('app/pages'),
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  plugins: [vue(), {
    name: 'repomap-page',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'index.html', source: readFileSync('app/pages/index.html') });
    },
  }],
  build: {
    outDir: path.resolve('app/public/dist'), emptyOutDir: true,
    lib: {
      entry: path.resolve('app/pages/main.ts'), name: 'XenoRepoMap', formats: ['iife'],
      fileName: () => 'app.js', cssFileName: 'app',
    },
    cssCodeSplit: false,
    license: { fileName: 'licenses.md' },
  },
});
