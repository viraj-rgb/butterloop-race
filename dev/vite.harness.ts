import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.ts';
/** Dev server for scripted screenshots: never reloads by itself. */
export default defineConfig(mergeConfig(base, { server: { hmr: false, port: 5295, strictPort: true } }));
