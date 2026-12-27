import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const ASSETS = fileURLToPath(new URL('./public/assets', import.meta.url));

/** Gives the loader the size of every picture and model, so progress is measured in bytes. Sound loads separately. */
function assetSizes(): Plugin {
  const id = 'virtual:asset-sizes', resolved = `\0${id}`;
  const walk = (dir: string, prefix = ''): [string, number][] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === 'audio' ? [] : walk(join(dir, f.name), `${prefix}${f.name}/`)) : [[`${prefix}${f.name}`, statSync(join(dir, f.name)).size] as [string, number]]));
  return { name: 'asset-sizes', resolveId: (s) => (s === id ? resolved : undefined), load: (s) => (s === resolved ? `export default ${JSON.stringify(Object.fromEntries(walk(ASSETS)))}` : undefined) };
}

// `base` lives here on purpose: Git Bash rewrites `--base=/` on the command line.
export default defineConfig({
  base: '/',
  plugins: [assetSizes()],
  build: { target: 'es2022', assetsInlineLimit: 2048, chunkSizeWarningLimit: 1500, sourcemap: false },
  server: { watch: { ignored: ['**/tools/**'] } },
});
