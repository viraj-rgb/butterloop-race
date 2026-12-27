import { AdditiveBlending, type CanvasTexture, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RepeatWrapping, Vector3 } from 'three';
import type { Kit } from '../kit.ts';
import type { LightField } from '../light-field.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { NOISE_GLSL, tweakShader } from '../shader-chunks.ts';
import { finish } from '../signs.ts';
import { BOX, roofEdge } from './arena-bowl.ts';
import { OVAL, type OvalPoint, TUNNEL } from './arena-layout.ts';
import { at, type V3 } from './ring-kit.ts';
import { face } from './ring-stands.ts';

/**
 * The show inside the dome: floodlight banks with visible beams, the lamps they throw on the
 * clay, a video cube over the middle, scrolling LED ribbons, the oni mask over the tunnel and
 * fire cannons by the start ramp.
 */

const BANKS = 32;
const WARM = [1.0, 0.93, 0.8] as const;

/** Floodlight banks round the roof edge. Adds their beams to `live` and their light to `lamps`. */
export function floodlights(kit: Kit, pts: readonly OvalPoint[], lamps: LightField): Mesh {
  const beams = new MeshBuilder(), n = pts.length;
  for (let k = 0; k < BANKS; k++) {
    const p = pts[Math.round(((k + 0.5) / BANKS) * n) % n]!, x = p.x + p.nx * (roofEdge.g + 1.2), z = p.z + p.nz * (roofEdge.g + 1.2), y = roofEdge.y - 3.2;
    // Each bank aims at a spot pulled in from its foot towards the middle of the clay.
    const tx = x + (OVAL.x - x) * 0.42, tz = z + (OVAL.z - z) * 0.42, dir = new Vector3(tx - x, -y, tz - z).normalize();
    const m = new Matrix4().lookAt(new Vector3(0, 0, 0), dir.clone().negate(), new Vector3(0, 1, 0)).setPosition(x, y, z);
    kit.at(m, () => {
      kit.get('metal').colour('#2a2c30').box(0, -1.4, 0.1, 5.2, 2.8, 0.5);
      // Local +z points along the beam, so the lamp faces sit on the front.
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) kit.get('glow').colour('#fff4dc', 3.2).box(-1.9 + i * 1.27, -1.25 + j * 1.3, 0.37, 1.0, 1.0, 0.05);
    });
    kit.get('metal').colour('#4a4e54').bar([x, y, z], [x - p.nx * 0.1, roofEdge.y - 0.4, z - p.nz * 0.1], 0.12, 5);
    beam(beams, new Vector3(x, y - 1.4, z), new Vector3(tx, 0, tz), 2.2, 9);
    lamps.add({ x: tx, y: 26, z: tz, r: WARM[0] * 27, g: WARM[1] * 27, b: WARM[2] * 27, range: 44, cone: 0.55 });
    // Spill on the crowd below the bank.
    lamps.add({ x: p.x + p.nx * 14, y: 30, z: p.z + p.nz * 14, r: WARM[0] * 14, g: WARM[1] * 14, b: WARM[2] * 14, range: 34 });
  }
  const g = beams.build(), mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false });
  tweakShader(mat, (s) => {
    s.vertexShader = 'varying float vRim;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));');
    s.fragmentShader = 'varying float vRim;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vRim * vRim * 0.13;');
  });
  const mesh = new Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; mesh.frustumCulled = false;
  return mesh;
}

/** An open cone of light from `a` to `b`; vertex colour fades it towards the far end. */
function beam(b: MeshBuilder, a: Vector3, e: Vector3, r0: number, r1: number, seg = 14): void {
  const d = e.clone().sub(a).normalize(), u = new Vector3(0, 1, 0).cross(d).normalize(), w = new Vector3().crossVectors(d, u), ids: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n: V3 = [u.x * c + w.x * s, u.y * c + w.y * s, u.z * c + w.z * s];
    b.colour('#fff1d6', 1); ids.push(b.vertex([a.x + n[0] * r0, a.y + n[1] * r0, a.z + n[2] * r0], n, 0, 0));
    b.colour('#fff1d6', 0.05); ids.push(b.vertex([e.x + n[0] * r1, e.y + n[1] * r1, e.z + n[2] * r1], n, 0, 1));
  }
  for (let i = 0; i < seg; i++) { const p = ids[i * 2]!, q = ids[i * 2 + 1]!, s = ids[i * 2 + 2]!, t = ids[i * 2 + 3]!; b.tri(p, s, q); b.tri(s, t, q); }
}

function cubeTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d')!;
  const bold = (px: number) => `italic 900 ${px}px "Arial Black", "Segoe UI", sans-serif`;
  // Page one: the dome's name over a red glow. Page two: the night's billing.
  let grd = g.createRadialGradient(512, 256, 30, 512, 256, 520); grd.addColorStop(0, '#d42a12'); grd.addColorStop(1, '#2a0603'); g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#ffe9c8'; g.font = bold(150); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ONI DOME', 512, 220);
  g.font = bold(54); g.fillStyle = '#ffb347'; g.fillText('MONSTER NIGHT', 512, 360);
  grd = g.createLinearGradient(0, 512, 0, 1024); grd.addColorStop(0, '#0d1a33'); grd.addColorStop(1, '#03060c'); g.fillStyle = grd; g.fillRect(0, 512, 1024, 512);
  g.fillStyle = '#f6c431'; g.font = bold(96); g.fillText('CRUSH ZONE', 512, 690); g.fillStyle = '#ffffff'; g.font = bold(60); g.fillText('LAP 2 / 3', 512, 830);
  for (let i = 0; i < 1024; i += 4) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, i, 1024, 1); }
  const t = finish(c); return t;
}

function ledTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d')!;
  const words = [['ONI DOME', '#ff3a1a'], ['TANUKI TYRES', '#f3efe4'], ['MAKE SOME NOISE', '#f6c431'], ['RAIJIN BATTERIES', '#c48bff'], ['CRUSH IT', '#ff3a1a'], ['OKAMI ENERGY', '#ff8a2a']] as const;
  g.fillStyle = '#040405'; g.fillRect(0, 0, 2048, 64); g.font = 'italic 900 44px "Arial Black", "Segoe UI", sans-serif'; g.textBaseline = 'middle';
  // Squeezed to fit exactly, so the band repeats without cutting a word.
  const total = words.reduce((n, [w]) => n + g.measureText(w).width + 60, 0); g.save(); g.scale(2048 / total, 1);
  let x = 20; for (const [w, col] of words) { g.fillStyle = col; g.fillText(w, x, 34); x += g.measureText(w).width + 60; g.fillStyle = '#5a5a5a'; g.fillText('/', x - 40, 34); }
  g.restore();
  for (let i = 0; i < 2048; i += 3) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(i, 0, 1, 64); }
  const t = finish(c); t.wrapS = RepeatWrapping; return t;
}

export interface Show { readonly group: Group; update(time: number): void }

