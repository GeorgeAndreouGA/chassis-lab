# Architecture and module ownership

Chassis Lab is a static Vite + Three.js app. The car itself (body, cabin, lamps,
factory wheels) is a real, licensed 3D model baked offline by `tools/cars/` into
`public/cars/<id>/car.glb` and described by `public/cars/manifest.json`. Everything
else (mechanical layer, procedural wheel styles, animations, exploded view,
configurator, studio) is generated in code.

## Frame of reference

Car space, metres: **+X forward, +Y up, +Z right**. Origin is the centre of the
wheelbase on the ground. Left-hand drive (driver at -Z). All shared numbers live in
[`src/car/dimensions.js`](src/car/dimensions.js). Never hard-code a package
dimension that already exists there.

## Module contract

Each car module is `createX(ctx)` and returns `{ update?(dt, time): boolean }`.
`update` returns `true` when it changed something on screen. The app renders **on
demand**: when nothing moves, the GPU idles. This is the biggest single win on
the Raspberry Pi.

`ctx` contains:

| key | what |
| --- | --- |
| `anchors` | groups to attach to: `root`, `body`, `doorL`, `doorR`, `hood`, `trunk`, `interior`, `mechanical`, `corners.{FR,FL,RR,RL}.{group,steer,spin}` (see `Car.js`) |
| `materials` | shared material library (`car/materials.js`). Reuse and mutate, never duplicate |
| `state` | settings store (`core/state.js`, all keys + defaults in `DEFAULTS`) |
| `parts` | `parts.register(obj, { id, explode, delay })` makes a part clickable and explodable |
| `ui` | `ui.section(tab, title).toggle(...).slider(...)` control builder (`ui/panel.js`) |
| `bus` | event bus (`core/events.js`, events listed there) |
| `quality` | current tier settings (`quality.settings.detail` = geometry detail hint) |
| `invalidate()` | request a re-render |

Part descriptions for the info card go in [`src/data/parts.js`](src/data/parts.js); deeper notes
(how it works, materials, a fact) in [`src/data/partDetails.js`](src/data/partDetails.js). Clicking a
part opens the part inspector (`ui/partInspector.js`): in the exploded view or x-ray / clay /
blueprint it shows the part on its own with a 360° orbit; otherwise a card with a "View on its own" button.

Each car has a description file `src/data/cars/<id>.json` (history, engine, power, 0–100, top
speed, weight...) shown by the About button (`ui/carInfo.js`). **Adding a car = adding its file**;
`npm run check:cars` lists cars without one. Format: [`src/data/cars/README.md`](src/data/cars/README.md).

Cars are picked in the car hub (`ui/carHub.js`), a drawer that slides in from the left
(Cars tab on the left edge, the car name in the top bar, `G`, or an edge swipe). It reads
the manifest plus the description files, and shows `public/cars/<id>/thumb.webp` for each
car: a new car also needs `npm run car:thumbs -- <id>`. Picking reloads with `?car=<id>`.
Without `?car=` the app opens on the hub as a landing page (`app.landing`): no car model loads
and the car rig is hidden until one is picked; the last car is kept in `localStorage` (`chassis.lastCar`).

Photo mode (`ui/photoMode.js` + `photo/pipeline.js`): while it is open, main.js calls
`photo.render()` instead of `renderModes.render()`. The pipeline draws the scene into a
mipmapped HDR target with a depth texture, then depth of field (one gather pass on that
depth, no second scene render), UnrealBloomPass glow and a develop pass (Neutral tone
mapping + sRGB + the look). The shutter runs the same pipeline once off screen at the
photo size, with `camera.setViewOffset` for the crop, and reads it back. Everything is
built on open and disposed on close. The rig gets `setPhoto()` (free limits),
`flyTo()` and `lens` (horizontal FOV override).

3D print export (`ui/printPanel.js` + `src/print/`): `print/collect.js` reads the car's
meshes as they stand (full-detail model, chosen wheel style, open bays, optionally the
whole mechanical layer) into print space (mm, Z up) and groups them into pieces by the
part registry (body split by material into body / windows / lamps / trim, doors and lids,
wheels and tyres per corner, each mechanical part; `print/tyres.js` cuts the tyre off a
wheel where the materials do not tell them apart). `print/worker.js` turns the pieces
into files off the main thread: `print/solid.js` makes a closed solid (distance field on a
voxel grid, outside-air flood fill, marching cubes, Taubin smoothing). Before the surface
is extracted `print/clean.js` struts loose pieces onto the rest and removes specks; after
it, it simplifies with meshoptimizer without pinching thin walls (locking the vertices
around a pinch and trying again), and `formats.js` drops twin faces and splits any pinched
edge left (nudging the copies 4 µm apart so slicers do not weld them back).
`print/formats.js` writes binary STL, 3MF and ZIP. `print/printers.js` holds the printer
build volumes and the lay-flat and bed-fit rules shared by the panel and the worker. `print/stand.js` builds the display stand + nameplate
(font loaded lazily). **New
meshes that are not part of the car** (floor decals, glows) must use an additive or
`visible: false` material, or a name in `SKIP_NAMES`, or they end up in prints.

