import type { QualityTier } from '../core/types.ts';

export interface QualityProfile {
  /** Upper bound on device pixel ratio. */
  pixelRatio: number;
  msaa: number;
  shadowSizes: readonly number[]; shadowHalves: readonly number[]; /** Shadow edges near the car widen with the height of what casts them. */ softShadows: boolean;
  ao: boolean; motionBlur: boolean; bloom: boolean; godRays: boolean;
  /** Multiplies vegetation density and detail distance. */
  foliage: number; grass: number;
  reflections: boolean;
  particles: number;
  /** Distance scale for switching to simpler models. */
  lod: number;
  /** Texture filtering at grazing angles. */
  anisotropy: number;
}

export const QUALITY: Record<QualityTier, QualityProfile> = {
  low: { pixelRatio: 1, msaa: 0, shadowSizes: [1024, 1024], shadowHalves: [34, 190], softShadows: false, ao: false, motionBlur: false, bloom: true, godRays: false, foliage: 0.4, grass: 0.18, reflections: false, particles: 0.35, lod: 0.5, anisotropy: 2 },
  medium: { pixelRatio: 1.25, msaa: 2, shadowSizes: [1536, 1536, 1024], shadowHalves: [30, 120, 420], softShadows: false, ao: false, motionBlur: true, bloom: true, godRays: true, foliage: 0.7, grass: 0.5, reflections: false, particles: 0.6, lod: 0.75, anisotropy: 4 },
  high: { pixelRatio: 1.5, msaa: 4, shadowSizes: [2048, 2048, 2048], shadowHalves: [26, 110, 460], softShadows: true, ao: true, motionBlur: true, bloom: true, godRays: true, foliage: 1, grass: 1, reflections: true, particles: 1, lod: 1, anisotropy: 8 },
  ultra: { pixelRatio: 2, msaa: 4, shadowSizes: [4096, 3072, 2048], shadowHalves: [30, 130, 520], softShadows: true, ao: true, motionBlur: true, bloom: true, godRays: true, foliage: 1.25, grass: 1.5, reflections: true, particles: 1.25, lod: 1.4, anisotropy: 8 },
};
export const TIERS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];
