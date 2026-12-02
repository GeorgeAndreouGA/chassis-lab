/**
 * CONFIGURATOR — owner: "configurator" thread.
 *
 * Paint (colour presets + finishes: gloss | metallic | matte | pearl), wheels
 * (see src/car/wheels.js), interior materials (leather colour, trim: carbon |
 * aluminium | wood with procedural canvas textures), caliper colour.
 * Mutate the SHARED materials from ctx.materials, never replace them.
 * Add its UI with ctx.ui (see src/ui/panel.js) under the 'Configure' tab.
 *
 * Basic wiring below so the scaffold reacts to the paint colour.
 */
export function createConfigurator(ctx) {
  const { state, materials: M, invalidate } = ctx;
  state.on('paintColor', (v) => { M.paint.color.set(v); invalidate(); }, true);
  state.on('rimColor', (v) => { M.rim.color.set(v); invalidate(); }, true);
  state.on('leatherColor', (v) => { M.leather.color.set(v); invalidate(); }, true);
  return {};
}
