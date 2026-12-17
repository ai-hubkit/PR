import { defineConfig } from 'vitest/config';

/**
 * Unit tests live exclusively under the src directory. The compiled
 * dist/*.test.js files are CommonJS build artifacts (require-based) copied
 * from older releases — they can never load vitest and were classified as
 * untrusted artifacts in the independent audit (QA report 13, §1-b).
 * Excluding them keeps `npm test` a single, honest source-of-truth suite.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['dist/**', 'node_modules/**'],
    environment: 'node',
  },
});
