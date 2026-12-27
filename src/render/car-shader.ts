/** Pieces of GLSL shared by the car materials in car-materials.ts. Body coordinates are metres, the nose points to -z. */

export const INDOOR = /* glsl */ `
uniform vec2 uIndoor; uniform vec3 uGlow;
void indoors(inout ReflectedLight light, vec3 n, vec3 base, float occ) {
  float dim = 1.0 - 0.86 * uIndoor.x;
  light.indirectDiffuse *= dim * occ; light.indirectSpecular *= dim * mix(1.0, occ, 0.7);
  // Street lamps and floodlights, mostly from above.
  light.indirectDiffuse += base * uGlow * (0.55 + 0.45 * n.y) * RECIPROCAL_PI * mix(1.0, occ, 0.6);
  // Lamps sweep over the car as it passes under them.
  float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * cos(uIndoor.y * 6.2832), 2.0);
  light.indirectDiffuse += uIndoor.x * vec3(1.0, 0.62, 0.30) * base * RECIPROCAL_PI * (0.4 + 2.2 * max(n.y, 0.0) * pulse + 0.9 * abs(n.x) * pulse);
}`;

/** Thin plates share vertices around their edges, which bends their normals. Trust the triangle when the two disagree. */
export const FLAT_FIX = /* glsl */ `#self
 { vec3 tri = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float area = dot(tri, tri); tri = area > 1e-24 ? tri / sqrt(area) : normal; if (dot(tri, vViewPosition) < 0.0) tri = -tri; normal = normalize(mix(normal, tri, 1.0 - smoothstep(0.55, 0.85, dot(normal, tri)))); nonPerturbedNormal = normal; }`;

/** Bumps a view-space normal by the screen-space slope of a height in metres. */
export const BUMP = /* glsl */ `
vec3 bumpSlope(vec3 n, float dhx, float dhy) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  vec3 bent = abs(det) * n - g; float size = dot(bent, bent);
  return size > 1e-24 ? bent / sqrt(size) : n; // slivers have no slope to measure
}
vec3 bumpBy(vec3 n, float h) { return bumpSlope(n, dFdx(h), dFdy(h)); }`;

export const SEGMENT = /* glsl */ `
float segment(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }`;

/**
 * Race graphics from one picture with five views of the car (tools/build-cars-livery.mjs): left, right, top, front, rear.
 * The surface's direction picks the view. Red marks the accent colour, green white, blue black.
 */
export const LIVERY = /* glsl */ `
#ifdef LIVERY
uniform sampler2D tLivery; uniform vec4 uLivery;
vec3 liveryAt(vec3 p, vec3 n) {
  vec3 dx = dFdx(p), dy = dFdy(p), a = abs(n); vec2 uv, gx, gy; vec4 cell; float tall = 1.0 / (uLivery.w - uLivery.z), wide = 0.5 / uLivery.x, along = 0.5 / uLivery.y;
  if (n.y > mix(0.62, 0.94, smoothstep(0.62, 0.86, abs(p.x) / uLivery.x)) && n.y > a.x) { uv = vec2(p.z * along + 0.5, 0.5 - p.x * wide); gx = vec2(dx.z * along, -dx.x * wide); gy = vec2(dy.z * along, -dy.x * wide); cell = vec4(0.0, 640.0, 2048.0, 320.0); }
  else if (a.x > a.z * 0.62) { float s = p.x < 0.0 ? 1.0 : -1.0; uv = vec2(s * p.z * along + 0.5, 1.0 - (p.y - uLivery.z) * tall); gx = vec2(s * dx.z * along, -dx.y * tall); gy = vec2(s * dy.z * along, -dy.y * tall); cell = vec4(0.0, s > 0.0 ? 0.0 : 320.0, 2048.0, 320.0); }
  else { float s = n.z < 0.0 ? -1.0 : 1.0; uv = vec2(s * p.x * wide + 0.5, 1.0 - (p.y - uLivery.z) * tall); gx = vec2(s * dx.x * wide, -dx.y * tall); gy = vec2(s * dy.x * wide, -dy.y * tall); cell = vec4(s > 0.0 ? 1024.0 : 0.0, 960.0, 1024.0, 192.0); }
  if (n.y < -0.72) return vec3(0.0);
  vec2 size = vec2(2048.0, 1152.0), px = clamp(uv * cell.zw, vec2(1.0), cell.zw - 1.0);
  return textureGrad(tLivery, (cell.xy + px) / size, gx * cell.zw / size, gy * cell.zw / size).rgb;
}
#endif`;