AR (`ui/arPanel.js` + `src/ar/`, the AR button or `V`): `ar/support.js` decides what the device can do
(WebXR immersive-ar, iOS Quick Look, https missing, none, desktop). **WebXR** (`ar/session.js`): the
session reparents `anchors.root` and the contact shadow under an `arAnchor` group, hides the garage,
sets the clear alpha to 0 and draws the *same scene* with its own `PerspectiveCamera` (so the orbit camera
is untouched) from `renderer.setAnimationLoop`; main.js skips its loop while `ar.session.active`.
A hit test from the viewer finds a floor (normal within ~37° of up), a tap places, gestures come from the
DOM-overlay surface (`ar/overlay.js`, `beforexrselect` cancelled; without DOM overlay a plain XR `select`
places/moves). `car.update` and `audio.update` still run every XR frame, the car is pinned to its light LOD
(`carModel.pinLod`), shadows and the garage key light are off, and `XREstimatedLight` supplies the room's
light where the phone has it. Everything is put back when the session ends (`renderModes.refresh()` restores
the mode's background and overrides). **Quick Look** (`ar/usdz.js`): the visible meshes (light LOD, real
materials, as shown) are merged per material in car space, simplified with meshoptimizer (position-only +
`Permissive`: with normals in the error metric these baked models barely reduce) to ~90k triangles on phones,
and written by three's `USDZExporter` (loaded on demand; glass becomes a thin transparent surface). The card
turns the blob into `<a rel="ar" href="blob:…"><img></a>`. New meshes that must not appear in the AR file
follow the same rules as 3D print (additive or invisible material, `SKIP_NAMES`, floor/decal/shadow/beam names).

## Aero view

The Aero view (`src/aero/`, Aero button or `A`) shows the airflow around the car, the
pressure on its body and its downforce. `state.aero` opens it; `aero/index.js` owns the
card and stages the scene (plain render mode, doors and lids closed, control panel
folded away; all of it put back on close). **Nothing is built until it opens and it is
cached per car.** The steps:

1. `voxel.js` takes the visible car (light copy, wheels, wings, mirrors; not the
   mechanical layer, floor decals or additive glows) and samples its triangles into a
   grid of 5 cm cells in *flow space* (air along +i, only the right half of the car:
   it is symmetric).
2. `flow.js`, run by `worker.js` (`client.js` falls back to the main thread): fills the
   inside of the car (flood from outside; gaps in the shell are closed and, if the car is
   still hollow, its envelope is used), adds a dead-water **wake** teardrop behind it, and
   solves **potential flow** (∇²φ = 0, SOR, coarse grid first) for the speed field. It
   traces streamlines from a seed plane ahead of the nose (`job.js`), and returns a
   pressure-coefficient field and the frontal area. About one second per car on a PC,
   a few on the Pi (`device`/`gpu` pick a coarser, thinner job).
3. `lines.js` draws every streamline as one camera-facing ribbon mesh, one draw call; the
   dashes run along the lines at the air's real local speed. Lines between the camera and
   the car fade, so the car stays visible. `pressure.js` swaps every mesh to one shader
   that reads the Cp 3D texture. `forces.js` hangs the arrows and labels on the car's
   measured height profile.
4. `data/aero.js` holds the per-car Cd, downforce at 200 km/h and aero kit (splitter,
   floor, diffuser, wing, active aero, spoiler). **A new car works without an entry (a
   plain default is used), but add one** (`npm run check:cars` warns). Numbers are
   approximate and say so in the card.

The aero meshes live in the scene (not under the car root) in a group named `aeroFx`; they
raise `raycast` to nothing, so a tap goes through the smoke. While the view is open the
app renders every frame, which switches the car to its light model (see `setMoving`).

## Test lab

The test lab (`src/perf/`, Lab button or `K`) is the dyno, gear charts, test runs and
size tools. `state.lab` opens it; `perf/index.js` owns the card. **A new car needs
nothing:** `physics.js` builds its numbers from the description specs, the engine sound
profile (rpm range, gears, tyre), `powertrains.js`, `aero.js` (Cd, downforce) and the
manifest's baked size. It is pure JS, so `npm run check:perf` runs every car and
compares the result with the published 0–100 and top speed (and fails on nonsense).

- **Torque curve:** drawn through the published peak torque and power (and their rpm,
  estimated when the text has none); power peaks at exactly the published figure.
