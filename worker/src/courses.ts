import { type CarId, CAR_IDS } from '../../src/core/cars.ts';
import type { SurfaceClass } from '../../src/core/conditions.ts';
import table from '../../src/core/course-table.json';
import type { CourseTable } from '../../src/core/ghost-check.ts';
import { ApiError } from './http.ts';

export const COURSES: CourseTable = table;

const SURFACES: readonly SurfaceClass[] = ['dry', 'wet', 'snow'];
export function oneOf<T extends string>(raw: unknown, allowed: readonly T[], what: string): T {
  const found = allowed.find((v) => v === raw); if (!found) throw new ApiError('bad_request', what);
  return found;
}
export const carOf = (raw: unknown): CarId => oneOf(raw, CAR_IDS, 'car');
export const surfaceOf = (raw: unknown): SurfaceClass => oneOf(raw, SURFACES, 'surface');
