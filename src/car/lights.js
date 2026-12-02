/**
 * LIGHTS — owner: "lights & animations" thread.
 *
 * Vehicle lamps and light effects, attached to ctx.anchors.body (car space):
 * headlamp units + DRL strips at the nose corners, full-width tail light bar,
 * indicators (hazard blink), brake lights, cheap "light pool" decals on the floor
 * in front when headlights are on (no real spotlights: too expensive on the Pi),
 * interior ambient strips. Driven by state keys: headlights, drl, hazards,
 * brakeLights, ambientLight, ambientColor. Use materials.lampWhite / lampRed /
 * lampAmber / ambientStrip and change emissiveIntensity (values > 1 bloom on ultra).
 *
 * Helpers: import { lowerSection, halfWidth, topAt } from './body.js' to place
 * lamps exactly on the body surface (u ≈ 0.05–0.1 is the upper side flank).
 */
export function createLights(/* ctx */) {
  return {
    update() {
      return false;
    },
  };
}
