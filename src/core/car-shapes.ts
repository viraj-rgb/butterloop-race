/** Sizes of every car, measured from its model by tools/build-cars.mjs. Everything else about a car is in cars.ts. */

/** Metres. The origin is the ground midway between the axles; the car faces -z. */
export interface CarShape {
  readonly halfWidth: number; readonly halfLength: number; readonly height: number;
  readonly frontAxle: number; readonly rearAxle: number;
  /** Lateral distance from the middle of the car to the middle of each tyre. */
  readonly trackFront: number; readonly trackRear: number;
  readonly radiusFront: number; readonly radiusRear: number;
  readonly tyreFront: number; readonly tyreRear: number;
  /** Largest visible wheel movement either way. */
  readonly travel: number;
  /** Exhaust outlets: x, y, z. Flames and heat start here. */
  readonly exhausts: readonly (readonly [number, number, number])[];
  /** Eye point of the bonnet camera: y, z. */
  readonly bonnet: readonly [number, number];
  /** Scales the chase camera's distance and height. */
  readonly cameraScale: number;
}

export const CAR_SHAPES = {
  sports: { halfWidth: 1.1, halfLength: 2.18, height: 1.36, frontAxle: 1.4, rearAxle: 1.4, trackFront: 0.98, trackRear: 0.98, radiusFront: 0.38, radiusRear: 0.38, tyreFront: 0.27, tyreRear: 0.27, travel: 0.09, exhausts: [[-0.13, 0.45, 2.08], [0.13, 0.45, 2.08]], bonnet: [1.16, -1.3], cameraScale: 1 },
  drift: { halfWidth: 0.86, halfLength: 2.12, height: 1.28, frontAxle: 1.25, rearAxle: 1.25, trackFront: 0.7, trackRear: 0.7, radiusFront: 0.295, radiusRear: 0.295, tyreFront: 0.22, tyreRear: 0.22, travel: 0.09, exhausts: [[-0.5, 0.27, 2.1]], bonnet: [1.14, -0.95], cameraScale: 0.92 },
  vintage: { halfWidth: 0.95, halfLength: 2.12, height: 1.62, frontAxle: 1.515, rearAxle: 1.515, trackFront: 0.75, trackRear: 0.825, radiusFront: 0.345, radiusRear: 0.39, tyreFront: 0.18, tyreRear: 0.31, travel: 0.08, exhausts: [[-0.36, 0.3, 2.1], [0.36, 0.3, 2.1]], bonnet: [1.42, -0.5], cameraScale: 1 },
  rally: { halfWidth: 0.96, halfLength: 2.05, height: 1.6, frontAxle: 1.205, rearAxle: 1.205, trackFront: 0.81, trackRear: 0.81, radiusFront: 0.325, radiusRear: 0.325, tyreFront: 0.27, tyreRear: 0.27, travel: 0.13, exhausts: [[-0.12, 0.36, 2.06], [0.02, 0.36, 2.06]], bonnet: [1.3, -0.8], cameraScale: 0.95 },
  monster: { halfWidth: 1.85, halfLength: 2.75, height: 3.3, frontAxle: 1.72, rearAxle: 1.72, trackFront: 1.33, trackRear: 1.33, radiusFront: 0.83, radiusRear: 0.83, tyreFront: 1.15, tyreRear: 1.15, travel: 0.42, exhausts: [[-0.5, 3.17, -1.4], [0.5, 3.17, -1.4]], bonnet: [3.45, -0.5], cameraScale: 1.75 },
  formula: { halfWidth: 1.0, halfLength: 2.62, height: 1.19, frontAxle: 1.72, rearAxle: 1.72, trackFront: 0.71, trackRear: 0.745, radiusFront: 0.36, radiusRear: 0.36, tyreFront: 0.32, tyreRear: 0.4, travel: 0.035, exhausts: [[0, 0.42, 2.35]], bonnet: [0.98, 0.05], cameraScale: 1.02 },
  gt3: { halfWidth: 1.1, halfLength: 2.36, height: 1.36, frontAxle: 1.4, rearAxle: 1.4, trackFront: 0.96, trackRear: 0.96, radiusFront: 0.36, radiusRear: 0.36, tyreFront: 0.3, tyreRear: 0.32, travel: 0.06, exhausts: [[-1.12, 0.19, 0.63], [1.12, 0.19, 0.63]], bonnet: [1.14, -1.3], cameraScale: 1 },
  coupe: { halfWidth: 0.86, halfLength: 2.24, height: 1.27, frontAxle: 1.335, rearAxle: 1.335, trackFront: 0.735, trackRear: 0.735, radiusFront: 0.31, radiusRear: 0.31, tyreFront: 0.19, tyreRear: 0.2, travel: 0.09, exhausts: [[-0.42, 0.24, 2.26], [0.42, 0.24, 2.26]], bonnet: [1.12, -0.9], cameraScale: 0.95 },
  hatch: { halfWidth: 0.88, halfLength: 1.97, height: 1.38, frontAxle: 1.24, rearAxle: 1.24, trackFront: 0.73, trackRear: 0.73, radiusFront: 0.31, radiusRear: 0.31, tyreFront: 0.22, tyreRear: 0.22, travel: 0.12, exhausts: [[-0.42, 0.27, 1.98]], bonnet: [1.2, -0.8], cameraScale: 0.93 },
  buggy: { halfWidth: 1.12, halfLength: 2.05, height: 1.75, frontAxle: 1.32, rearAxle: 1.32, trackFront: 0.94, trackRear: 0.94, radiusFront: 0.37, radiusRear: 0.4, tyreFront: 0.24, tyreRear: 0.3, travel: 0.24, exhausts: [[0.4, 1.52, 2.19]], bonnet: [1.3, -0.45], cameraScale: 0.95 },
  van: { halfWidth: 1.85, halfLength: 2.95, height: 3.75, frontAxle: 1.72, rearAxle: 1.72, trackFront: 1.33, trackRear: 1.33, radiusFront: 0.84, radiusRear: 0.84, tyreFront: 1.12, tyreRear: 1.12, travel: 0.42, exhausts: [[-1.1, 1.75, 0.6], [1.1, 1.75, 0.6]], bonnet: [3.3, -2.1], cameraScale: 1.85 },
  fv10: { halfWidth: 0.95, halfLength: 2.4, height: 1.1, frontAxle: 1.6, rearAxle: 1.6, trackFront: 0.76, trackRear: 0.75, radiusFront: 0.33, radiusRear: 0.335, tyreFront: 0.29, tyreRear: 0.37, travel: 0.04, exhausts: [[-0.17, 0.6, 1.5], [0.17, 0.6, 1.5]], bonnet: [0.96, 0.1], cameraScale: 0.98 },
  fv8: { halfWidth: 0.95, halfLength: 2.36, height: 1.05, frontAxle: 1.56, rearAxle: 1.56, trackFront: 0.77, trackRear: 0.75, radiusFront: 0.335, radiusRear: 0.335, tyreFront: 0.29, tyreRear: 0.37, travel: 0.038, exhausts: [[-0.2, 0.6, 1.45], [0.2, 0.6, 1.45]], bonnet: [0.96, 0.08], cameraScale: 0.98 },
  fground: { halfWidth: 1.0, halfLength: 2.76, height: 1.16, frontAxle: 1.76, rearAxle: 1.76, trackFront: 0.8, trackRear: 0.785, radiusFront: 0.36, radiusRear: 0.36, tyreFront: 0.305, tyreRear: 0.4, travel: 0.03, exhausts: [[0, 0.5, 2.3]], bonnet: [0.98, 0.05], cameraScale: 1.04 },
  f67: { halfWidth: 0.92, halfLength: 2.02, height: 1.02, frontAxle: 1.21, rearAxle: 1.21, trackFront: 0.76, trackRear: 0.75, radiusFront: 0.315, radiusRear: 0.345, tyreFront: 0.23, tyreRear: 0.31, travel: 0.06, exhausts: [[-0.16, 0.47, 2.0], [0.16, 0.47, 2.0]], bonnet: [0.98, 0.1], cameraScale: 0.88 },
  hyper: { halfWidth: 1.02, halfLength: 2.31, height: 1.16, frontAxle: 1.36, rearAxle: 1.36, trackFront: 0.86, trackRear: 0.84, radiusFront: 0.345, radiusRear: 0.36, tyreFront: 0.27, tyreRear: 0.35, travel: 0.07, exhausts: [[-0.12, 0.62, 2.2], [0.12, 0.62, 2.2]], bonnet: [1.02, -1.25], cameraScale: 1 },
  trackcar: { halfWidth: 1.02, halfLength: 2.36, height: 1.15, frontAxle: 1.38, rearAxle: 1.38, trackFront: 0.83, trackRear: 0.82, radiusFront: 0.335, radiusRear: 0.35, tyreFront: 0.29, tyreRear: 0.35, travel: 0.045, exhausts: [[-0.09, 0.84, 1.7], [0.09, 0.84, 1.7]], bonnet: [1.0, -0.95], cameraScale: 1 },
  proto: { halfWidth: 1.01, halfLength: 2.51, height: 1.09, frontAxle: 1.57, rearAxle: 1.57, trackFront: 0.82, trackRear: 0.81, radiusFront: 0.35, radiusRear: 0.355, tyreFront: 0.3, tyreRear: 0.35, travel: 0.04, exhausts: [[0.98, 0.36, 0.93]], bonnet: [1.0, -1.0], cameraScale: 1.04 },
  electric: { halfWidth: 1.04, halfLength: 2.38, height: 1.2, frontAxle: 1.37, rearAxle: 1.37, trackFront: 0.84, trackRear: 0.83, radiusFront: 0.35, radiusRear: 0.355, tyreFront: 0.28, tyreRear: 0.33, travel: 0.07, exhausts: [], bonnet: [1.05, -1.25], cameraScale: 1 },
  wedge: { halfWidth: 1.0, halfLength: 2.17, height: 1.24, frontAxle: 1.225, rearAxle: 1.225, trackFront: 0.8, trackRear: 0.81, radiusFront: 0.315, radiusRear: 0.33, tyreFront: 0.235, tyreRear: 0.335, travel: 0.08, exhausts: [[-0.1, 0.36, 2.18], [0.1, 0.36, 2.18]], bonnet: [1.0, -1.2], cameraScale: 0.98 },
  longtail: { halfWidth: 0.98, halfLength: 2.43, height: 0.96, frontAxle: 1.15, rearAxle: 1.15, trackFront: 0.76, trackRear: 0.77, radiusFront: 0.3, radiusRear: 0.33, tyreFront: 0.24, tyreRear: 0.34, travel: 0.06, exhausts: [[-0.27, 0.485, 2.86], [0.27, 0.485, 2.86]], bonnet: [0.92, -1.05], cameraScale: 1.02 },
  tuner: { halfWidth: 1.01, halfLength: 2.36, height: 1.34, frontAxle: 1.33, rearAxle: 1.33, trackFront: 0.84, trackRear: 0.84, radiusFront: 0.33, radiusRear: 0.335, tyreFront: 0.275, tyreRear: 0.295, travel: 0.08, exhausts: [[0.45, 0.28, 2.3]], bonnet: [1.18, -0.95], cameraScale: 1 },
  muscle: { halfWidth: 1.02, halfLength: 2.36, height: 1.33, frontAxle: 1.4, rearAxle: 1.4, trackFront: 0.8, trackRear: 0.8, radiusFront: 0.34, radiusRear: 0.36, tyreFront: 0.245, tyreRear: 0.36, travel: 0.09, exhausts: [[-1.0, 0.23, 0.92], [1.0, 0.23, 0.92]], bonnet: [1.44, -0.4], cameraScale: 1.02 },
} as const satisfies Readonly<Record<string, CarShape>>;