- **Runs:** point mass, tyre grip with weight transfer and downforce, force through the
  gears, drag, rolling resistance, shift time. Launch grip is fitted (±18%) to the
  official 0–100; braking uses the unfitted tyre estimate. Gear ratios are the sound
  profile's, stretched (or for race and rally cars shortened) to the published top speed.
- **Playing a run or pull** uses two hooks, both cleared when it ends:
  `car.driveOverride = { speed }` (wheels, rolling road, squat and dive) and
  `audio.model.override = { rpm, gear, speed, throttle, cut }` (sound, rev counter,
  animated powertrain).
- **Size** (`measure.js`) reads the visible car's triangles (`aero/voxel.js`) and the
  wheel anchors. Its lines live in the scene, not under the car, so they are never
  printed or exported; the numbers are DOM labels.

## Compare mode and spec charts

Two extra pages, each its own page load like a car in the garage: `compare.html`
(`src/compare/`) and `charts.html` (`src/charts/`, no WebGL). Both read the lineup
from `data/lineup.js`: the manifest joined with numbers that `data/specs.js` parses
from the `specs` text of each description file (PS, Nm, kg, s, km/h, first year;
kW and hp are converted). A new car shows up on both pages with no extra work; if
one of its texts cannot be read as a number, add the number to `OVERRIDES` in
`data/specs.js` rather than rewording the text. Compare loads only the light model
copy of each car (`compare/loadCar.js`), so two cars there use less memory than one
full-detail car in the garage.
Time of day and weather (`core/atmosphere.js`, Scene tab from `ui/scenePanel.js`; state keys `timeOfDay`,
`weather`, `wetPaint`, `rainAnimate`, `autoLights`, `weatherSound`). The garage is baked, so a mood is a colour
multiplier on its materials (`core/garage.js` returns them: walls, floor, sign and one LED mesh per fixture kind)
plus the key / hemisphere light, exposure and an exponential fog that exists at density 0 from start-up (turning
`scene.fog` on later would recompile every shader). Because the paint reflects the room, `environment.js rebake()`
captures it again once per change, hidden behind a short dip of `scene.environmentIntensity`. All values ease
towards their target in one parameter vector. `update(dt)` returns true while anything moves on its own (a
transition, rain, lightning, a lamp fading) and main.js keeps drawing then, at 30 fps on a Pi or phone.
`core/lampFx.js` + `core/spill.js` make the lamps read in the dark without a real light: four analytic head/tail
lamp spots (uniforms) that the garage materials pick up through `onBeforeCompile` (the room lights up where the
beam falls, no shadows), a glare sprite per lamp and a ray-marched beam volume per head lamp. Lamp positions come
from the model's own lamp materials (`car.model.lampPoints`, set in `car/model.js`), so a new car needs nothing.
`core/rain.js` draws the rain as one instanced quad draw animated in the vertex shader (lit by the same spots), the
floor rings, and patches the shared paint and glass materials with water beads and rivulets the first time the car
gets wet. Everything these add lives outside the car's root and is hidden in the clay and blueprint views. Never
add a reflective floor for the wet look: the floor stays matte.

Learn mode (`src/learn/`, Learn button in the top bar or `Q`): a guided tour and a 10-question
quiz for every car. `learn/content.js` writes both from data each car already has (its
`powertrains.js` entry, its `cars/<id>.json` description, the part ids it registered and the
car-specific part text from `mech/describe.js`), so **a new car gets a tour and a quiz with no extra
work**. `learn/index.js` stages each stop (camera fly-to via `rig.focus(..., { dir })`, x-ray or
exploded view, engine running) and puts the user's settings back on exit; `learn/highlight.js`
makes parts glow with additive copies that share the parts' geometry. Progress (tours finished,
best quiz score per car) is kept in `localStorage` (`chassis.learn`).

## Ownership (parallel work)

