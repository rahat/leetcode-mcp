import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Covers the client's 45 s per-request retry budget for live tests; unit tests finish in milliseconds.
    testTimeout: 60_000,
  },
});