/** Dirt thrown up by the wheels. x: dust, y: wet mud, z: how far up it has come. */
export const DIRT = /* glsl */ `
uniform vec3 uDirt, uDirtColour; uniform vec4 uAxles; // front and rear axle, tyre radius, half length
float dirtOn(vec3 p, vec3 n) {
  float total = uDirt.x + uDirt.y; if (total < 0.01) return 0.0;
  float h = p.y / (uAxles.z * mix(1.9, 3.4, uDirt.z)), low = 1.0 - smoothstep(0.15, 1.0, h), side = smoothstep(0.35, 0.8, abs(n.x));
  // Fans behind each wheel, and the tail that drives in its own dust.
  vec2 back = vec2(p.z + uAxles.x, p.z - uAxles.y) - uAxles.z * 0.7; back = smoothstep(vec2(-0.55), vec2(0.0), back) * exp(-max(back, 0.0) * 1.7);
  float fan = max(back.x, back.y) * side * (1.0 - smoothstep(0.5, 1.35, h)), tail = smoothstep(0.55, 1.0, n.z) * smoothstep(0.6, 0.95, p.z / uAxles.w) * (1.0 - smoothstep(0.8, 1.9, h));
  float grain = fbm3(p.zy * vec2(3.4, 5.5) + p.x * 2.0) , fine = vnoise(p.zy * vec2(46.0, 58.0) + p.x * 40.0);
  float cover = total * (0.95 * low + 1.05 * fan + 0.75 * tail + 0.10 * max(n.y, 0.0) * uDirt.z);
  float film = smoothstep(0.12, 0.95, cover * (0.6 + 0.8 * grain)), splash = smoothstep(0.0, 0.10, cover * (0.55 + 0.75 * grain) + fine * 0.34 - 0.78);
  return clamp(max(film * 0.80, splash * 0.95), 0.0, 0.95);
}`;

/**
 * What the lacquer mirrors below the horizon is the road beside the car, which the car itself keeps dark.
 * `h` is the height above the road, `r` the mirrored direction in the world.
 */
export const GROUND_SHADE = /* glsl */ `
float groundShade(float h, vec3 r) {
  float reach = max(h, 0.02) * length(r.xz) / max(-r.y, 1e-3);
  return mix(1.0, mix(0.16, 1.0, smoothstep(0.05, 1.1, reach)), smoothstep(0.02, -0.12, r.y));
}`;

/** Woven carbon: 2 by 2 twill, each tow catching the light along its own fibres. x: tone, y: height for the bump. */
export const WEAVE = /* glsl */ `
vec2 weave(vec3 p, vec3 n, vec3 eye) {
  vec3 a = abs(n); vec2 q = (a.y > a.x && a.y > a.z ? p.xz : a.x > a.z ? p.zy : p.xy) * 230.0;
  q = vec2(q.x + q.y, q.x - q.y) * 0.7071; vec2 c = floor(q), f = fract(q) - 0.5;
  float over = step(1.5, mod(c.x + c.y, 4.0)), arch = 1.0 - 4.0 * (over > 0.5 ? f.y * f.y : f.x * f.x);
  float lie = over > 0.5 ? abs(eye.x + eye.y) : abs(eye.z - eye.y);
  return vec2(mix(0.55, 1.9, over > 0.5 ? 1.0 - lie * 0.55 : lie * 0.55) * (0.72 + 0.28 * arch), arch * 0.00016);
}`;

/**
 * Rain on a panel: domes on top, runs on the sides. Bends a normal by the exact slope of the water, because slopes taken from
 * neighbouring pixels turn small drops into squares.
 */
export const BEADS = /* glsl */ `
vec3 beads(vec3 bent, vec3 p, vec3 n, float wet, float clock) {
  float flat_ = step(0.55, abs(n.y)), h = 0.0; vec3 slope = vec3(0.0);
  // Domes that run out flat at the foot: a steep rim turns edge on to the eye, where the clear coat hides the paint and leaves a black speck.
  vec2 base = mix(vec2(p.z * 0.6 + p.x * 0.6, p.y * 0.85), p.xz, flat_);
  for (int k = 0; k < 2; k++) {
    float size = k == 0 ? 52.0 : 23.0; vec2 q = base * size, cid = floor(q), f = fract(q) - 0.5, j = vec2(hash21(cid + float(k) * 31.0), hash21(cid + 17.3)) - 0.5;
    float r = 0.14 + 0.24 * hash21(cid + 4.1); vec2 shape = mix(vec2(1.25, 0.8), vec2(1.0), flat_) / r, at = (f - j * 0.45) * shape;
    float tall = step(hash21(cid + 9.7), wet * (k == 0 ? 0.75 : 0.42)) * r / size * 0.42 * (1.0 - smoothstep(0.07, 0.24, fwidth(q.x) + fwidth(q.y))), round_ = max(0.0, 1.0 - dot(at, at)), dome = tall * round_ * round_;
    if (dome > h) { h = dome; vec2 g = -4.0 * tall * round_ * size * at * shape; slope = mix(vec3(g.x * 0.6, g.y * 0.85, g.x * 0.6), vec3(g.x, 0.0, g.y), flat_); }
  }
  // Runs crawl down the flanks.
  vec2 run = vec2((p.z + p.x) * 26.0, p.y * 3.0); float lane = floor(run.x), along = fract(run.y + clock * (0.10 + 0.25 * hash21(vec2(lane, 3.0))) + hash21(vec2(lane, 7.0)));
  float off = fract(run.x) - 0.5 + 0.12 * sin(p.y * 40.0 + lane), t = clamp(1.0 - abs(off) * 5.0, 0.0, 1.0);
  float tail = 0.0011 * smoothstep(0.75, 0.0, along) * step(hash21(vec2(lane, 1.0)), wet * 0.5) * (1.0 - flat_) * (1.0 - smoothstep(0.3, 0.8, fwidth(run.x)));
  if (t * t * (3.0 - 2.0 * t) * tail > h) slope = vec3(1.0, 0.0, 1.0) * (-130.0 * sign(off) * 6.0 * t * (1.0 - t) * tail);
  return bumpSlope(bent, dot(slope, dFdx(p)), dot(slope, dFdy(p)));
}`;

