import { CanvasTexture, Color, DoubleSide, FrontSide, type IUniform, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, type Texture, Vector2, Vector3, Vector4 } from 'three';
import { BEADS, BUMP, DIRT, FLAT_FIX, GRAPHICS, GROUND_SHADE, INDOOR, LIVERY, SEGMENT, TYRE, WEAVE } from './car-shader.ts';
import { MOOD_UNIFORMS } from './environment.ts';
import { NOISE_GLSL, patchMaterial } from './shader-chunks.ts';

/** Values that change per car, shared by all of its materials. */
export interface CarUniforms extends Record<string, IUniform> {
  uPaint: IUniform<Color>; uAccent: IUniform<Color>; uFlake: IUniform<number>;
  /** Headlights, brake lights, indicators (rain light), boost glow. */
  uLights: IUniform<Vector4>;
  /** 0 outdoors .. 1 deep in the tunnel, and phase along the lamps. */
  uIndoor: IUniform<Vector2>;
  tProbe: IUniform<Texture | null>; uProbe: IUniform<number>; uHeat: IUniform<number>;
  /** 0 day .. 1 night: lamps burn brighter. */
  uNight: IUniform<number>;
  /** 0 dry .. 1 soaked: water beads on the paint, everything gets glossier. */
  uWet: IUniform<number>;
  /** 0 clean .. 1 fresh out of the dragon's fire. */
  uSoot: IUniform<number>;
  /** Linear light from nearby street lamps and floodlights, set every frame. */
  uGlow: IUniform<Color>;
  /** Dust, wet mud and how far up they reach, each 0..1; and their colour. */
  uDirt: IUniform<Vector3>; uDirtColour: IUniform<Color>;
  /** Colour of the light lines (GLOWLINE) and of the light under the sills (UNDERGLOW). */
  uLine: IUniform<Color>;
}
export function carUniforms(): CarUniforms {
  return { uPaint: { value: new Color() }, uAccent: { value: new Color() }, uFlake: { value: 0.7 }, uLights: { value: new Vector4(1, 0, 0, 0) }, uIndoor: { value: new Vector2(0, 0) }, tProbe: { value: null }, uProbe: { value: 0 }, uHeat: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSoot: { value: 0 }, uGlow: { value: new Color(0, 0, 0) }, uDirt: { value: new Vector3() }, uDirtColour: { value: new Color(0.2, 0.15, 0.1) }, uLine: { value: new Color(0.3, 0.85, 1) } };
}

/** How one car's materials are built. `defines` switch on per-car painted detail. */
export interface CarLook {
  key: string; defines: readonly string[]; atlas: Texture | null; double: boolean;
  /** Race graphics, and the box they are projected from: half width, half length, bottom, top. */
  livery: Texture | null; liveryBox: Vector4;
  /** Front and rear axle, tyre radius, half length: where dirt lands. */
  axles: Vector4;
}

const defs = (look: CarLook, extra: Record<string, string | number> = {}): Record<string, string | number> => ({ ...Object.fromEntries(look.defines.map((d) => [d, 1])), ...(look.atlas ? { LAMP_TEX: 1 } : {}), ...(look.livery ? { LIVERY: 1 } : {}), ...extra });
const withAtlas = <T extends MeshStandardMaterial>(m: T, look: CarLook): T => { if (look.atlas) m.map = look.atlas; m.side = look.double ? DoubleSide : FrontSide; return m; };
const shared = (u: CarUniforms, look: CarLook) => ({ ...u, uAxles: { value: look.axles } });

const PROBE = (on: boolean) => (on ? 'uniform samplerCube tProbe;' : '');
const WORLD_REFLECTION = (n: string) => `inverseTransformDirection(reflect(-geometryViewDir, ${n}), viewMatrix)`;
/** A smooth panel facing the low sun would bloom into a white star over the car. */
const CALM_SUN = 'reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(3.5));';

