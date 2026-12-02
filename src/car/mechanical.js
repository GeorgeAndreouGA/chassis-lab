/**
 * MECHANICAL — owner: "mechanical & exploded view" thread.
 *
 * Builds the powertrain, chassis and suspension under `ctx.anchors.mechanical`
 * (car space). Layout: longitudinal inline-4 engine at DIM.engineX inside
 * DIM.engineBay, gearbox under the tunnel, driveshaft to a rear differential at
 * DIM.axleRearX, half shafts, front/rear subframes, frame rails, coilovers at each
 * corner, control arms, steering rack + column (to the steering wheel near
 * DIM.dashX on the driver side, -Z), radiator + fan, intake, exhaust manifold →
 * cat → muffler → twin tips at x ≈ -2.2, z = ±0.42, fuel tank under the rear seat,
 * 12 V battery. Brake discs and calipers go in each corner's `steer` group
 * (discs inside `spin` so they rotate with the wheel).
 *
 * Every part: ctx.parts.register(obj, { id, explode: [x, y, z], delay }) and an
 * entry in src/data/parts.js. Animate pistons/crank/fan/belt when
 * state.get('engineRunning'); return true from update() while animating.
 *
 * Use shared materials: castIron, aluminium, steel, darkMetal, exhaust, spring,
 * hose, brakeDisc, caliper.
 */
export function createMechanical(/* ctx */) {
  return {
    update() {
      return false;
    },
  };
}
