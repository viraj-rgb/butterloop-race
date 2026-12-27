// Turns the licensed source models into game-ready cars.
// Usage: node tools/build-cars.mjs <source dir with glb/<n>.glb> [car ids...]
// Writes public/assets/cars/<id>.glb: metres, faces -z, origin on the ground midway between the axles.
// Every vertex carries COLOR_0 (linear colour with some occlusion) and _MAT (kind / 8, roughness,
// metalness, occlusion); detail textures share one webp atlas through TEXCOORD_0.
import fs from 'node:fs';
import path from 'node:path';
import { CARS } from '../src/core/cars.ts';
import { io } from './build-cars-mesh.mjs';
import { OUT } from './build-cars-pipeline.mjs';
import { RECIPES } from './build-cars-recipes.mjs';

const [srcDir, ...only] = process.argv.slice(2);
if (!srcDir) throw new Error('usage: node tools/build-cars.mjs <source dir> [ids]');
fs.mkdirSync(OUT, { recursive: true });

/** The sports car keeps its existing file; only the measurements are added. */
async function sports() {
  const doc = await io.read(path.join(import.meta.dirname, 'source', 'car.glb')), shape = CARS.sports.shape;
  const tyre = doc.getRoot().listNodes().find((n) => n.getName() === 'tyre0');
  const P = tyre.getMesh().listPrimitives()[0].getAttribute('POSITION'), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], e = [];
  const M = tyre.getWorldMatrix();
  for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); const w = [0, 1, 2].map((k) => M[k] * e[0] + M[4 + k] * e[1] + M[8 + k] * e[2] + M[12 + k]); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); } }
  const R = (hi[1] - lo[1]) / 2, width = hi[0] - lo[0];
  // The original renderer placed this wheel at the shape's axles and track.
  const measured = { frontAxle: shape.frontAxle, rearAxle: shape.rearAxle, trackFront: shape.trackFront, trackRear: shape.trackRear, radiusFront: R, radiusRear: R, tyreFront: width, tyreRear: width };
  doc.getRoot().listScenes()[0].setExtras({ car: 'sports', source: 'Car Concept (see CREDITS.md)', measured, defines: ['SPORTS_DETAIL'], double: true, tyre: 'letters' });
  const file = path.join(OUT, 'sports.glb'); await io.write(file, doc);
  console.log(`sports: ${(fs.statSync(file).size / 1024).toFixed(0)} KB, radius ${R.toFixed(3)}`);
}

for (const id of only.length ? only : ['sports', ...Object.keys(RECIPES)]) {
  if (id === 'sports') await sports();
  else await RECIPES[id].build(srcDir);
}
