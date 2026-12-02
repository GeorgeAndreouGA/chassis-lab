# Architecture and module ownership

Chassis Lab is a static Vite + Three.js app. Everything is procedural (no model
files), so the bundle is small and the scene builds in well under a second.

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

Part descriptions for the info card go in [`src/data/parts.js`](src/data/parts.js).

## Ownership (parallel work)

| area | files | owner |
| --- | --- | --- |
| Car body (loft, panels, glass, details) + integration (main, camera, env, render modes, UI shell) | `car/body.js`, `car/loft.js`, `car/Car.js`, `main.js`, `core/*` except quality | body/integration |
| Interior cabin | `car/interior.js`, `car/interior/*` | interior |
| Mechanical + exploded view | `car/mechanical.js`, `car/exploded.js` | mechanical |
| Configurator: paint, wheels, materials | `config/*`, `car/wheels.js` | configurator |
| Vehicle lights + animations | `car/lights.js`, `car/animations.js` | lights & animations |
| Adaptive quality, post-processing | `core/quality.js`, render hook in `core/renderModes.js` | quality |
| Garage environment, floor reflections | `core/environment.js`, `core/garage.js`, `core/floorReflection.js` | environment |

Shared files (`dimensions.js`, `materials.js`, `state.js`, `data/parts.js`,
`events.js`): add to them, do not rename or remove existing keys. Keep changes
small to avoid merge conflicts.

## Performance budget (Raspberry Pi 5, VideoCore VII, WebGL2)

- Target ≥ 30 fps at 1080p on the `medium` tier while animating, 0 GPU work when idle.
- Draw calls: keep the whole car under ~350. Share geometry and materials.
- No real-time point/spot lights on the car: fake them with emissive materials and
  floor decals. Lighting comes from a pre-filtered environment map (baked once,
  captured inside the garage in `core/garage.js`). The floor's mirror pass hides the
  objects named `lightFloorFx` and `rollingRoad`; keep those names for floor decals.
- Shadows: baked contact shadow by default; shadow maps only on `high`/`ultra`.
- MSAA from the WebGL context (cheap on tile-based GPUs); post-processing only on `ultra`.
- Avoid `transmission`, `backdrop-filter`, and per-frame geometry rebuilds.
