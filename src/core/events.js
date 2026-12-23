/** Minimal event bus used for cross-module communication. */
export class EventBus {
  #map = new Map();
  on(type, fn) {
    if (!this.#map.has(type)) this.#map.set(type, new Set());
    this.#map.get(type).add(fn);
    return () => this.#map.get(type)?.delete(fn);
  }
  emit(type, payload) {
    for (const fn of this.#map.get(type) ?? []) fn(payload);
  }
}

/**
 * Event names in use. Add new ones here so every module can see them.
 *  - 'part:select'   { id, object }     a pickable part was clicked (null = cleared)
 *  - 'view:change'   { name }           camera preset changed
 *  - 'quality:change'{ tier, settings } quality tier changed
 *  - 'state:change'  { key, value }     a car state value changed (doors, lights, ...)
 *  - 'render:mode'   { mode }           realistic | xray | clay | blueprint
 *  - 'learn:change'  { active, mode }   learn mode (tour / quiz) started or ended
 *  - 'aero:change'   { active }         the Aero view (src/aero/) opened or closed
 *  - 'lab:change'    { active, tab }    the test lab (src/perf/) opened, closed or changed tab
 */
