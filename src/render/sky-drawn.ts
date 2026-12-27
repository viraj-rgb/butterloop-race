import { Color, Vector4 } from 'three';
import type { DrawnSky } from './environment.ts';

/** Night and cloud, drawn. `disc` 0 is the lighting bake, which leaves out the moon and the stars: the moon is a real light. */
export const DRAWN = /* glsl */ `
uniform vec3 skyLow, skyHigh, cloudLit, cloudShade; uniform vec4 skyMix; uniform vec2 skyHaze; uniform float uClock; uniform vec4 uFlash;
float starField(vec3 d, float scale, float share, float px) {
  vec3 p = d * scale, id = floor(p), f = p - id - 0.5;
  float h = hash21(id.xy + id.z * 17.13); if (h < 1.0 - share) return 0.0;
  vec3 off = (vec3(hash21(id.yz + 3.1), hash21(id.zx + 7.7), hash21(id.xy + 11.3)) - 0.5) * 0.7;
  float r = max(0.055, px * scale * 0.75), twinkle = 0.75 + 0.25 * sin(uClock * (2.0 + 5.0 * off.x) + h * 900.0);
  float bright = pow((h - 1.0 + share) / share, 3.0) * 2.6 + 0.35;
  return bright * twinkle * smoothstep(r, r * 0.25, length(f - off)) * min(1.0, 0.11 / r);
}
vec3 skyColour(vec3 d, float az, float el) {
  float up = max(d.y, 0.0), toSun = max(dot(d, uSunDir), 0.0), cover = skyMix.x;
  vec3 c = mix(skyLow, skyHigh, pow(clamp(el / 1.25, 0.0, 1.0), 0.55));
  if (disc > 0.5 && skyMix.y > 0.0 && el > 0.0) {
    float px = length(fwidth(d)), band = dot(d, normalize(vec3(0.62, 0.42, 0.66)));
    float river = exp(-band * band * 26.0) * smoothstep(0.30, 0.72, fbm3(d.xz * 5.0 + d.y * 3.0));
    float seen = skyMix.y * smoothstep(0.03, 0.30, el);
    c += vec3(0.040, 0.046, 0.066) * river * seen;
    c += (vec3(0.80, 0.88, 1.0) * starField(d, 62.0, 0.035, px) + vec3(1.0, 0.90, 0.78) * starField(d.zxy, 118.0, 0.030 + 0.05 * river, px) * 0.6) * seen * 0.75;
  }
  float a = acos(clamp(dot(d, uSunDir), -1.0, 1.0));
  float veil = 0.0;
  // Two layers of cloud on a flat ceiling, the lower one torn by the upper one.
  if (el > -0.03) {
    vec2 p = d.xz / (up + 0.16); float t = uClock * 0.006;
    float big = fbm3(p * 0.62 + vec2(t, t * 0.4) + 5.0), fine = fbm3(p * 1.9 + big * 1.6 + vec2(t * 2.2, 0.0));
    float body = big * 0.62 + fine * 0.38, edge = 0.78 - 0.62 * cover;
    veil = smoothstep(edge, edge + mix(0.16, 0.30, cover), body) * smoothstep(-0.03, 0.10, el);
    float thick = smoothstep(edge + 0.05, edge + 0.42, body + (fine - 0.5) * 0.35);
    // Cloud towards the light stands in the way of it: one more look in that direction gives the banks a bright and a dark side.
    vec2 on = p + uSunDir.xz / (abs(uSunDir.y) + 0.35) * 0.30; float ahead = fbm3(on * 0.62 + vec2(t, t * 0.4) + 5.0) * 0.62 + fbm3(on * 1.9 + big * 1.6 + vec2(t * 2.2, 0.0)) * 0.38;
    vec3 cloud = mix(cloudLit, cloudShade, clamp(thick * mix(0.75, 0.62, cover) + (ahead - body) * 1.3, 0.0, 1.0)) * (1.0 + clamp((body - ahead) * 1.8, -0.25, 0.45));
    cloud += cloudLit * (1.1 * pow(toSun, 6.0) + 1.5 * pow(toSun, 40.0)) * (1.0 - 0.65 * thick) * mix(1.0, 0.45, cover);
    cloud += vec3(0.62, 0.70, 1.0) * uFlash.w * (0.10 + 1.25 * exp(-5.0 * (1.0 - dot(d, uFlash.xyz)))) * (1.25 - thick);
    c = mix(c, cloud, veil * mix(0.85, 0.97, cover));
  }
  if (skyMix.z > 0.0) {
    float clear = 1.0 - 0.8 * veil;
    c += uHazeSun * (0.55 * exp(-a * 9.0) + 1.6 * exp(-a * 42.0)) * skyMix.z * clear;
    if (disc > 0.5 && a < 0.05) {
      vec3 s = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0))), u = cross(s, uSunDir); vec2 q = vec2(dot(d, s), dot(d, u)) / 0.026;
      float r = length(q), seas = smoothstep(0.42, 0.66, fbm3(q * 1.7 + 4.0));
      c = mix(c, vec3(1.0, 0.97, 0.90) * mix(5.2, 3.0, seas) * (1.0 - 0.25 * r * r), smoothstep(1.0, 0.94, r) * clear);
    }
  }
  return mix(c, hazeColour(d), (1.0 - smoothstep(-0.02, skyHaze.x, el)) * skyHaze.y);
}`;

export const drawnUniforms = (s: DrawnSky): Record<string, { value: Color | Vector4 | readonly number[] }> => ({
  skyLow: { value: new Color().setRGB(...s.low) }, skyHigh: { value: new Color().setRGB(...s.high) }, cloudLit: { value: new Color().setRGB(...s.cloud) }, cloudShade: { value: new Color().setRGB(...s.shade) },
  skyMix: { value: new Vector4(s.cover, s.stars, s.moon, 0) }, skyHaze: { value: [s.rise, s.band] },
});
