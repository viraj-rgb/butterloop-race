import { BufferAttribute, BufferGeometry, Color, InstancedMesh, type Matrix4, Mesh, MeshStandardMaterial } from 'three';
import { crowdCheer, crowdTime } from '../buildings.ts';
import { MeshBuilder } from '../mesh-builder.ts';
import { NOISE_GLSL, patchMaterial } from '../shader-chunks.ts';

/**
 * Spectators for both the circuit and the dome. Near people are tiny instanced figures;
 * the thousands further back are painted by a shader onto vertical cards, one card per row of seats.
 * Both read `crowdTime` and `crowdCheer`, so a whole stand jumps up together.
 */

type V3 = readonly [number, number, number];

/** Shirt colours, picked per person by a hash in the shaders. */
const SHIRTS = ['#b3260f', '#ece9e2', '#24486f', '#d79a34', '#2f6148', '#33363c', '#8a5a76', '#c7c2b6', '#5a86a8', '#e2c23a', '#d8557a', '#1b1c20'];

const PALETTE_GLSL = /* glsl */ `
vec3 shirtColour(float h) {
  ${SHIRTS.map((c, i) => { const k = new Color(c); return `if (h < ${((i + 1) / SHIRTS.length).toFixed(4)}) return vec3(${k.r.toFixed(3)}, ${k.g.toFixed(3)}, ${k.b.toFixed(3)});`; }).join('\n  ')}
  return vec3(0.5);
}
vec3 skinColour(float h) { return mix(vec3(0.42, 0.26, 0.17), vec3(0.86, 0.66, 0.52), h); }
`;

/**
 * A person about 1.7 m tall made of a few boxes. Vertex colour red marks the part:
 * 0 shirt, 0.25 skin, 0.5 hair, 0.75 trousers. Seated people fold their legs forward.
 */
function personGeometry(seated: boolean): BufferGeometry {
  const b = new MeshBuilder(), part = (k: number) => b.colour('#ffffff', k);
  const hip = seated ? 0.42 : 0.86;
  part(0.75);
  if (seated) b.box(0, hip - 0.08, 0.2, 0.34, 0.14, 0.42); else b.box(0, 0, 0, 0.32, hip, 0.17);
  part(0); b.box(0, hip, 0, 0.38, 0.56, 0.22);
  // Arms hang down; the shader swings vertices above the shoulder line upwards when cheering.
  b.box(-0.24, hip + 0.06, 0, 0.09, 0.5, 0.1).box(0.24, hip + 0.06, 0, 0.09, 0.5, 0.1);
  // The head's top vertices are turned into hair by the shader.
  part(0.25); b.box(0, hip + 0.58, 0.01, 0.2, 0.28, 0.21);
  return b.build();
}

/** Instanced little people. `seated` picks the pose. They bob and wave with the crowd uniforms. */
export function peopleMesh(at: readonly Matrix4[], seated: boolean, shirts?: readonly Color[]): InstancedMesh {
  const hip = seated ? 0.42 : 0.86;
  const mat = patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), {
    sheltered: true, key: `crowd-people-${seated ? 1 : 0}${shirts ? 't' : ''}`, uniforms: { uT: crowdTime, uC: crowdCheer },
    vertexPars: `uniform float uT, uC; ${PALETTE_GLSL}
      float personHash() { return fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453); }`,
    vertex: [
      ['begin_vertex', `#self
        float who = personHash();
        float cheering = step(who, uC);
        float hop = max(0.0, sin(uT * (4.5 + who * 3.0) + who * 40.0)) * cheering;
        transformed.y += hop * ${seated ? '0.16' : '0.1'};
        transformed.x += sin(uT * 1.1 + who * 30.0) * 0.03 * position.y;
        // Arms: lift everything of the arm boxes above the elbow over the head.
        if (abs(position.x) > 0.19 && position.y > ${(hip + 0.05).toFixed(2)} && position.y < ${(hip + 0.57).toFixed(2)}) {
          float up = step(who, uC * 0.85) * (0.5 + 0.5 * sin(uT * 6.0 + who * 17.0));
          transformed.y += up * (${(hip + 0.57).toFixed(2)} - position.y) * 1.9;
          transformed.x += up * sign(position.x) * 0.05;
        }`],
      ['color_vertex', `#self
        { float who = personHash(), part = color.r, w2 = fract(who * 7.31);
          vColor.rgb = part < 0.12 ? ${shirts ? 'instanceColor' : 'shirtColour(who)'} : part < 0.37 ? (position.y > ${(hip + 0.8).toFixed(2)} ? vec3(0.05, 0.04, 0.035) * (1.0 + w2) : skinColour(w2)) : part < 0.62 ? vec3(0.05, 0.04, 0.035) * (1.0 + w2) : mix(vec3(0.08, 0.09, 0.12), vec3(0.32, 0.30, 0.27), w2); }`],
    ],
  });
  const mesh = new InstancedMesh(personGeometry(seated), mat, at.length);
  at.forEach((m, i) => { mesh.setMatrixAt(i, m); if (shirts) mesh.setColorAt(i, shirts[i % shirts.length]!); });
  mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
  return mesh;
}

