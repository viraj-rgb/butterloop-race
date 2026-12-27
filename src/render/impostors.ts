import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, NoToneMapping, OrthographicCamera, Scene, ShaderMaterial,
  SRGBColorSpace, type Texture, UnsignedByteType, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { MeshAsset } from './assets.ts';

const CELL_W = 192, CELL_H = 256;
/** Far trunks stand in the shade of their crowns, which a card cannot know. */
const BARK_DIM = [0.62, 0.66, 0.72] as const;
/** Each tree is photographed from this many sides, so a far wood does not repeat one picture. */
export const VIEWS = 3;

export interface ImpostorAtlas { albedo: Texture; normals: Texture; card: Map<string, BufferGeometry>; dispose(): void }
/** One tree within a picture that shows several. */
export interface Member { tree: string; x: number; z: number; scale: number; turn: number; tint: readonly [number, number, number] }
export interface Subject { name: string; members: readonly Member[]; /** Colour behind the leaves, so small mip levels do not turn black at the outline. */ behind: number }

/** Photographs trees and whole groves once at start-up, colour and normals, for use as far cards. */
export function bakeImpostors(renderer: WebGLRenderer, subjects: readonly Subject[], meshes: Map<string, MeshAsset>, leaves: Texture, barkOf: (tree: string) => Texture): ImpostorAtlas {
  const W = CELL_W * subjects.length, H = CELL_H * VIEWS;
  const make = (srgb: boolean) => new WebGLRenderTarget(W, H, { type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : '', generateMipmaps: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  // Photographed into a small smoothed target first: a smoothed target of the full size would hold on to far more memory.
  const film = (srgb: boolean) => new WebGLRenderTarget(CELL_W, CELL_H, { type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : '', samples: 4 });
  const colour = make(true), normal = make(false), films = [film(true), film(false)] as const, scene = new Scene(), camera = new OrthographicCamera(), card = new Map<string, BufferGeometry>();
  const shader = (map: Texture, mode: number, cut: number) => new ShaderMaterial({
    uniforms: { map: { value: map }, tint: { value: new Color(1, 1, 1) } }, side: DoubleSide, toneMapped: false,
    vertexShader: 'attribute vec3 color; varying vec2 vUv; varying vec3 vN; varying vec3 vC; void main(){ vUv = uv; vN = mat3(modelMatrix) * normal; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 vUv; varying vec3 vN; varying vec3 vC; void main(){ vec4 t = texture2D(map, vUv); if (t.a < ${cut.toFixed(2)}) discard; ${mode === 0 ? 'gl_FragColor = vec4(t.rgb * vC * tint, 1.0); gl_FragColor = linearToOutputTexel(gl_FragColor);' : 'gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0);'} }`,
  });
  // Leaves lend their colour to the empty film round them: the smaller sizes of the picture mix it in, and a dark film would draw an outline round every tree.
  const copy = new ShaderMaterial({ uniforms: { map: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `uniform sampler2D map; varying vec2 vUv; void main(){
    ivec2 at = ivec2(vUv * vec2(${CELL_W}.0, ${CELL_H}.0)), last = ivec2(${CELL_W - 1}, ${CELL_H - 1}); vec4 here = texelFetch(map, at, 0), film = texelFetch(map, ivec2(0, last.y), 0);
    float w = step(0.2, here.a) * 40.0; vec3 sum = clamp((here.rgb - film.rgb * (1.0 - here.a)) / max(here.a, 0.2), 0.0, 1.0) * w;
    if (w < 1.0) for (int y = -7; y <= 7; y++) for (int x = -7; x <= 7; x++) { vec4 t = texelFetch(map, clamp(at + ivec2(x, y), ivec2(0), last), 0); float d = float(x * x + y * y), k = step(0.99, t.a) / (1.0 + d * d); sum += t.rgb * k; w += k; }
    gl_FragColor = vec4(w > 0.0 ? sum / w : here.rgb, here.a); gl_FragColor = linearToOutputTexel(gl_FragColor); }` });
  const sheet = new BufferGeometry(); sheet.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); sheet.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const blit = new Scene(), blank = new Mesh(sheet, copy); blank.frustumCulled = false; blit.add(blank);
  const used: ShaderMaterial[] = [];
  const before = { target: renderer.getRenderTarget(), auto: renderer.autoClear, tone: renderer.toneMapping, clear: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.enabled };
  renderer.autoClear = false; renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = false;
  for (const rt of [colour, normal]) { renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); }
  subjects.forEach(({ name, members, behind }, i) => {
    let half = 0, top = 0; const stand = new Group(), skins: { mesh: Mesh; by: [ShaderMaterial, ShaderMaterial] }[] = [];
    for (const m of members) {
      const leaf = meshes.get(`${m.tree}_leaf0`)!, trunk = meshes.get(`${m.tree}_bark0`)!, box = leaf.geometry.boundingBox!, r = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 0.97 * m.scale;
      half = Math.max(half, members.length > 1 ? Math.hypot(m.x, m.z) + r * 0.8 : r); top = Math.max(top, box.max.y * 1.01 * m.scale);
      for (const [geometry, map, cut] of [[leaf.geometry, leaves, 0.4], [trunk.geometry, barkOf(m.tree), 0]] as const) {
        const mesh = new Mesh(geometry), by: [ShaderMaterial, ShaderMaterial] = [shader(map, 0, cut), shader(map, 1, cut)];
        (by[0].uniforms.tint!.value as Color).setRGB(...(cut > 0 ? m.tint : BARK_DIM));
        mesh.position.set(m.x, 0, m.z); mesh.rotation.y = m.turn; mesh.scale.setScalar(m.scale); stand.add(mesh); skins.push({ mesh, by }); used.push(...by);
      }
    }
    scene.clear(); scene.add(stand);
    camera.left = -half; camera.right = half; camera.bottom = 0; camera.top = top; camera.near = 0.1; camera.far = 200; camera.position.set(0, 0, 100); camera.updateProjectionMatrix();
    for (let view = 0; view < VIEWS; view++) {
      stand.rotation.y = view / VIEWS * Math.PI * 2;
      ([colour, normal] as const).forEach((rt, pass) => {
        for (const s of skins) s.mesh.material = s.by[pass]!;
        renderer.setRenderTarget(films[pass]!); renderer.setClearColor(pass === 0 ? behind : 0x8080ff, 0); renderer.clear(); renderer.render(scene, camera);
        copy.uniforms.map!.value = films[pass]!.texture; copy.needsUpdate = true;
        rt.viewport.set(i * CELL_W, view * CELL_H, CELL_W, CELL_H); rt.scissor.set(i * CELL_W, view * CELL_H, CELL_W, CELL_H); rt.scissorTest = true;
        rt.texture.generateMipmaps = i === subjects.length - 1 && view === VIEWS - 1;
        renderer.setRenderTarget(rt); renderer.render(blit, camera);
      });
    }
    const g = new BufferGeometry(), u0 = (i + 0.01) / subjects.length, u1 = (i + 0.99) / subjects.length, v0 = 0.004 / VIEWS, v1 = 0.996 / VIEWS;
    g.setAttribute('position', new BufferAttribute(new Float32Array([-half, 0, 0, half, 0, 0, half, top, 0, -half, top, 0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    card.set(name, g);
  });
  for (const rt of [colour, normal]) { rt.scissorTest = false; rt.viewport.set(0, 0, W, H); }
  renderer.setRenderTarget(before.target); renderer.autoClear = before.auto; renderer.toneMapping = before.tone; renderer.setClearColor(before.clear, before.alpha); renderer.shadowMap.enabled = before.shadow;
  for (const m of used) m.dispose(); for (const f of films) f.dispose(); copy.dispose(); sheet.dispose();
  return { albedo: colour.texture, normals: normal.texture, card, dispose() { colour.dispose(); normal.dispose(); } };
}
