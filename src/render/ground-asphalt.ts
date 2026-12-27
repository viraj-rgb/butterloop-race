import { SOAKED_ASPHALT } from './ground-weather.ts';

export const ROAD_GLSL = /* glsl */ `
uniform vec2 lap; // length, 1/length
uniform vec2 tunnel;
varying vec4 vRoad;  // lateral, lap distance, half width, racing line offset
varying vec4 vFlags; // left kerb, right kerb, enclosed, centre line
varying vec4 vExtra; // gravel trap left, gravel trap right, ramp (1 climbing to 2 lip), how hard cars brake here
float line(float x, float c, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, abs(x - c)); }
/** Which way is right of the road, from how the lateral distance changes over the screen. Forward is (z, -x) of it. */
vec3 roadRight(vec3 N) {
  vec3 px = dFdx(vWorld), py = dFdy(vWorld); float dx = dFdx(vRoad.x), dy = dFdy(vRoad.x), sx = dFdx(vRoad.y), sy = dFdy(vRoad.y), det = dx * sy - dy * sx;
  vec3 r = (px * sy - py * sx) * sign(det); r.y = 0.0; float l = dot(r, r); return l > 1e-12 && abs(det) > 1e-12 ? r * inversesqrt(l) : vec3(1.0, 0.0, 0.0);
}
vec3 tilt(vec3 N, vec3 R, vec2 t, float k) { return normalize(N + (R * t.x + vec3(R.z, 0.0, -R.x) * t.y) * k); }
`;

/**
 * Asphalt, paint and kerbs over whatever ground lies beside them.
 * FRESH: laid for racing, few faults. DRAINS: gullies and covers of a town or a port.
 */