/** Bodywork: clearcoated flake paint, carbon, lamps and cabin in one draw call. */
export function bodyMaterial(u: CarUniforms, probe: boolean, look: CarLook): MeshPhysicalMaterial {
  const mat = withAtlas(new MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.03, roughness: 1, metalness: 1 }), look);
  return patchMaterial(mat, {
    sheltered: true, key: `car-body-${look.key}-${probe}`, uniforms: { ...shared(u, look), tLivery: { value: look.livery }, uLivery: { value: look.liveryBox }, uClock: MOOD_UNIFORMS.uClock }, defines: defs(look),
    vertexPars: 'attribute vec4 _mat; varying vec4 vMat; varying vec3 vObj; varying vec3 vObjN;',
    vertex: [['begin_vertex', '#self\n vMat = _mat; vObj = position; vObjN = normal;']],
    fragmentPars: `${NOISE_GLSL}\n${BUMP}\n${SEGMENT}\n${LIVERY}\n${DIRT}\n${GROUND_SHADE}\n${WEAVE}\n${BEADS}\nvarying vec4 vMat; varying vec3 vObj; varying vec3 vObjN; uniform vec3 uPaint, uAccent; uniform float uFlake, uProbe, uNight, uWet, uSoot, uClock; uniform vec4 uLights;
#ifdef GLOWLINE
uniform vec3 uLine;
#endif
 ${PROBE(probe)}`,
    fragment: [
      ['lights_physical_pars_fragment', `#self\n${INDOOR}`],
      ['color_fragment', /* glsl */ `#self
  float kind = floor(vMat.x * 8.0 + 0.5);
  float isPaint = step(0.5, kind) * step(kind, 1.5), isAccent = step(1.5, kind) * step(kind, 2.5), isHead = step(2.5, kind) * step(kind, 3.5), isTail = step(3.5, kind) * step(kind, 4.5), isSide = step(4.5, kind) * step(kind, 5.5), isCarbon = step(6.5, kind);
  #ifdef FLAMES
  // The model gives the sill its colour a whole triangle at a time; draw the line itself here.
  if (isPaint + isAccent > 0.5) { float soft = max(fwidth(vObj.y), 1e-4); isAccent = 1.0 - smoothstep(-soft, soft, vObj.y - 2.155); isPaint = 1.0 - isAccent; }
  #endif
  float isLamp = isHead + isTail + isSide, coat = isPaint + isAccent * 0.9 + isCarbon * 0.8 + isLamp * 0.9, vinyl = 0.0;
#ifdef LINED
  // A shell seen from within: dark trim instead of paint.
  if (!gl_FrontFacing && kind != 6.0) { isPaint = 0.0; isAccent = 0.0; isCarbon = 0.0; coat = 0.0; diffuseColor.rgb = vec3(0.018, 0.018, 0.02); }
#endif
  vec3 carBase = diffuseColor.rgb, lampBase = carBase;
  float px = max(fwidth(vObj.x), fwidth(vObj.y)), ax = abs(vObj.x), size = length(fwidth(vObj));
  float panel = 0.0, led = 0.0, meshArea = 0.0, bracket = 0.0;
  vec3 tint = uPaint;
#ifdef LIVERY
  if (isPaint + isAccent > 0.5) {
    vec3 mark = liveryAt(vObj, normalize(vObjN)); mark.r *= isPaint;
    tint = mix(tint, uAccent, mark.r); tint = mix(tint, vec3(0.80, 0.79, 0.76), mark.g); tint = mix(tint, vec3(0.012, 0.012, 0.014), mark.b);
    carBase = mix(carBase, carBase * mix(mix(uAccent, vec3(0.80, 0.79, 0.76), mark.g), vec3(0.012, 0.012, 0.014), mark.b), isAccent); vinyl = max(max(mark.g, mark.b), mark.r * 0.55);
  }
#else
  carBase = mix(carBase, carBase * uAccent, isAccent);
#endif
  carBase = mix(carBase, carBase * tint, isPaint);
  ${GRAPHICS}
  float carbon = max(bracket, isCarbon); vec2 woven = vec2(1.0, 0.0);
  if (carbon > 0.5) {
    float fade = smoothstep(0.0012, 0.0042, size); woven = mix(weave(vObj, vObjN, normalize(vViewPosition * mat3(viewMatrix))), vec2(1.0, 0.0), fade);
    carBase = vec3(0.0145, 0.015, 0.0165) * woven.x * (isCarbon > 0.5 ? 0.35 + 0.65 * lampBase.r : 1.0); coat = max(coat, 0.75);
  }
  // Lenses are dark until lit: what shows by day is the reflector behind them.
  carBase = mix(carBase, carBase * 0.55, isHead); carBase = mix(carBase, carBase * 0.42, isTail);
  float dirt = dirtOn(vObj, vObjN) * (1.0 - 0.45 * isLamp) * (1.0 - step(5.5, kind) * step(kind, 6.5)), mud = uDirt.y / max(uDirt.x + uDirt.y, 1e-3);
  carBase = mix(carBase, uDirtColour * mix(1.0, 0.42, mud), dirt); coat *= 1.0 - dirt;
  // Scorched by the dragon: soot licked backwards over the shell, thinnest where the air washes it off.
  float soot = 0.0, singe = 0.0;
  if (uSoot > 0.004) { float s = fbm3(vec2(vObj.z * 1.3 + vObj.y * 0.6, vObj.x * 3.6 + vObj.y * 2.4) + 7.0) * 0.75 + fbm3(vec2(vObj.z * 5.0, vObj.x * 13.0 + vObj.y * 11.0)) * 0.35, e = s - 0.80 + uSoot * 0.54; soot = smoothstep(0.0, 0.22, e) * smoothstep(0.0, 0.12, uSoot) * (1.0 - vMat.x * step(2.5, kind) * step(kind, 5.5)); singe = smoothstep(0.02, 0.05, e) * (1.0 - smoothstep(0.05, 0.12, e)) * smoothstep(0.75, 1.0, uSoot) * (1.0 - vMat.x * step(2.5, kind)); }
  carBase = mix(carBase, vec3(0.011, 0.010, 0.009), soot * 0.9); coat *= 1.0 - soot * 0.85;
  // Wet: rough, non-metal surfaces darken as they soak.
  carBase *= 1.0 - uWet * 0.45 * (1.0 - coat) * step(0.45, vMat.y) * (1.0 - vMat.z);
  diffuseColor.rgb = carBase;`],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(clamp(vMat.y, 0.05, 1.0), mix(0.40, 0.30, vinyl), isPaint); roughnessFactor = mix(roughnessFactor, 0.36, isAccent); roughnessFactor = mix(roughnessFactor, 0.42, carbon); roughnessFactor = mix(roughnessFactor, 0.25, panel); roughnessFactor = mix(roughnessFactor, mix(0.92, 0.45, mud * uWet), dirt); roughnessFactor = mix(roughnessFactor, max(0.05, roughnessFactor * 0.35), uWet * (1.0 - 0.7 * dirt)); roughnessFactor = mix(roughnessFactor, 0.82, soot);'],
      ['metalnessmap_fragment', 'float metalnessFactor = mix(vMat.z, uFlake * 0.85 * (1.0 - vinyl), isPaint); metalnessFactor = mix(metalnessFactor, 0.2, isAccent) * (1.0 - max(panel, carbon)) * (1.0 - dirt);'],
      ['normal_fragment_begin', FLAT_FIX],
      ['normal_fragment_maps', /* glsl */ `#self
  vec3 lacquer = normal; // the clear coat stays smooth over flakes and weave
  if (isPaint * uFlake > 0.05 && size < 0.0016) {
    // Metallic flakes: tiny facets that sparkle close up and average out with distance.
    vec3 cell = floor(vObj * 900.0);
    vec3 fl = vec3(hash21(cell.xy + cell.z * 7.0), hash21(cell.yz + cell.x * 3.0), hash21(cell.zx + cell.y * 5.0)) - 0.5;
    normal = normalize(normal + fl * 0.22 * uFlake * (1.0 - vinyl) * (1.0 - smoothstep(0.0004, 0.0016, size)));
  }
  if (carbon > 0.5 && woven.y > 0.0) normal = bumpBy(normal, woven.y);
  if (uWet > 0.01 && coat > 0.0) lacquer = beads(lacquer, vObj, vObjN, uWet, uClock);`],
      ['clearcoat_normal_fragment_begin', '#ifdef USE_CLEARCOAT\n vec3 clearcoatNormal = lacquer;\n#endif'],
      ['emissivemap_fragment', /* glsl */ `#self
  float lampMax = max(max(lampBase.r, lampBase.g), lampBase.b);
  vec3 hue = lampBase / max(lampMax, 1e-4);
#ifdef LAMP_TEX
  float glow = smoothstep(0.05, 0.45, lampMax);
#else
  float glow = 1.0;
#endif
  if (isLamp > 0.5) {
    // Rows of small emitters behind the lens; from afar they melt into one shape.
    vec2 dot_ = fract(vec2(vObj.x + vObj.z, vObj.y) * 62.0) - 0.5; glow *= mix(0.35 + 1.5 * smoothstep(0.42, 0.10, length(dot_)), 1.0, smoothstep(0.0012, 0.005, px));
    glow *= 0.55 + 0.45 * abs(dot(normal, normalize(vViewPosition)));
  }
  float lamps = mix(0.34, 1.75, uNight); glow *= 1.0 - 0.8 * dirt;
  totalEmissiveRadiance += vec3(1.0, 0.16, 0.012) * singe * 0.9;
  totalEmissiveRadiance += isHead * glow * mix(hue, vec3(1.0, 0.95, 0.88), 0.7) * 6.0 * uLights.x * lamps;
  totalEmissiveRadiance += (isTail * glow + led) * mix(vec3(1.0, 0.012, 0.004), hue * vec3(1.0, 0.16, 0.12), glow * step(0.5, isTail) * 0.35) * (2.0 * uLights.x * lamps + 7.0 * uLights.y);
#ifdef GLOWLINE
  // Milky strips of light instead of indicators: a tint by day, a glow at night.
  diffuseColor.rgb = mix(diffuseColor.rgb, uLine * 0.4, isSide);
  totalEmissiveRadiance += isSide * uLine * mix(0.30, 2.2, uNight) * uLights.x * (1.0 - 0.8 * dirt);
#else
  totalEmissiveRadiance += isSide * glow * mix(vec3(1.0, 0.36, 0.04), hue, 0.3) * (uLights.z * 5.0 + 0.6 * uNight * uLights.x);
#endif
#ifdef UNDERGLOW
  // Tubes under the sills wash the lowest part of the car and whatever hangs there.
  totalEmissiveRadiance += (1.0 - isLamp) * uLine * (0.03 + 0.35 * diffuseColor.rgb) * uNight * uLights.x * (1.0 - smoothstep(0.08, 0.34, vObj.y)) * (0.35 + 0.65 * max(0.0, -vObjN.y)) * 1.6;
#endif`],
      ['lights_physical_fragment', '#self\n material.clearcoat *= coat; material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.02, uWet);'],
      ['lights_fragment_maps', /* glsl */ `#self
  { vec3 rv = ${WORLD_REFLECTION('geometryClearcoatNormal')}, rb = ${WORLD_REFLECTION('geometryNormal')}; float shade = groundShade(vObj.y, rv), shadeB = groundShade(vObj.y, rb);
  ${probe ? /* glsl */ `if (uProbe > 0.0) {
    if (coat > 0.0) clearcoatRadiance = mix(clearcoatRadiance, textureLod(tProbe, rv, 0.35).rgb, uProbe);
    // Paint and bright metal both show the live surroundings.
    float shiny = max(coat, step(0.6, metalnessFactor) * (1.0 - smoothstep(0.2, 0.5, roughnessFactor)));
    radiance = mix(radiance, textureLod(tProbe, rb, mix(0.8, 3.6, step(0.5, coat))).rgb, uProbe * 0.8 * shiny);
  }` : ''}
  clearcoatRadiance *= shade; radiance *= mix(1.0, shadeB, 0.85); }`],
      ['lights_fragment_end', /* glsl */ `#self
  indoors(reflectedLight, inverseTransformDirection(normal, viewMatrix), diffuseColor.rgb, vMat.w);
  clearcoatSpecularIndirect *= (1.0 - 0.8 * uIndoor.x) * mix(1.0, vMat.w, 0.8);
  { // Lamps overhead leave a soft streak in the clearcoat.
    vec3 rw = ${WORLD_REFLECTION('geometryClearcoatNormal')};
    float fres = 0.04 + 0.96 * pow(1.0 - saturate(dot(geometryClearcoatNormal, geometryViewDir)), 5.0);
    clearcoatSpecularIndirect += uGlow * coat * smoothstep(0.55, 0.97, rw.y) * (0.25 + fres) * 0.6 * vMat.w; }
  clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(3.5)); ${CALM_SUN}`],
    ],
  });
}

