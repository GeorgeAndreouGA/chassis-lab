/**
 * Scene tab: the garage's time of day and the weather in it (core/atmosphere.js does
 * the work; the controls only write state keys, so URL links, the Pi kiosk and the
 * keyboard stay in sync). Remembered per browser by atmosphere.js.
 */
export function createScenePanel(ui, { MOODS, WEATHERS }) {
  ui.section('Scene', 'Time of day')
    .segmented('timeOfDay', Object.entries(MOODS).map(([id, m]) => [id, m.label]))
    .toggle('autoLights', 'Headlights come on at dusk and night')
    .note('Same garage, different light: the walls, floor, LEDs and the reflections in the paint all change. Spotlight turns the room off and leaves one light over the car.');
  ui.section('Scene', 'Weather')
    .segmented('weather', Object.entries(WEATHERS).map(([id, w]) => [id, w.label]))
    .slider('wetPaint', 'Water on the paint', 0, 1, 0.01, (v) => (v < 0.02 ? 'Dry' : `${Math.round(v * 100)}%`))
    .toggle('rainAnimate', 'Animate the rain')
    .toggle('weatherSound', 'Rain and thunder sound')
    .note('Dusk or Night with the headlights on shows the beams, the light on the walls and the glare, and rain glitters in them. Switch the animation off for a crisp still or to save power on a Raspberry Pi.');
}
