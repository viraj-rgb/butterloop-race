import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { mulberry32 } from '../../core/math.ts';
import type { Terrain } from '../../core/terrain.ts';
import { crowdTime } from '../buildings.ts';
import { tweakShader } from '../shader-chunks.ts';
import { CAR_KINDS, carGeometry, PARKED_COLOURS } from './arena-cars.ts';
import { at } from './ring-kit.ts';
import type { RingLayout } from './ring-layout.ts';

/** Simple parked cars and striped flags, used by the drag strip. The circuit has its own in ring-cars and ring-flags. */

const up = new Vector3(0, 1, 0);

/** Instanced cars on the grass behind the main stand, in rows with aisles. */
export function carPark(terrain: Terrain, layout: Pick<RingLayout, 'carPark'>): Group {
  const { x0, z0, x1, z1 } = layout.carPark, rnd = mulberry32(512), lists: Matrix4[][] = Array.from({ length: CAR_KINDS }, () => []), colours: Color[][] = Array.from({ length: CAR_KINDS }, () => []);
  const q = new Quaternion(), n = new Vector3(), m = new Matrix4();
  for (let x = x0 + 4; x < x1 - 4; x += 15) for (const lane of [0, 5.2]) for (let z = z0 + 4; z < z1 - 4; z += 2.65) {
    if (rnd() < 0.27 || Math.abs(z - (z0 + z1) / 2) < 6) continue;
    const px = x + lane + (rnd() - 0.5) * 0.3, pz = z + (rnd() - 0.5) * 0.25, y = terrain.height(px, pz), [nx, ny, nz] = terrain.normal(px, pz, 2), k = Math.floor(rnd() * CAR_KINDS);
    n.set(nx, ny, nz); q.setFromUnitVectors(up, n).multiply(new Quaternion().setFromAxisAngle(up, Math.PI / 2 + (lane ? Math.PI : 0) + (rnd() - 0.5) * 0.08));
    lists[k]!.push(m.clone().compose(new Vector3(px, y - 0.03, pz), q, new Vector3(1, 0.96 + rnd() * 0.1, 0.95 + rnd() * 0.12)));
    colours[k]!.push(new Color(PARKED_COLOURS[Math.floor(rnd() * PARKED_COLOURS.length)]!));
  }
  const g = new Group(), mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 });
  lists.forEach((list, k) => {
    const mesh = new InstancedMesh(carGeometry(k), mat, list.length);
    list.forEach((mm, i) => { mesh.setMatrixAt(i, mm); mesh.setColorAt(i, colours[k]![i]!); });
    mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; g.add(mesh);
  });
  return g;
}

/** Waving flags on poles: invented banners in three stripes. */
export function flags(spots: readonly { x: number; y: number; z: number; yaw: number }[]): Group {
  const cloth = new PlaneGeometry(2.2, 1.3, 8, 3).translate(1.12, 6.6, 0), pole = new PlaneGeometry(0.1, 7.4).translate(0, 3.7, 0), g = new Group();
  const mat = new MeshStandardMaterial({ side: 2, roughness: 0.85 }), tones = ['#b3260f', '#24486f', '#2f6148', '#e2c23a', '#ece9e2', '#5a2a7a', '#e45a14'];
  tweakShader(mat, (s) => {
    s.uniforms.uT = crowdTime;
    s.vertexShader = 'uniform float uT; varying vec2 vF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = uv; float ph = uT * 4.0 - position.x * 2.2 + instanceMatrix[3].x * 0.7; transformed.z += (position.x - 0.02) * (sin(ph) * 0.16 + 0.05 * sin(ph * 2.3));');
    s.fragmentShader = 'varying vec2 vF;\n' + s.fragmentShader.replace('#include <map_fragment>', 'float band = floor(vF.y * 3.0); diffuseColor.rgb = band == 1.0 ? vec3(0.86, 0.84, 0.80) : diffuseColor.rgb;');
  });
  const a = new InstancedMesh(cloth, mat, spots.length), b = new InstancedMesh(pole, new MeshStandardMaterial({ color: '#d6d9dc', roughness: 0.4, metalness: 0.5, side: 2 }), spots.length), col = new Color();
  spots.forEach((p, i) => { const m = at(p.x, p.y, p.z, p.yaw); a.setMatrixAt(i, m); b.setMatrixAt(i, m); a.setColorAt(i, col.set(tones[i % tones.length]!)); });
  for (const x of [a, b]) { x.computeBoundingSphere(); x.matrixAutoUpdate = false; g.add(x); }
  return g;
}
