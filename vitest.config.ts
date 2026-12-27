import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vite.config.ts';

/**
 * The server in worker/ has its own tests and its own packages: run `npm test` there.
 * The longer race tests take under 2 s alone but passed the usual 5 s limit when every core was busy with the rest.
 */
export default mergeConfig(base, defineConfig({ test: { include: ['tests/**/*.test.ts'], testTimeout: 20_000 } }));
