import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // DBM_DATA_DIR lets a build be checked against another folder; the default is the repo's data/.
      '@data': process.env.DBM_DATA_DIR ?? here('../../data'),
      '@fixture': here('../../packages/schema/src/__tests__/fixture.ts'),
    },
  },
  // The optimiser worker is a module worker (useOptimiser creates it with type: 'module'). ES format keeps its dynamic
  // import of the dataset as a separate, lazily fetched chunk (IIFE would inline it into the worker file). It is still a
  // second copy: the worker build emits its own dataset chunk, apart from the main thread's.
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    // The only chunk above 1200 kB is the lazily loaded community snapshot (data/builds.json, ~1.7 MB).
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: 'jsdom',
    testTimeout: 20000,
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