| area | files | owner |
| --- | --- | --- |
| Real car models (loader, lamps, rigging), model pipeline, credits + integration (main, camera, env, render modes, UI shell) | `car/model.js`, `tools/cars/*`, `public/cars/*`, `ui/credits.js`, `car/Car.js`, `main.js`, `core/*` except quality | body/integration |
| Mechanical + exploded view | `car/mechanical.js`, `car/exploded.js`, `car/mech/gears.js`, `car/mech/combustion.js` | mechanical |
| Ghost cutaway (the X / "Ghost" render mode) | `car/ghost.js` | mechanical |
| Configurator: paint, wheels, materials | `config/*`, `car/wheels.js` | configurator |
| Animations | `car/animations.js` | lights & animations |
| Engine sound, horn, rev counter, background music | `audio/*`, `tools/music/*`, `data/engineProfiles.js` | sound |
| Adaptive quality, post-processing | `core/quality.js`, render hook in `core/renderModes.js` | quality |
| 3D print export | `ui/printPanel.*`, `print/*` | 3D print |
| Compare mode, spec charts, numeric specs | `compare.html`, `charts.html`, `compare/*`, `charts/*`, `data/specs.js`, `data/lineup.js`, `ui/labLinks.*` | compare & charts |
| Learn mode (guided tour + quiz) | `learn/*` | learn |
| Photo mode | `ui/photoMode.*`, `photo/*` (+ free-camera / lens hooks in `core/cameraRig.js`) | photo |
| AR (WebXR on Android, Quick Look on iPhone) | `ui/arPanel.*`, `ar/*` (+ `pinLod` in `car/model.js`, `refresh` in `core/renderModes.js`) | AR |
| Aero view (airflow, pressure, downforce) | `aero/*`, `data/aero.js` | aero |
| Test lab (dyno, gears, test runs, size) | `perf/*`, `tools/check-perf.mjs` (+ `override` in `audio/engineModel.js`, `driveOverride` in `car/Car.js`) | test lab |
| Garage environment (matte floor, no reflections) | `core/environment.js`, `core/garage.js` | environment |
| Time of day, weather, lamp light and rain | `core/atmosphere.js`, `core/lampFx.js`, `core/spill.js`, `core/rain.js`, `ui/scenePanel.js`, `audio/weather.js` | atmosphere |

Shared files (`dimensions.js`, `materials.js`, `state.js`, `data/parts.js`,
`events.js`): add to them, do not rename or remove existing keys. Keep changes
small to avoid merge conflicts.

## Real car models

`car/model.js` loads the manifest's default car (or state key `car`) asynchronously
and emits `car:loaded` (the manifest entry) on `ctx.bus`. On load it:

- swaps the model's paint, glass, rim, caliper, tyre and leather materials for the
  shared library entries, so the configurator and render modes work on them;
- moves the corner anchors to the model's real wheel centres and puts its wheels in
  the `spin` groups (calipers in `steer`), so steering and driving animate them;
- re-parents doors and lids into the `doorL` / `doorR` / `hood` / `trunk` pivots
  (hinge found from the part's bounds), and the steering wheel into a
  `steeringWheel` pivot under `interior`;
- drives its lamp materials from the lights state (emissive only).

`ctx.carModel` = `{ ready, info, factoryWheels, openable, wheelRadius }`. The
procedural mechanical layer is hidden in the plain realistic view and shows in
x-ray, clay, blueprint and the exploded view. It is built per car after the model
loads (`car/mechanical.js` listens for `car:loaded`, measures the real wheel centres
and body, then builds from `src/data/powertrains.js`; it emits `mechanical:built`).
**Adding a car = adding its powertrain entry** too (engine type, bore/stroke, layout,
gearbox position, drive, suspension, brakes); without one it gets a generic
front-engine inline-4. `DIM` in `dimensions.js` is only the fallback package.

Licences: only CC0, CC-BY and CC-BY-SA models (the fetch script enforces it).
Logos and badges are dropped at bake time. Every model is credited in the app
(`ui/credits.js`, from the manifest) and in `CREDITS.md`.

## Phones and tablets

`core/device.js` classifies the device once at start-up (touch, phone, tablet,
memory) and picks the car file: phones load only `car-mobile.glb` (made by
`tools/cars/mobile.mjs` from the baked `car.glb`, so node and material names are
identical and `model.js` installs it the same way), everything else loads
`car-mobile.glb` then `car.glb` for heavy cars (`fileLite` in the manifest) and
just `car.glb` for the rest. `core/quality.js` caps the pixel ratio per tier on
touch screens (`MOBILE`) and never auto-raises a phone past `high`. `ui/mobile.js`
adds the touch layout (drive dock, settings sheet, view strip, loading progress,
WebGL context-loss recovery); it drives the audio through `audio.controls`
(throttle, brake, horn). `CameraRig.setAspect` widens the FOV and pulls orbit views
back on portrait screens.

## Performance budget (Raspberry Pi 5, VideoCore VII, WebGL2)

- Target ≥ 30 fps at 1080p on the `medium` tier while animating, 0 GPU work when idle.
- Draw calls: keep the whole car under ~350. Share geometry and materials.
- No real-time point/spot lights on the car: fake them with emissive materials and
  floor decals. Lighting comes from a pre-filtered environment map (baked once,
  captured inside the garage in `core/garage.js`). The garage floor is matte and
  reflects nothing (no mirror pass, no box-projected reflections).
- Shadows: baked contact shadow by default; shadow maps only on `high`/`ultra`.
- MSAA from the WebGL context (cheap on tile-based GPUs); post-processing only on `ultra`.
- Avoid `transmission`, `backdrop-filter`, and per-frame geometry rebuilds.