/** One row of seats: points along the row at seat level, and which side the people face. */
export interface CardRow { readonly points: readonly V3[]; /** +1 faces right of the direction the points run, -1 left. */ readonly facing: 1 | -1; /** Share of empty seats, 0..1. */ readonly empty?: number; /** Brightness, lower under a roof: the cards take no shadows of their own. */ readonly shade?: number }

/**
 * A whole stand of people as one mesh: each row is a strip of upright quads 1.3 m tall.
 * The fragment shader cuts a person out of every 0.55 m, gives them a shirt and lets them jump.
 */
export function crowdCards(rows: readonly CardRow[]): Mesh {
  const pos: number[] = [], nor: number[] = [], seat: number[] = [], shade: number[] = [], idx: number[] = [];
  rows.forEach((row, r) => {
    let along = 0; const pts = row.points, empty = row.empty ?? 0.15;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
      if (i > 0) along += Math.hypot(p[0] - pts[i - 1]![0], p[2] - pts[i - 1]![2]);
      let nx = -(b[2] - a[2]) * row.facing, nz = (b[0] - a[0]) * row.facing; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      for (const v of [0, 1]) { pos.push(p[0], p[1] - 0.02 + v * 1.32, p[2]); nor.push(nx, 0.25, nz); seat.push(along, v, Math.round(empty * 100) * 128 + (r % 128)); shade.push(row.shade ?? 1); }
      if (i > 0) { const k = (pos.length / 3) - 4; if (row.facing > 0) idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); else idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setAttribute('aSeat', new BufferAttribute(Float32Array.from(seat), 3)); g.setAttribute('aShade', new BufferAttribute(Float32Array.from(shade), 1));
  g.setIndex(pos.length / 3 > 65535 ? new BufferAttribute(Uint32Array.from(idx), 1) : new BufferAttribute(Uint16Array.from(idx), 1)); g.computeBoundingSphere();
  const mat = patchMaterial(new MeshStandardMaterial({ roughness: 0.9 }), {
    sheltered: true, key: 'crowd-cards', uniforms: { uT: crowdTime, uC: crowdCheer },
    vertexPars: 'attribute vec3 aSeat; attribute float aShade; varying vec3 vSeat; varying float vShade;', vertex: [['begin_vertex', '#self\n vSeat = aSeat; vShade = aShade;']],
    fragmentPars: `uniform float uT, uC; varying vec3 vSeat; varying float vShade; ${NOISE_GLSL} ${PALETTE_GLSL}
      float box2(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; return max(q.x, q.y); }`,
    fragment: [['color_fragment', `#self
      {
        // Whole numbers survive interpolation; fractions wobble and would scramble the hash per pixel.
        float code = floor(vSeat.z + 0.5), row = mod(code, 128.0), empty = floor(code / 128.0 + 0.001) / 100.0;
        float cell = floor(vSeat.x / 0.55), who = hash21(vec2(cell, row * 7.13 + 3.1));
        if (who < empty) discard;
        float cheering = step(fract(who * 13.7), uC);
        float hop = max(0.0, sin(uT * (4.5 + who * 3.0) + who * 40.0)) * cheering * 0.14;
        vec2 p = vec2((fract(vSeat.x / 0.55) - 0.5) * 0.55 + (who - 0.5) * 0.08, vSeat.y * 1.32 - hop);
        float head = length((p - vec2(0.0, 0.98)) * vec2(1.0, 0.88)) - 0.105;
        float body = box2(p, vec2(0.0, 0.6), vec2(0.17 - 0.03 * smoothstep(0.75, 0.86, p.y), 0.26));
        float wave = step(fract(who * 5.3), uC * 0.85) * (0.5 + 0.5 * sin(uT * 6.0 + who * 17.0));
        float arms = min(box2(p, vec2(-0.2, 0.92 + 0.12 * wave), vec2(0.04, 0.17 * wave + 0.005)), box2(p, vec2(0.2, 0.92 + 0.12 * wave), vec2(0.04, 0.17 * wave + 0.005)));
        float shape = min(min(head, body), arms);
        if (shape > 0.0) discard;
        vec3 c = shirtColour(who);
        c = head < 0.0 ? (p.y > 1.02 - 0.03 * fract(who * 3.3) ? vec3(0.05, 0.04, 0.035) : skinColour(fract(who * 7.31))) : arms < 0.0 && body > 0.0 ? skinColour(fract(who * 7.31)) : c;
        diffuseColor.rgb = c * (0.82 + 0.18 * smoothstep(0.0, 0.5, p.y)) * vShade;
      }`]],
  });
  // Thin upright cards catch shadow acne, so they take no shadows; `shade` darkens roofed rows instead.
  const mesh = new Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.receiveShadow = false; mesh.castShadow = false;
  return mesh;
}