/** Per-car painted graphics. */
export const GRAPHICS = /* glsl */ `
#ifdef SPORTS_DETAIL
  // A full-width rear lamp panel over mesh, and a front intake.
  #ifdef LOWERED
  float py = vObj.y + 0.045;
  #else
  float py = vObj.y;
  #endif
  if (isPaint > 0.5 && vObj.z > 1.5 && py < 0.86) {
    float top = 0.775 + 0.035 * ax * ax, low = 0.60 + 0.10 * smoothstep(0.52, 0.86, ax);
    panel = smoothstep(px, -px, py - top) * smoothstep(px, -px, low - py) * smoothstep(px, -px, ax - 0.93);
    float bar = abs(py - (top - 0.030)) - 0.0085, hook = max(abs(ax - 0.875 + (py - top) * 0.3) - 0.009, max(py - top + 0.022, low + 0.012 - py));
    led = smoothstep(px, -px, min(bar, hook)) * step(ax, 0.895) * panel; meshArea = panel * step(py, top - 0.055) * step(ax, 0.80);
  } else if (isPaint > 0.5 && vObj.z < -2.0 && py < 0.45) {
    float w = 0.62 - (0.40 - py) * 0.9; panel = smoothstep(px, -px, py - 0.385) * smoothstep(px, -px, 0.265 - py) * smoothstep(px, -px, ax - w); meshArea = panel;
  }
  if (panel > 0.0) {
    vec2 hx = vec2(vObj.x, py) * 46.0; hx.x *= 1.1547; hx.y += mod(floor(hx.x), 2.0) * 0.5; vec2 hq = abs(fract(hx) - 0.5); float hex = smoothstep(0.30, 0.40, max(hq.x, hq.y));
    vec3 inner = mix(vec3(0.006), vec3(0.004 + 0.05 * hex), meshArea * (1.0 - smoothstep(0.004, 0.012, px)));
    carBase = mix(carBase, inner, panel); coat *= 1.0 - meshArea; isPaint *= 1.0 - panel;
  }
  // Bright brackets and fins become satin carbon; the tailpipes and mirrors stay metal.
  #ifndef CARBON_PARTS
  bracket = step(kind, 0.5) * step(0.3, vMat.z) * step(1.0, vObj.z) * (step(0.6, vObj.y) + step(vObj.y, 0.36) + step(0.24, ax)); bracket = min(bracket, 1.0);
  #endif
#endif
#ifdef FLAMES
  // Hot-rod flames licking back from the nose over the bonnet and flanks, with a thin bright outline.
  if (isPaint > 0.5) {
    float side = step(0.5, abs(vObjN.x)), band = mix(1.0, 1.0 - smoothstep(2.62, 2.72, vObj.y), side);
    float lane = mix(vObj.x * 3.2 + 7.5, (vObj.y - 2.04) * 7.5, side), k = floor(lane), w = abs(fract(lane) - 0.5) * 2.0;
    float along = vObj.z + 2.8 + 0.07 * sin((vObj.z + k) * 5.0), reach = 1.2 + 1.6 * hash21(vec2(k, 5.0));
    float edge = reach * (1.0 - pow(w, 1.6)) + 0.5 - along;
    float fire = smoothstep(-px * 1.5, px * 1.5, edge) * band, line = (smoothstep(-px * 1.5, px * 1.5, edge + 0.03) - smoothstep(-px * 1.5, px * 1.5, edge)) * band;
    carBase = mix(carBase, carBase / max(uPaint, vec3(0.02)) * uAccent, fire);
    carBase = mix(carBase, vec3(0.85, 0.8, 0.7) * vColor.rgb, line * 0.9);
  }
#endif
#ifdef STRIPES
  // Racing livery: twin stripes over the top and a sweep along the flanks in the accent colour.
  if (isPaint > 0.5) {
    float top = step(0.35, vObjN.y), lineA = smoothstep(px, -px, abs(ax - 0.11) - 0.035);
    float sweep = smoothstep(px, -px, vObj.y - (0.30 + 0.16 * smoothstep(-0.8, 0.9, vObj.z)) ) * step(0.4, abs(vObjN.x));
    float a = max(lineA * top, sweep);
    carBase = mix(carBase, carBase / max(uPaint, vec3(0.02)) * uAccent, a);
  }
#endif
#ifdef ROUNDEL
  // Door roundel with a race number.
  if (isPaint + isAccent > 0.5 && abs(vObjN.x) > 0.5) {
    vec2 q = vec2(vObj.z - 0.05, vObj.y - 0.66) * vec2(-sign(vObj.x), 1.0); float d = length(q);
    float disc = smoothstep(px, -px, d - 0.205), ring = smoothstep(px, -px, abs(d - 0.205) - 0.012);
    // Seven-segment 4: upper left, both right, and the bar across the middle.
    vec2 g = q / 0.13; float seg = min(min(segment(g, vec2(-0.42, 0.0), vec2(-0.42, 0.85)), segment(g, vec2(0.42, -0.85), vec2(0.42, 0.85))), segment(g, vec2(-0.42, 0.0), vec2(0.42, 0.0)));
    float digit = smoothstep(px / 0.13, -px / 0.13, seg - 0.13);
    carBase = mix(carBase, vec3(0.8) * vColor.rgb, disc); carBase = mix(carBase, vec3(0.01), max(digit * disc, ring));
  }
#endif`;