/** Windows: a light tint that lets the cabin show, under solid reflections. */
export function glassMaterial(u: CarUniforms, look: CarLook, probe = false): MeshPhysicalMaterial {
  const mat = new MeshPhysicalMaterial({ color: 0x080b0c, roughness: 0.02, metalness: 0, transparent: true, opacity: look.defines.includes('CLEAR_GLASS') ? 0.10 : 0.40, envMapIntensity: 1.15, specularIntensity: 1, ior: 1.52 });
  mat.depthWrite = false; mat.side = look.double ? DoubleSide : FrontSide;
  return patchMaterial(mat, {
    sheltered: true, key: `car-glass-${look.double}-${probe}`, uniforms: { ...shared(u, look), uClock: MOOD_UNIFORMS.uClock }, vertexPars: 'varying vec3 vObj; varying vec3 vObjN;', vertex: [['begin_vertex', '#self\n vObj = position; vObjN = normal;']],
    fragmentPars: `${NOISE_GLSL}\n${BUMP}\n${DIRT}\n${GROUND_SHADE}\n${BEADS}\nvarying vec3 vObj; varying vec3 vObjN; uniform float uWet, uProbe, uClock; ${PROBE(probe)}`,
    fragment: [['lights_physical_pars_fragment', `#self\n${INDOOR}`],
      ['color_fragment', '#self\n float dirt = dirtOn(vObj, vObjN) * 0.55; diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColour, dirt); diffuseColor.a = max(diffuseColor.a, dirt);'],
      ['normal_fragment_maps', '#self\n if (uWet > 0.01) normal = beads(normal, vObj, vObjN, uWet, uClock);'],
      ['lights_fragment_maps', `#self\n { vec3 rv = ${WORLD_REFLECTION('geometryNormal')};\n ${probe ? 'if (uProbe > 0.0) radiance = mix(radiance, textureLod(tProbe, rv, 0.35).rgb, uProbe);' : ''}\n radiance *= groundShade(vObj.y, rv); }`],
      ['lights_fragment_end', `#self\n indoors(reflectedLight, inverseTransformDirection(normal, viewMatrix), vec3(0.02), 1.0);\n ${CALM_SUN}`],
      // Reflections stay solid while the tint lets the cabin through.
      ['opaque_fragment', 'float fres = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 4.0); diffuseColor.a = clamp(diffuseColor.a + fres * 0.45 + dot(reflectedLight.directSpecular, vec3(0.3)), 0.0, 1.0);\n#self']],
  });
}

