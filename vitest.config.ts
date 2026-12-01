import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // The generator sweeps (300 levels + 365 dailies) take a few seconds on shared CI runners.
    testTimeout: 60_000,
  },
});
