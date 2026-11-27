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
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'jsdom',
    testTimeout: 20000,
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