const WET_ROUGH = 'roughnessFactor = mix(roughnessFactor, max(0.06, roughnessFactor * 0.45), uWet);';
/** Wheels turn, so their dirt cannot follow the height above the road: it goes all the way round. */
const WHEEL_DIRT = 'float dirt = clamp((uDirt.x + uDirt.y) * (0.35 + 0.65 * uDirt.z), 0.0, 1.0), mud = uDirt.y / max(uDirt.x + uDirt.y, 1e-3);';

/** Wheels, calipers, axles and any other part that takes its look from the vertices. */
export function rimMaterial(u: CarUniforms, look: CarLook): MeshStandardMaterial {
  return patchMaterial(withAtlas(new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), look), {
    sheltered: true, key: `car-rim-${look.key}`, uniforms: u, vertexPars: 'attribute vec4 _mat; varying vec4 vMat; varying vec3 vObj;', vertex: [['begin_vertex', '#self\n vMat = _mat; vObj = position;']],
    fragmentPars: `${NOISE_GLSL}\nvarying vec4 vMat; varying vec3 vObj; uniform float uWet; uniform vec3 uAccent, uDirt, uDirtColour;`,
    fragment: [
      ['color_fragment', /* glsl */ `#self
  float isAccent = step(0.2, vMat.x) * step(vMat.x, 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uAccent, isAccent);
  ${WHEEL_DIRT} if (dirt > 0.01) dirt = smoothstep(0.25, 0.95, dirt * (0.55 + 0.9 * fbm3(vObj.zy * 9.0 + vObj.x * 6.0)) + 0.18 * dirt);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColour * mix(0.85, 0.36, mud), dirt * 0.85);
  diffuseColor.rgb *= 1.0 - uWet * 0.4 * step(0.5, vMat.y) * (1.0 - vMat.z);`],
      ['roughnessmap_fragment', `float roughnessFactor = mix(clamp(vMat.y, 0.06, 1.0), 0.9, dirt * 0.85); ${WET_ROUGH}`], ['metalnessmap_fragment', 'float metalnessFactor = vMat.z * (1.0 - dirt * 0.85);'],
      ['lights_physical_pars_fragment', `#self\n${INDOOR}`],
      // Rubber: a bright sky would otherwise leave a grey sheen over the whole tread.
      ['lights_fragment_end', `#self\n indoors(reflectedLight, inverseTransformDirection(normal, viewMatrix), diffuseColor.rgb, vMat.w);\n reflectedLight.indirectSpecular *= mix(1.0, mix(0.3, 0.8, uWet), smoothstep(0.6, 0.75, vMat.y) * (1.0 - vMat.z)); ${CALM_SUN}`]],
  });
}

