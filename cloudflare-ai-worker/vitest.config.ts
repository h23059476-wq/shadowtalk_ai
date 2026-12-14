import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Standalone vitest config for the AI gateway worker tests.
 * Runs on the root vitest binary via `npm run test:worker` (works from the
 * repo root — `root` pins the config to this directory).
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globals: false,
  },
});