/** The sidewall and tread of a tyre. `wall` runs 0 at the rim to 1 at the tread. */
export const TYRE = /* glsl */ `
  float r = length(vW.yz), turn = atan(vW.y, vW.z) / 6.28318, across = vW.x / uTyre.z, away = fwidth(r);
  float wall = clamp((r - uTyre.y) / (uTyre.x - uTyre.y), 0.0, 1.0), tread = smoothstep(uTyre.x * 0.938, uTyre.x * 0.955, r), outer = step(0.2, vSide), text = 0.0, cut = 1.0;
  float wear = vnoise(vec2(turn * 260.0, across * 4.0)) * 0.6 + vnoise(vec2(turn * 900.0, across * 22.0)) * 0.4;
  float high = min((uTyre.x - uTyre.y) * 0.60, 0.050), mid = uTyre.y + (uTyre.x - uTyre.y) * 0.47, v = (r - mid) / high + 0.5;
  float near_ = 1.0 - smoothstep(0.0012, 0.0035, away);
  text = step(0.0, v) * step(v, 1.0) * outer * (1.0 - tread);
#ifdef SLICK
  text *= texture2D(tLetters, vec2(turn, 0.5 + 0.5 * v)).r;
  float band = smoothstep(uTyre.y + 0.010, uTyre.y + 0.013, r) * (1.0 - smoothstep(uTyre.y + 0.019, uTyre.y + 0.022, r)) * step(0.2, abs(vSide));
  #ifdef GROOVE
  for (int k = 0; k < 4; k++) cut = min(cut, smoothstep(0.028, 0.040, abs(across - (float(k) - 1.5) * 0.36)));
  cut = mix(1.0, cut, tread); band = 0.0;
  #endif
  // Scrubbed rubber: grey and streaky round the tread, fine rings on the wall.
  diffuseColor.rgb *= mix(1.0 + 0.10 * sin(r * 1500.0) * near_, 1.35 + 1.1 * wear, tread) * mix(0.25, 1.0, cut);
  diffuseColor.rgb = mix(diffuseColor.rgb, uBand * 0.75, band);
#else
  text *= texture2D(tLetters, vec2(turn, 0.5 * v)).r;
  // Road tread: ribs, then slanted blocks towards the shoulders.
  float ax = abs(across); float grooves = smoothstep(0.030, 0.050, abs(ax - 0.30)) * smoothstep(0.020, 0.036, ax);
  float sipe = smoothstep(0.03, 0.09, abs(fract(turn * 64.0 + ax * 1.6) - 0.5)), fine = smoothstep(0.02, 0.06, abs(fract(turn * 128.0 - ax * 1.2) - 0.5));
  float blocks = min(grooves, mix(mix(1.0, fine, 0.45), sipe, step(0.33, ax))); cut = mix(1.0, blocks, tread); cut = mix(mix(1.0, 0.86, tread), cut, 1.0 - smoothstep(0.004, 0.012, away));
  diffuseColor.rgb *= mix(1.0, 1.25 + 0.9 * wear, tread) * mix(0.28, 1.0, cut);
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.575, 0.55), text * 0.92);`;