/** Sidewall lettering, unrolled around the tyre: road tyres above, racing ones below. */
function sidewall(): CanvasTexture {
  const W = 4096, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
  const put = (text: string, x: number, y: number, size: number, stretch: number, font = '900', shade = 1) => { g.save(); g.globalAlpha = shade; g.translate(x, y); g.scale(stretch, 1); g.font = `${font} ${size}px "Arial Black", "Segoe UI", sans-serif`; g.fillText(text, 0, 0); g.restore(); };
  for (let i = 0; i < 2; i++) {
    const x = W * (0.25 + i * 0.5); put('TANUKI', x, 66, 92, 1.1); put('SPORT', x + 1010, 50, 40, 1.2, '700', 0.35); put('TUBELESS   RADIAL', x + 1010, 92, 26, 1.2, '700', 0.28);
    put('TANUKI', x, 194, 104, 1.45); put('GRAND PRIX', x + 1010, 194, 58, 1.35, '900', 0.8);
  }
  const t = new CanvasTexture(c); t.wrapS = RepeatWrapping; t.anisotropy = 8; return t;
}
let letters: CanvasTexture | null = null;

export type TyreStyle = 'letters' | 'slick' | 'groove' | 'plain';
/** Outer radius, radius where the rim ends, and half the width. */
export interface TyreSize { radius: number; bead: number; half: number }
/**
 * Tyres. 'letters' has a cut road tread, 'slick' a smooth one with a coloured compound band, 'groove' four rings cut
 * into a slick; 'plain' takes its look from the vertices and atlas.
 */
