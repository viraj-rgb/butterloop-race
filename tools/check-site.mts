// Compares every file of dist/ with a running site. node tools/check-site.mts https://race.butterloop.com/
import { readdirSync, statSync } from 'node:fs';
const site = process.argv[2] ?? 'http://localhost:5291/', TYPES: Record<string, RegExp> = { js: /javascript/, css: /css/, html: /html/, json: /json/, webp: /webp/, jpg: /jpeg/, png: /png/, svg: /svg/, mp3: /mpeg|mp3/, glb: /gltf-binary|octet-stream/, woff2: /woff2|octet-stream/, webmanifest: /manifest|json|octet-stream/, md: /markdown|plain|octet-stream/ };
const files = (readdirSync('dist', { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(`dist/${f}`).isFile()); let bad = 0;
await Promise.all(files.map(async (f) => {
  const r = await fetch(new URL(f, site)), type = r.headers.get('content-type') ?? '', size = (await r.arrayBuffer()).byteLength, want = statSync(`dist/${f}`).size, ok = r.ok && size === want && (TYPES[f.split('.').at(-1)!]?.test(type) ?? false);
  if (!ok) { bad++; console.log('BAD', f, r.status, type, size, 'expected', want); }
}));
console.log(`${files.length} files, ${bad} bad`); process.exit(bad ? 1 : 0);