export const ASPHALT = /* glsl */ `
  float d = vRoad.x, s = vRoad.y, h = vRoad.z, ad = abs(d);
  float dist = length(vWorld - cameraPosition);
  vec3 N = normalize(vWorldN), R = roadRight(N);
  Ground ground;
  float kerbOn = d < 0.0 ? vFlags.x : vFlags.y, kerbK = smoothstep(0.4, 0.6, kerbOn);
  float aaD = max(fwidth(d), 0.002), aaS = max(fwidth(s), 0.002);
  bool fineOn = uFine > 0.5; float near = 1.0 - smoothstep(16.0, 52.0, dist);
  vec2 rp = vec2(d, s);
  // The aggregate itself: slopes, height, how light each stone is. Only the mean is left at a distance.
  vec4 grain = vec4(0.5, 0.5, 0.30, 0.27);
  if (near > 0.0) { vec2 gu = rp * 0.91; grain = fineOn ? pick(tLandN, GRAIN, gu, shifted(gu, 0.05)) : landX(GRAIN, gu); }
  float crumble = (vnoise(vec2(s * 1.7, d * 0.4)) - 0.5) * 0.20 + (vnoise(vec2(s * 0.31, 3.0)) - 0.5) * 0.30 + (grain.z - 0.30) * 0.10 * near;
  if (fineOn) crumble -= 0.16 * smoothstep(0.62, 0.86, vnoise(vec2(s * 0.62, 9.0 + sign(d)))) + 0.05 * (vnoise(vec2(s * 7.0, d * 5.0)) - 0.5);
  float edge = mix(h + 0.34 + crumble, h + 0.02, kerbK);
  float onRoad = max(1.0 - smoothstep(edge - aaD, edge + aaD, ad), smoothstep(0.4, 0.6, vFlags.z));
  if (onRoad < 0.999) {
    vec4 sp = vSplat;
    float shoulder = 1.0 - smoothstep(edge + 0.15, edge + 1.5 + (vnoise(vec2(s * 0.5, 8.0)) - 0.5) * 1.7 + (vnoise(vec2(s * 2.1, d)) - 0.5) * 0.7, ad);
    #ifdef PARK
    float trapEdge = h + 4.5 + (vnoise(vec2(s * 0.35, 5.0)) - 0.5) * 0.9, trap = smoothstep(trapEdge - 0.25, trapEdge + 0.25, ad) * (d < 0.0 ? vExtra.x : vExtra.y);
    sp.y = max(sp.y, trap * 1.4); sp.x = max(sp.x, 1.0 - shoulder);
    #elif !defined(WET)
    sp.y = max(sp.y, shoulder);
    #endif
    ground = shadeGround(vWorld, N, sp, dist);
    #ifdef PARK
    #ifndef STRIP
    // Wheels run wide here: turf worn to earth behind the kerbs and along the edge, with two ruts in it.
    float rim = ad - mix(edge, h + 1.1, kerbK), often = smoothstep(0.38, 0.66, vnoise(vec2(s * 0.036, 20.0 + sign(d))) * 0.75 + 0.35 * kerbK), ragged = vnoise(vec2(s * 0.8, d * 1.3)) - 0.5;
    float trodden = (1.0 - smoothstep(0.0, 1.5, rim + ragged * 1.1)) * often * step(0.0, rim), trackIn = exp(-pow((rim - 0.55 + ragged * 0.3) / 0.20, 2.0)) * often;
    ground.albedo = mix(ground.albedo, mix(vec3(0.150, 0.108, 0.066), vec3(0.205, 0.165, 0.105), vnoise(vec2(s * 2.3, d * 2.9))) * (0.55 + 1.0 * grain.w * 1.4), clamp(trodden + trackIn * 0.6, 0.0, 0.92)); ground.rough = mix(ground.rough, 1.0, trodden);
    #endif
    #endif
    // The lip of the asphalt stands proud and shades what lies beside it.
    ground.albedo *= 1.0 - 0.62 * (1.0 - smoothstep(0.0, 0.11, ad - edge)) * (1.0 - kerbK) * near;
  } else { ground.albedo = vec3(0.0); ground.normal = N; ground.rough = 1.0; }

  if (onRoad > 0.001) {
    vec2 uv = rp * 0.27;
    vec3 a, nr;
    if (fineOn) { Shift sa = shifted(uv, 0.17); a = pick(tLand, ASPHALT, uv, sa).rgb; nr = pick(tLandN, ASPHALT, uv, sa).rgb; } else { a = land(ASPHALT, uv); nr = landN(ASPHALT, uv); }
    vec3 b = land(ASPHALT, uv.yx * 0.19 + 0.21);
    float wide = fbm3(vec2(d * 0.22, s * 0.035)), fine = fbm3(vec2(d * 1.4, s * 0.16)), side = d < 0.0 ? 0.0 : 1.0;
    float wander = 0.55 * (vnoise(vec2(s * 0.21, 1.0)) - 0.5) + 0.12 * (vnoise(vec2(s * 1.9, 5.0)) - 0.5);
    #ifdef STRIP
    float ld = abs(d) - 4.4;
    #else
    float ld = d - vRoad.w;
    #endif
    float groove = exp(-pow((abs(ld) - 0.85) / 0.55, 2.0)) + 0.35 * exp(-pow(ld / 1.9, 2.0));
    // Every lane of the paver came out a little different.
    float strip = floor((d + h) / (h * 0.667)), batch = floor(s / 137.0 + strip * 0.37), mixTone = 0.90 + 0.20 * hash21(vec2(batch, strip + 3.0));
    #ifdef FRESH
    float age = 0.12 + 0.25 * smoothstep(0.55, 0.75, vnoise(vec2(s * 0.009, 5.0)));
    vec3 c = mix(vec3(0.066, 0.066, 0.070), vec3(0.096, 0.095, 0.095), wide) * mixTone;
    #else
    float age = 0.35 + 0.65 * smoothstep(0.35, 0.68, vnoise(vec2(s * 0.011, 5.0)));
    vec3 c = mix(vec3(0.080, 0.079, 0.082), vec3(0.128, 0.125, 0.121), wide) * mixTone;
    #endif
    c *= 0.30 + 0.70 * grey(mix(a, b, 0.4)) * 4.35;
    // Bitumen worn off the tops: pale stones in dark binder. Wheels polish them.
    float polish = clamp(groove, 0.0, 1.0), stone = grain.w * 3.7;
    c *= mix(1.0, 0.34 + 0.66 * stone, near * (0.62 + 0.25 * age)); c *= 1.0 - 0.10 * polish;
    float r = mix(0.72, 0.94, nr.z) - 0.10 * (grain.z - 0.30) * near - (1.0 - wide) * 0.08 - 0.13 * polish;
    vec2 nxy = (nr.xy * 2.0 - 1.0) * 0.45 + (grain.xy * 2.0 - 1.0) * near * (1.05 - 0.45 * polish);

    // Repairs: squares cut out and filled with another mix, tar along the cut.
    vec2 cell = vec2(floor(s / 19.0), side); float luck = hash21(cell + 7.0), luck2 = hash21(cell + vec2(31.0, 5.0)), luck3 = hash21(cell + vec2(3.0, 57.0));
    #ifdef FRESH
    float has = step(0.93, luck);
    #else
    float has = step(0.66, luck);
    #endif
    vec2 half2 = vec2(mix(0.45, h * 0.36, luck2), mix(0.7, 7.5, luck3 * luck3)), box = abs(vec2(ad - mix(0.7, h - 0.5, luck3) , mod(s, 19.0) - 9.5)) - half2;
    float cut = max(box.x, box.y) + (fine - 0.5) * 0.05, aaC = aaD + aaS, inPatch = has * (1.0 - smoothstep(-aaC, aaC, cut)), seal = has * line(cut, 0.0, 0.030, aaC) * step(0.12, fine);
    c = mix(c, c * mix(0.50, 1.22, fract(luck * 91.0)), inPatch); r = mix(r, r - 0.06, inPatch); nxy = mix(nxy, nxy * 0.72, inPatch);
    if (box.x > box.y) nxy.x += sign(d) * 0.30 * seal; else nxy.y += 0.30 * seal;
    // The seam between two lanes of the paver, and joints across where a day's work ended.
    #ifndef STRIP
    float seam = line(d, 0.24 + wander * 0.10, 0.008 + 0.010 * fine, aaD) * smoothstep(0.42, 0.80, vnoise(vec2(s * 0.35, 2.0))) * 0.55, dayS
    #else
    float seam = line(d, 0.24 + wander * 0.10, 0.012 + 0.012 * fine, aaD) * step(0.36, vnoise(vec2(s * 0.35, 2.0))), dayS
    #endif
    = mod(s, 137.0), joint = max(seam * 0.8, line(dayS, 1.0 + wander * 0.04, 0.02, aaS) * 0.9) + seal;
    // Cracks open and sealed, oil, stray tyre marks.
    float faults = 1.0 - smoothstep(70.0, 170.0, dist); vec4 wear = vec4(0.0);
    if (faults > 0.0) { vec2 wu = rp * 0.125; wear = fineOn ? pick(tLandN, WEAR, wu, shifted(wu, 0.11)) : landX(WEAR, wu); wear *= faults; }
    float rimNear = smoothstep(h - 1.6, h + 0.1, ad), tiredHere = smoothstep(0.40, 0.70, vnoise(vec2(s * 0.031, d * 0.21 + 2.0)) + 0.25 * rimNear);
    float crack = wear.r * clamp(age * 1.25 * tiredHere + rimNear * age * 0.7, 0.0, 1.0) * (1.0 - inPatch);
    #ifdef STRIP
    float tar = wear.g * smoothstep(0.66, 0.74, vnoise(vec2(s * 0.017, 13.0)));
    #elif defined(FRESH)
    float tar = wear.g * smoothstep(0.72, 0.82, vnoise(vec2(s * 0.017, 13.0)));
    #else
    float tar = wear.g * smoothstep(0.42, 0.56, vnoise(vec2(s * 0.019, 13.0)));
    #endif
    tar = clamp(tar + joint * faults, 0.0, 1.0);
    c = mix(c, vec3(0.015), crack * 0.85); r = mix(r, 0.96, crack); nxy *= 1.0 - 0.5 * crack;
    c = mix(c, vec3(0.0165, 0.016, 0.0165), tar * 0.86);
    #ifdef STRIP
    r = mix(r, 0.40, tar * 0.85);
    #else
    r = mix(r, max(r, 0.70), tar * 0.85); // duller than new tar, or every seam lights up white against a low sun
    #endif
    nxy *= 1.0 - 0.72 * tar; joint = tar;

    // Rubber laid down along the racing line, as two tyre tracks and streaks.
    float streak = smoothstep(0.35, 0.8, vnoise(vec2(d * 5.0 + wander * 6.0, s * 0.045))), threads = vnoise(vec2(d * 23.0, s * 0.11));
    float rubber = clamp(groove * (0.36 + 0.46 * streak + 0.18 * threads), 0.0, 0.85);
    #ifndef STRIP
    // Black pairs where cars brake, each starting faint and ending where the wheels rolled again.
    float brake = vExtra.w, skid = 0.0;
    if (fineOn) for (int i = 0; i < 4; i++) {
      float fi = float(i), at = s / (21.0 + 9.0 * fi) + fi * 0.37, id = floor(at), f = at - id, w1 = hash21(vec2(id, fi + 71.0)), w2 = hash21(vec2(id, fi + 83.0)), w3 = hash21(vec2(id, fi + 97.0));
      float off = ld - (w1 - 0.5) * 3.4 - (w2 - 0.5) * 1.3 * f, pair = w3 > 0.6 ? abs(off) : abs(abs(off) - 0.78), on = smoothstep(w2 * 0.85, w2 * 0.85 + 0.12, brake + 0.13);
      float body = (1.0 - smoothstep(0.085, 0.125 + aaD, pair)) * smoothstep(0.02 + 0.3 * w1, 0.5 + 0.3 * w1, f) * (1.0 - smoothstep(0.90, 0.97, f)) * (0.62 + 0.38 * smoothstep(-0.2, 0.5, cos(pair * 62.0)));
      skid = max(skid, body * on * (0.45 + 0.5 * w3));
    }
    rubber = clamp(rubber + 0.22 * brake * groove, 0.0, 0.88); rubber = max(rubber, skid * 0.92); rubber = max(rubber, wear.a * 0.7 * smoothstep(0.35, 0.6, vnoise(vec2(s * 0.05, 41.0))));
    #endif
    c = mix(c, c * vec3(0.30, 0.30, 0.32) + 0.003, rubber); r = mix(r, 0.50, rubber * 0.75); nxy *= 1.0 - 0.45 * rubber;
    // Oil and damp stains.
    float stain = smoothstep(0.62, 0.85, fine) * 0.30 + wear.b * 0.42 * (0.35 + 0.65 * smoothstep(0.35, 0.6, wide));
    c *= 1.0 - stain * (1.0 - 0.4 * grain.w); r -= stain * 0.30;
    // Dust, grit and leaves gather at the edges, and in between the tracks.
    #ifndef WET
    float drift = smoothstep(h - 1.7, h + 0.3, ad + (fine - 0.5) * 1.8 + (nr.z - 0.8) * 1.2) * (1.0 - vFlags.z), loose = 0.0;
    if (fineOn && near > 0.0) { vec4 p = pebbles(rp, 0.30, 0.93 - 0.17 * drift); loose = p.z * smoothstep(0.10, 0.75, drift) * near; nxy = mix(nxy, (p.xy * 2.0 - 1.0) * 1.5, loose); c = mix(c, vec3(0.215, 0.20, 0.175) * (0.30 + 1.1 * p.w), loose); r = mix(r, 0.9, loose); }
    #ifdef FRESH
    c = mix(c, vec3(0.150, 0.132, 0.100), drift * 0.22 * (1.0 - loose)); r = mix(r, 0.95, drift * 0.3);
    // Marbles: crumbs of rubber off the racing line.
    if (fineOn && near > 0.0) { vec4 m = pebbles(rp + 0.31, 0.43, 0.84 - 0.10 * fine); float marbles = m.z * smoothstep(2.4, 4.6, abs(ld)) * smoothstep(0.34, 0.62, fine) * near; c = mix(c, vec3(0.013), marbles * 0.8); nxy = mix(nxy, m.xy * 2.0 - 1.0, marbles * 0.6); }
    #else
    c = mix(c, vec3(0.195, 0.168, 0.130) * (0.7 + 0.6 * grain.w), drift * 0.52 * (1.0 - loose)); r = mix(r, 0.96, drift * 0.6); nxy *= 1.0 - 0.3 * drift;
    #endif
    #endif

    // Paint: a skin a few millimetres thick. It goes first off the tallest stones, where tyres cross it, and along cracks.
    float worn = smoothstep(0.24, 0.52, fine * 0.75 + nr.z * 0.35);
    #ifdef PARK
    float lineAt = h - 0.12, lineW = 0.10;
    #else
    float lineAt = h - 0.28, lineW = 0.075;
    #endif
    float paint = line(ad + (vnoise(vec2(s * 9.0, side)) - 0.5) * 0.012, lineAt, lineW, aaD);
    float dash = smoothstep(0.0, aaS * 2.0, mod(s, 12.0)) * (1.0 - smoothstep(5.0 - aaS, 5.0 + aaS, mod(s, 12.0)));
    float centre = vFlags.w * line(d, 0.0, 0.07, aaD) * dash;
    vec3 paintC = mix(vec3(0.70, 0.69, 0.655), vec3(0.76, 0.40, 0.07), centre);
    paint = max(paint, centre);
    float ss = s > lap.x * 0.5 ? s - lap.x : s; // distance past the line, negative on the grid
    #ifdef STRIP
    centre = 0.0; paint = line(ad, h - 0.12, 0.10, aaD); paintC = vec3(0.74, 0.73, 0.70);
    stripRoad(c, r, nxy, paint, d, ss, h, fine, wide, aaD, aaS, dist);
    #else
    // Start line: chequered band.
    float band = step(-0.05, ss) * step(ss, 1.6) * step(ad, h - 0.35);
    float chk = mod(floor(d / 0.8) + floor(ss / 0.8), 2.0);
    // Grid boxes, eight staggered slots 8 m apart.
    if (ss < -2.0 && ss > -70.0) {
      float gs = -ss - 5.0; float slot = floor(gs / 8.0); float gx = mod(gs, 8.0);
      float cx = mod(slot, 2.0) < 0.5 ? -3.0 : 3.0;
      float inS = step(0.0, gs) * step(slot, 7.0);
      float bar = line(gx, 0.0, 0.09, aaS) * step(abs(d - cx), 1.35);
      float legs = line(abs(d - cx), 1.35, 0.07, aaD) * step(gx, 1.5);
      paint = max(paint, inS * max(bar, legs));
    }
    paintC = mix(paintC, mix(vec3(0.028), vec3(0.74), chk), band); paint = max(paint, band * 0.98);
    #endif
    float flake = smoothstep(0.10, 0.34, worn * 0.55 + 0.42 * (1.0 - grain.z * near) + (1.0 - near) * 0.10 - 0.30 * rubber - 0.35 * crack), film = paint * mix(0.20, 0.96, flake);
    float skin = clamp((ad - lineAt) / lineW, -1.0, 1.0); // its edges catch the light
    nxy = mix(nxy, nxy * 0.42 + vec2(sign(d) * skin * skin * skin * 0.35 * (1.0 - centre), 0.0), film * near);
    c = mix(c, paintC * (0.80 + 0.20 * nr.z) * (1.0 - 0.62 * rubber) * (1.0 - 0.16 * stain) * mix(1.0, 0.80 + 0.5 * grain.z, near), film); r = mix(r, 0.52 + 0.2 * (1.0 - worn), film * 0.85);
    #ifdef DRAINS
    // Gullies with iron grates along the kerb line, and covers in the lanes.
    if (near > 0.0) {
      float gc = floor(s / 26.0); vec2 gq = vec2(ad - (h - 0.62), (fract(s / 26.0) - 0.5) * 26.0), gh = vec2(0.17, 0.27); float frame = max(abs(gq.x) - gh.x, abs(gq.y) - gh.y), grate = (1.0 - smoothstep(-aaC, aaC, frame)) * step(0.35, hash21(vec2(gc, side + 17.0)));
      float slots = smoothstep(0.28, 0.40, abs(fract(gq.y * 13.0) - 0.5)) , rimG = smoothstep(-0.05, -0.03, frame); vec3 iron = mix(vec3(0.004), vec3(0.085, 0.074, 0.066) * (0.6 + stone * 0.4), max(slots, rimG));
      c = mix(c, iron, grate); r = mix(r, mix(0.9, 0.48, max(slots, rimG)), grate); nxy = mix(nxy, vec2(0.0), grate); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.10, frame)) * (1.0 - grate) * step(0.35, hash21(vec2(gc, side + 17.0)));
      float mc = floor(s / 71.0), ml = hash21(vec2(mc, 29.0)); vec2 mq = vec2(d - (ml - 0.5) * h, (fract(s / 71.0) - 0.5) * 71.0); float mr = length(mq), lid = 1.0 - smoothstep(0.33 - aaC, 0.33 + aaC, mr); vec2 studs = abs(fract(mq * 16.0) - 0.5);
      float stud = smoothstep(0.20, 0.30, max(studs.x, studs.y)); c = mix(c, vec3(0.070, 0.062, 0.057) * (0.7 + 0.5 * stud), lid); r = mix(r, 0.42 + 0.2 * stud, lid); nxy = mix(nxy, (studs - 0.25) * 0.5 * sign(mq), lid);
      c = mix(c, vec3(0.008), line(mr, 0.345, 0.012, aaC) * 0.9 + line(max(abs(mq.x), abs(mq.y)), 0.52 + 0.02 * fine, 0.015, aaC) * 0.7);
    }
    #endif
    #ifdef WET
    // Soaked: dark, glossy in the wheel tracks, mirror-flat where water stands.
    float pool = smoothstep(0.50, 0.60, fbm3(vec2(d * 0.20, s * 0.055) + 2.0) * 0.62 + fbm3(vec2(d * 0.7, s * 0.24)) * 0.38 + smoothstep(h - 2.2, h, ad) * 0.05 + (0.30 - grain.z) * 0.05 * near);
    c *= mix(0.60, 0.40, pool); r = mix(clamp(r * 0.44 - rubber * 0.08, 0.16, 0.42), 0.035, pool); nxy *= (1.0 - 0.93 * pool) * 0.75;
    #endif
${SOAKED_ASPHALT}    if (vFlags.z > 0.5 && ad > h + 0.3) c *= 0.75;
    vec3 rn = tilt(N, R, nxy, 0.55);
    ground.albedo = mix(ground.albedo, c, onRoad); ground.rough = mix(ground.rough, r, onRoad); ground.normal = normalize(mix(ground.normal, rn, onRoad));
  }
  // Raised kerbs: painted concrete blocks, chipped, scuffed and dusty.
  float k = kerbK * smoothstep(h - aaD, h + aaD, ad) * (1.0 - smoothstep(h + 1.1 - aaD, h + 1.1 + aaD, ad));
  if (k > 0.001) {
    float across = (ad - h) / 1.1, block = fract(s / 1.5), stripe = smoothstep(-aaS, aaS, abs(fract(s / 3.0) - 0.5) * 3.0 - 0.75), scuff = fbm3(vec2(d * 3.0, s * 0.7)), grit = vnoise(vec2(d * 11.0, s * 9.0));
    vec3 kc = mix(vec3(0.50, 0.030, 0.016), vec3(0.70, 0.685, 0.64), stripe) * (0.86 + 0.20 * grit);
    vec3 cement = vec3(0.30, 0.285, 0.255) * (0.55 + 0.45 * grain.w * 3.0);
    // Paint goes first off the ridges and corners.
    float speck = vnoise(vec2(d * 37.0, s * 31.0)), ridge = sin(s * 6.2832 * 3.3333), chip = smoothstep(0.63, 0.67 + 0.10 * (1.0 - near), scuff * 0.56 + grit * 0.26 + 0.16 * speck + 0.10 * ridge + 0.10 * (1.0 - across) + (0.30 - grain.z) * 0.25 * near); kc = mix(kc, cement, chip * 0.88);
    // Tyres drag their rubber along the kerb in threads, thickest on the ridges.
    float swipe = smoothstep(0.40, 0.72, vnoise(vec2(d * 5.0 + s * 0.35, s * 0.32))), threads = vnoise(vec2(d * 46.0 + s * 1.6, s * 0.55)) * 0.6 + vnoise(vec2(d * 17.0 + s * 0.8, s * 0.8)) * 0.4, black = swipe * mix(0.6, smoothstep(0.32, 0.66, threads + 0.10 * ridge + (speck - 0.5) * 0.25), near) * (1.0 - 0.55 * across); kc = mix(kc, vec3(0.030, 0.029, 0.030), clamp(black * 0.78, 0.0, 0.85)); kc *= 0.90 + 0.20 * speck * near;
    float gapS = min(block, 1.0 - block) * 1.5, gap = 1.0 - smoothstep(0.008, 0.012 + aaS, gapS), rims = 1.0 - smoothstep(0.0, 0.05, min(ad - h, h + 1.1 - ad));
    kc *= (1.0 - 0.75 * gap) * (1.0 - 0.45 * rims); kc = mix(kc, vec3(0.155, 0.125, 0.085), smoothstep(0.55, 1.05, across + (scuff - 0.5) * 0.8) * 0.55);
    float relief = (1.0 - smoothstep(20.0, 60.0, dist)); vec2 kn = vec2(-0.25 * sign(d) * cos(across * 3.1416), -cos(s * 6.2832 * 3.3333) * 0.42) * relief + (grain.xy * 2.0 - 1.0) * 0.35 * near;
    ground.albedo = mix(ground.albedo, kc, k); ground.rough = mix(ground.rough, mix(0.50, 0.85, chip) - 0.08 * black, k); ground.normal = normalize(mix(ground.normal, tilt(N, R, kn, 0.55), k));
    #ifdef SOAKED
    ground.albedo *= 1.0 - 0.35 * k * vOpen; ground.rough = mix(ground.rough, 0.24, k * vOpen);
    #endif
  }
`;