export function tyreMaterial(u: CarUniforms, look: CarLook, style: TyreStyle, { radius, bead, half }: TyreSize, band: Color = new Color(0.8, 0.02, 0.01)): MeshStandardMaterial {
  if (style === 'plain') return rimMaterial(u, look);
  letters ??= sidewall();
  const mat = new MeshStandardMaterial({ color: 0x1d1d1e, roughness: 0.86, metalness: 0 }); mat.side = look.double ? DoubleSide : FrontSide;
  return patchMaterial(mat, {
    sheltered: true, key: `car-tyre-${style}-${look.double}`, uniforms: { ...u, tLetters: { value: letters }, uTyre: { value: new Vector3(radius, bead, half) }, uBand: { value: band } }, defines: style === 'letters' ? {} : style === 'groove' ? { SLICK: 1, GROOVE: 1 } : { SLICK: 1 },
    vertexPars: 'varying vec3 vW; varying float vSide;', vertex: [['begin_vertex', '#self\n vW = position; vSide = normal.x;']],
    fragmentPars: `${NOISE_GLSL}\nvarying vec3 vW; varying float vSide; uniform sampler2D tLetters; uniform vec3 uTyre, uBand, uDirt, uDirtColour; uniform float uWet;`,
    fragment: [
      ['color_fragment', /* glsl */ `#self
  ${TYRE}
  ${WHEEL_DIRT} dirt = clamp(dirt * (0.35 + 0.8 * vnoise(vec2(turn * 40.0, wall * 5.0)) + 0.5 * tread * cut), 0.0, 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColour * mix(0.8, 0.34, mud), dirt);
  diffuseColor.rgb *= 1.0 - 0.35 * uWet;`],
      ['roughnessmap_fragment', `float roughnessFactor = mix(mix(0.66, 0.55, text), 0.90, tread); roughnessFactor = mix(roughnessFactor, 0.95, dirt); ${WET_ROUGH}`], ['lights_physical_pars_fragment', `#self\n${INDOOR}`],
      ['lights_fragment_end', '#self\n indoors(reflectedLight, inverseTransformDirection(normal, viewMatrix), diffuseColor.rgb, 1.0);\n reflectedLight.indirectSpecular *= mix(0.62, 0.9, uWet); reflectedLight.directSpecular *= mix(0.22, 0.8, uWet); // dry rubber has no sheen at a glancing angle'],
    ],
  });
}

