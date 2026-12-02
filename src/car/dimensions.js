/**
 * Shared vehicle package dimensions (metres). Every module positions its parts
 * against these numbers so work done in parallel lines up.
 *
 * Coordinate frame (car space):
 *   +X = forward (nose),  +Y = up,  +Z = right side of the car.
 *   Origin = centre of the wheelbase on the ground plane.
 *   The driver sits on the LEFT (-Z), i.e. left-hand drive.
 */
export const DIM = Object.freeze({
  length: 4.5,
  halfLength: 2.25,
  halfWidth: 0.92, // body, excluding mirrors
  height: 1.37,

  wheelbase: 2.7,
  axleFrontX: 1.35,
  axleRearX: -1.35,
  track: 1.6, // wheel centre to wheel centre (z = ±0.8)
  wheelRadius: 0.34, // tyre outer radius, also wheel centre height at rest
  tyreWidth: 0.245,
  archRadius: 0.41,

  rideHeight: 0.2, // sill bottom
  floorY: 0.3, // top of cabin floor pan
  beltlineY: 0.92,
  roofY: 1.37,

  // Body openings (closing panels)
  doorX: [-0.85, 0.9], // coupe: one long door per side, hinge at the front edge
  hoodX: [1.02, 2.06], // hinge at the rear edge
  trunkX: [-2.1, -1.52], // hinge at the front edge
  windshieldBaseX: 0.98,
  rearWindowBaseX: -1.5,

  // Cabin
  driverEye: [-0.32, 1.15, -0.38],
  frontSeatX: -0.2,
  rearSeatX: -0.95,
  seatZ: 0.38,
  dashX: 0.72,

  // Engine bay: longitudinal inline-4, rear-wheel drive
  engineX: 1.25,
  engineBay: { x: [1.0, 2.15], y: [0.25, 0.82], z: [-0.6, 0.6] },
});

/** Wheel corner positions in car space. side = +1 right, -1 left. */
export const CORNERS = [
  { id: 'FR', x: DIM.axleFrontX, side: 1, front: true },
  { id: 'FL', x: DIM.axleFrontX, side: -1, front: true },
  { id: 'RR', x: DIM.axleRearX, side: 1, front: false },
  { id: 'RL', x: DIM.axleRearX, side: -1, front: false },
];