/** Video cube, LED ribbons and the fire cannons: the moving parts. `hung` holds what must cast no shadow on the clay. */
export function liveShow(pts: readonly OvalPoint[], flames: readonly { x: number; z: number }[], kit: Kit, hung: Kit): Show {
  const group = new Group(), n = pts.length;
  // Video cube hanging from the middle of the roof.
  const cy = 30, half = 7, cube = new MeshBuilder(), tex = cubeTexture(), cubeMat = new MeshBasicMaterial({ map: tex, color: '#ffffff' });
  tex.repeat.set(1, 0.5);
  for (let k = 0; k < 4; k++) {
    const yaw = (k * Math.PI) / 2, m = at(OVAL.x, cy, OVAL.z, yaw);
    cube.matrix = m; const nn: V3 = [0, 0, 1];
    const a = cube.vertex([-half, -4, half + 0.02], nn, 0, 0), b = cube.vertex([half, -4, half + 0.02], nn, 1, 0), c = cube.vertex([half, 4, half + 0.02], nn, 1, 1), d = cube.vertex([-half, 4, half + 0.02], nn, 0, 1);
    cube.tri(a, b, c); cube.tri(a, c, d);
  }
  const cubeMesh = new Mesh(cube.build(), cubeMat); cubeMesh.matrixAutoUpdate = false; group.add(cubeMesh);
  hung.at(at(OVAL.x, cy, OVAL.z, 0), () => {
    hung.get('metal').colour('#1b1c20').box(0, -4.6, 0, half * 2 + 0.6, 0.6, half * 2 + 0.6).box(0, 4, 0, half * 2 + 0.6, 0.8, half * 2 + 0.6).box(0, -4.2, 0, half * 2 - 1, 8.2, half * 2 - 1);
    for (const [x, z, w, d] of [[0, half + 0.2, half * 2 + 0.6, 0.12], [0, -half - 0.2, half * 2 + 0.6, 0.12], [half + 0.2, 0, 0.12, half * 2 + 0.6], [-half - 0.2, 0, 0.12, half * 2 + 0.6]] as const) hung.get('glow').colour('#ff3a1a', 2.6).box(x, -4.75, z, w, 0.18, d);
    for (const [x, z] of [[-6, -6], [6, -6], [6, 6], [-6, 6]] as const) hung.get('metal').colour('#3a3d42').bar([x, 4.8, z], [x * 0.4, 21, z * 0.4], 0.06, 4);
  });
  // LED ribbon round the box fascia: one strip, its texture scrolls.
  const led = ledTexture(), ribbon = new MeshBuilder(), gL = BOX.g - 0.03; let along = 0;
  ribbon.colour('#ffffff');
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, q = pts[(i + 1) % n]!, len = Math.hypot(q.x - p.x, q.z - p.z);
    if (Math.abs(i - TUNNEL.index) < TUNNEL.half + 1) { along += len; continue; }
    const A: V3 = [p.x + p.nx * gL, BOX.y + BOX.fascia - 1.05, p.z + p.nz * gL], B: V3 = [q.x + q.nx * gL, BOX.y + BOX.fascia - 1.05, q.z + q.nz * gL], nrm: V3 = [-p.nx, 0, -p.nz];
    const a = ribbon.vertex(A, nrm, along / 36, 0), b = ribbon.vertex(B, nrm, (along + len) / 36, 0), c = ribbon.vertex([B[0], BOX.y + BOX.fascia - 0.15, B[2]], nrm, (along + len) / 36, 1), d = ribbon.vertex([A[0], BOX.y + BOX.fascia - 0.15, A[2]], nrm, along / 36, 1);
    // Wound to face into the bowl.
    ribbon.tri(a, b, c); ribbon.tri(a, c, d); along += len;
  }
  const ledMat = new MeshBasicMaterial({ map: led, color: '#ffffff' }), ledMesh = new Mesh(ribbon.build(), ledMat); ledMesh.matrixAutoUpdate = false; group.add(ledMesh);
  // Fire cannons: a squat steel box each, flames drawn as glowing teardrops that burst every few seconds.
  for (const f of flames) kit.at(at(f.x, 0, f.z, 0), () => { kit.get('metal').colour('#2a2c30').box(0, 0, 0, 1.2, 1.0, 1.2); kit.get('metal').colour('#6d737a').cylinder(0, 1.0, 0, 0.35, 0.3, 0.5, 10); kit.get('paint').colour('#e2c23a').box(0, 0.4, 0.61, 1.0, 0.15, 0.02); });
  const fire = new MeshBuilder();
  for (let j = 0; j <= 10; j++) for (let i = 0; i <= 10; i++) {
    const v = j / 10, a = (i / 10) * Math.PI * 2, r = 0.55 * Math.sin(Math.PI * Math.min(1, v * 1.6 + 0.05)) * (1 - v * 0.6);
    fire.colour(v < 0.25 ? '#ffe7a0' : '#ff7a1a', 1.6 * (1 - v)); fire.vertex([Math.cos(a) * r, v * 6, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], i / 10, v);
  }
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) { const k = j * 11 + i; fire.tri(k, k + 11, k + 1); fire.tri(k + 1, k + 11, k + 12); }
  const fireMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: 2, fog: false });
  const uT = { value: 0 };
  tweakShader(fireMat, (s) => {
    s.uniforms.uT = uT;
    s.vertexShader = `uniform float uT; varying vec2 vF;\n${NOISE_GLSL}\n` + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = uv; transformed.xz *= 1.0 + 0.5 * (vnoise(vec2(uv.x * 6.0, uv.y * 4.0 - uT * 9.0)) - 0.5) * uv.y; transformed.x += sin(uT * 7.0 + uv.y * 5.0) * 0.25 * uv.y;');
    s.fragmentShader = `uniform float uT; varying vec2 vF;\n${NOISE_GLSL}\n` + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.6 + 0.8 * fbm3(vec2(vF.x * 8.0, vF.y * 5.0 - uT * 12.0));');
  });
  const fireMesh = new InstancedMesh(fire.build(), fireMat, Math.max(1, flames.length)); fireMesh.frustumCulled = false; fireMesh.renderOrder = 6; group.add(fireMesh);
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3();
  return {
    group,
    update(time: number): void {
      led.offset.x = -time * 0.06; tex.offset.y = Math.floor(time / 6) % 2 ? 0 : 0.5; uT.value = time;
      flames.forEach((f, i) => {
        const cycle = (time + i * 0.35) % 7, on = cycle < 1.4 ? Math.sin((cycle / 1.4) * Math.PI) ** 0.5 : 0;
        p.set(f.x, 1.5, f.z); s.set(1, Math.max(0.001, on), 1); fireMesh.setMatrixAt(i, m.compose(p, q, s));
      });
      fireMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The oni mask over the tunnel: red face, gold horns, fangs and eyes that glow. */
export function oniMask(kit: Kit, pts: readonly OvalPoint[]): void {
  const a = pts[TUNNEL.index - TUNNEL.half]!, b = pts[TUNNEL.index + TUNNEL.half]!, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, nx = -(a.nx + b.nx) / 2, nz = -(a.nz + b.nz) / 2;
  const m = at(x + nx * 0.6, 7.5 + 4.6, z + nz * 0.6, Math.atan2(nx, nz), 1);
  kit.at(m, () => {
    const p = kit.get('paint'), glow = kit.get('glow');
    p.colour('#8f1a0e').sphere(0, 0, 0, 4.2, 18, 1.1).colour('#6a120a').sphere(0, -2.2, 0.8, 3.0, 14, 0.6);
    // Brow, cheeks and nose.
    p.colour('#5a0f08').bar([-3.4, 1.6, 3.0], [-0.4, 0.9, 4.1], 0.7, 8).bar([3.4, 1.6, 3.0], [0.4, 0.9, 4.1], 0.7, 8);
    p.colour('#a8200d').sphere(-2.2, -1.0, 3.0, 1.2, 10, 0.8).sphere(2.2, -1.0, 3.0, 1.2, 10, 0.8).sphere(0, -0.6, 4.0, 1.0, 10, 0.9);
    // Eyes and the mouth: glowing gold behind black rims.
    p.colour('#0b0b0c').sphere(-1.5, 0.3, 3.55, 0.95, 12, 0.6).sphere(1.5, 0.3, 3.55, 0.95, 12, 0.6);
    glow.colour('#ffd23a', 4.5).sphere(-1.5, 0.3, 4.05, 0.62, 10, 0.55).sphere(1.5, 0.3, 4.05, 0.62, 10, 0.55);
    p.colour('#0b0b0c').box(0, -3.1, 3.45, 4.4, 1.1, 0.8); glow.colour('#ff5a1a', 1.6).box(0, -2.95, 3.88, 3.8, 0.6, 0.05);
    p.colour('#f1ece0'); for (const sx of [-1, 1]) { p.cylinder(sx * 1.7, -4.3, 3.7, 0.0, 0.32, 1.3, 8).cylinder(sx * 1.4, -3.7, 3.7, 0.28, 0.0, 1.1, 8); }
    // Horns sweep up and out.
    p.colour('#d79a34'); for (const sx of [-1, 1]) { let px = sx * 2.4, py = 3.0; for (let k = 0; k < 5; k++) { const nxp = px + sx * 0.7, nyp = py + 1.1 - k * 0.05; p.bar([px, py, 0.4], [nxp, nyp, 0.6], 0.75 - k * 0.14, 8); px = nxp; py = nyp; } }
    p.colour('#141414'); for (let k = 0; k < 9; k++) { const t = (k / 8 - 0.5) * 2.6; p.bar([Math.sin(t) * 3.9, Math.cos(t) * 3.9 + 0.6, -0.4], [Math.sin(t) * 5.0, Math.cos(t) * 5.0 + 0.2, -1.2], 0.45, 6); }
  });
  // Backing plate on the stand front.
  kit.get('paint').colour('#141416');
  const A: V3 = [a.x + a.nx * 0.05, 7.6, a.z + a.nz * 0.05], B: V3 = [b.x + b.nx * 0.05, 7.6, b.z + b.nz * 0.05];
  face(kit.get('paint'), A, B, [B[0], 16.5, B[2]], [A[0], 16.5, A[2]], [nx, 0, nz]);
}
