import { defineConfig } from 'vitest/config';

// Search and brute-force tests evaluate thousands of builds; under parallel `pnpm check` load they can exceed
// vitest's 5 s default even though each one alone takes a few seconds.
export default defineConfig({
  test: { testTimeout: 30_000 },
});