/**
 * Brake disc that glows when it is hot, with the caliper in the same draw:
 * vertices with _mat.x = 1 are disc, the rest take their look from the vertices.
 */
export function discMaterial(u: CarUniforms, radius: number): MeshStandardMaterial {
  return patchMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.95 }), {
    sheltered: true, key: 'car-disc', uniforms: { ...u, uDisc: { value: radius } }, vertexPars: 'attribute vec4 _mat; varying vec4 vMat; varying vec3 vW;', vertex: [['begin_vertex', '#self\n vW = position; vMat = _mat;']],
    fragmentPars: 'varying vec3 vW; varying vec4 vMat; uniform float uHeat, uDisc;',
    fragment: [['color_fragment', /* glsl */ `#self
  float isDisc = step(0.95, vMat.x), rr = length(vW.yz) / uDisc, ang = atan(vW.y, vW.z) / 6.28318;
  // Rows of drilled holes along swept lines, a polished swept face, a dark bell in the middle.
  float ring = (rr - 0.62) / 0.12, row = floor(ring), hole = 1.0 - smoothstep(0.16, 0.24, length(vec2((fract(ang * 26.0 + row * 0.33) - 0.5) * 1.5, fract(ring) - 0.5)));
  hole *= step(0.0, ring) * step(ring, 3.0); float bell = 1.0 - smoothstep(0.52, 0.54, rr), polish = 0.88 + 0.12 * sin(rr * 420.0 + sin(ang * 60.0));
  diffuseColor.rgb *= mix(1.0, mix(polish, 0.06, hole) * mix(1.0, 0.35, bell), isDisc);`],
      ['roughnessmap_fragment', 'float roughnessFactor = mix(clamp(vMat.y, 0.06, 1.0), mix(0.28, 0.6, bell), isDisc);'], ['metalnessmap_fragment', 'float metalnessFactor = mix(vMat.z, 0.95 * (1.0 - hole), isDisc);'],
      ['emissivemap_fragment', '#self\n totalEmissiveRadiance += isDisc * mix(vec3(0.75, 0.045, 0.004), vec3(1.0, 0.30, 0.05), uHeat) * uHeat * uHeat * 6.0 * smoothstep(0.55, 0.92, rr) * (1.0 - 0.6 * hole);'], ['lights_physical_pars_fragment', `#self\n${INDOOR}`], ['lights_fragment_end', '#self\n indoors(reflectedLight, inverseTransformDirection(normal, viewMatrix), diffuseColor.rgb, 0.7);']],
  });
}
