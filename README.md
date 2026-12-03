# Chassis Lab

A real-time 3D car anatomy explorer for **engineering and education**. It runs in
the browser and is tuned to look as good as the **Raspberry Pi 5 (8 GB)** GPU allows.

You can walk around real sports cars (Porsche 911 GT3, 911 Turbo (930) and Carrera GT,
Ferrari SF90 Stradale, SF90 XX Stradale, F40, LaFerrari, Lamborghini Revuelto and Centenario, McLaren
720S Spider, P1 and Senna, Ford Mustang Shelby GT500, Dodge Viper SRT, Aston Martin
<<<<<<< HEAD
V8 Vantage S, V12 Vantage, Audi R8, BMW M4 CSL, the electric Rimac Nevera, Bugatti Chiron Sport,
Koenigsegg One:1 and Jesko, Pagani Zonda C12 and Huayra Roadster, and Nissan GT-R Nismo so far; pick one from the
=======
V8 Vantage S, Audi R8, BMW M4 CSL, the electric Rimac Nevera, Bugatti Chiron Sport,
Koenigsegg One:1, Pagani Zonda C12, Nissan GT-R Nismo, Toyota Supra Mk4 and GR Supra,
Mazda RX-7 and Chevrolet Corvette C8 Stingray so far; pick one from the
>>>>>>> origin/main
**Car** menu), sit in the
driver's seat, open the doors and front lid, start the engine and watch the pistons
move, then pull the whole car apart in an exploded view. Click any part to see what
it does. You can change the paint, wheels and interior, and switch every light on.

The cars are free, openly licensed 3D models from Sketchfab (CC0, CC-BY or
CC-BY-SA), baked into small Pi-friendly files by an offline pipeline. Their
authors are credited in the app (**Credits** button) and in [CREDITS.md](CREDITS.md).
The engineering layer (mechanicals, exploded view) is generated in code.

![Exterior](docs/img/exterior.png)

| Exploded view with labels | Doors and front lid open |
| --- | --- |
| ![Exploded view](docs/img/exploded.png) | ![Doors open](docs/img/doors.png) |
| **Cabin (driver's seat)** | **X-ray** |
| ![Cabin](docs/img/cabin.png) | ![X-ray](docs/img/xray.png) |

## Features

- **Real cars:** licensed 3D models, scaled to real size. Their doors and lids open
  on hinges, the wheels spin and steer, the steering wheel turns, and the lamps
  light up. Logos and badges are removed; real names are for identification only.
- **Interior:** the model's own cabin, seen from the driver's seat.
- **Mechanicals (engineering layer):** shown in x-ray, clay, blueprint and the
  exploded view. For now it is one generic package for every car: a turbocharged inline-4 (block, head, camshafts, pistons and
  rods, crank, timing and accessory drive, turbo, cooling). It also has the clutch,
  gearbox, propshaft, differential, half shafts, exhaust, fuel tank, battery,
  subframes, double wishbones, coilovers, anti-roll bars, steering rack, brake
  discs and calipers. With the engine running, the parts move with correct
  slider-crank and gear ratios, shown in slow motion so you can follow them.
- **Exploded view:** a slider separates the body, cabin and running gear. Each
  part gets a label with a leader line. You can also show one system at a time,
  for example only the brakes.
- **Part info cards:** clicking a part shows what it does, which system it belongs
  to, and typical specs.
- **Configurator:** six preset looks, paint colours with gloss, metallic, pearl
  and matte finishes, the car's factory wheels or 4 more designs in 18, 19 and
  20 inch sizes. You can
  also change the rim finish, caliper colour, leather colour and trim (carbon,
  aluminium or wood).
- **Lights:** headlights with high beam, DRLs, indicators, tail and brake lights
  (automatic under hard braking) and hazards, on the model's own lamps.
- **Motion:** Ackermann steering, driving on a rolling road with body pitch and
  roll, a turntable, and a hoist for the underbody view.
- **Luxury garage:** the car sits on a turntable in a showroom garage with a
  polished porcelain floor, a hexagonal LED ceiling light, walnut slat and
  charcoal panel walls, LED strips and coves, a workbench and a tyre wall. The car's
  reflections are captured from that room, so the hex light and strips show up in
  the paint and glass.
- **Engine sound and horn:** a live-synthesized engine for each car in the lineup
  (911 GT3 flat-6, GT-R twin-turbo V6, Huracán V10, Corvette C8 V8, Supra 2JZ,
  RX-7 rotary). Pitch and timbre follow rpm, throttle and gear: starter motor,
  free revs against the limiter, automatic upshifts with an ignition cut, turbo
  whine and blow-off, and overrun crackle. A dual-tone horn sounds on `H`. It is
  built from Web Audio oscillators and filters, so there are no recordings or
  licences, and it costs almost no CPU on the Pi. Pick the car in the Sound tab.
- **Render modes:** realistic, x-ray, clay and blueprint.
- **Adaptive quality:** low, medium, high and ultra tiers, picked automatically
  from the GPU and frame rate, with dynamic resolution while moving and a sharp
  frame once you stop.

## Run it on a Raspberry Pi 5

### 1. Prepare the Pi

Use Raspberry Pi OS (64-bit, Bookworm or newer) with the desktop, then install
Docker:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in afterwards
```

### 2. Start the server

```bash
git clone https://github.com/GeorgeAndreouGA/chassis-lab.git
cd chassis-lab
docker compose up -d --build
```

The first build takes a few minutes on the Pi. After that it starts in seconds,
and with `restart: unless-stopped` it comes back after a reboot.

Check it:

```bash
docker compose ps                  # STATUS should say "healthy"
curl http://localhost:8080/healthz # -> ok
```

### 3. Open it

On the Pi itself, launch Chromium full-screen with GPU acceleration:

```bash
./scripts/pi-kiosk.sh
```

From another computer on the same network, open `http://<pi-address>:8080`.

### Phones and tablets

Open the same address on a phone or tablet on the network. The app detects touch
screens and switches to a touch layout:

- a **drive dock** at the bottom: Engine, Lights, Doors, Horn (hold), Brake (hold)
  and Gas (hold; also starts the engine);
- the control panel becomes a **settings sheet** behind the sliders button in the
  top bar, and the camera views become a swipeable strip;
- one finger orbits, pinch zooms, two fingers pan, tap a part for its info card,
  double-tap to re-frame the view;
- portrait screens get a wider field of view so the whole car fits.

Phones load a **phone model** of each car (`car-mobile.glb`: ~400k triangles,
1024 px textures, 2-6 MB instead of up to 39 MB, about a quarter of the graphics
memory). Tablets and computers load the full-detail model. *Quality → Car detail*
switches between them (remembered per browser); `?detail=mobile|full` does the same
from the URL, and `?device=phone|tablet|desktop` fakes the device for testing.
If a phone browser runs out of graphics memory anyway, the app offers to reload
with the phone model.

Tip: *Add to Home Screen* (iOS Share menu, Android browser menu) opens it full
screen, with no address bar. Android Chrome also gets a fullscreen button.

### Resource limits

The container is a static nginx server only. All rendering happens in the browser
on the GPU, so the server needs very little. It runs unprivileged, with a read-only
filesystem, all capabilities dropped and log rotation. It uses about 5 MB of RAM.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CHASSIS_PORT` | `8080` | Host port |
| `CHASSIS_CPUS` | `0.50` | CPU limit (cores) |
| `CHASSIS_MEMORY` | `128M` | Memory limit |

Override them inline or in a `.env` file next to `docker-compose.yml`:

```bash
CHASSIS_PORT=80 CHASSIS_CPUS=0.25 docker compose up -d
```

### Update

```bash
git pull && docker compose up -d --build
```

## Quality and performance

The app is built around the Pi 5's VideoCore VII (WebGL2):

- **It only renders when something changes.** When the car and camera are still,
  the GPU does nothing.
- **Lighting is baked.** The garage's lighting is painted into its textures and
  its LED fixtures are emissive geometry, so the room costs about 12 draw calls
  and no real-time lights. Reflections and ambient light on the car come from an
  environment map captured from inside the garage once at start-up. The floor
  reuses it with box projection, so the strips reflect in the right place for
  one extra ray test per pixel. A mirror image of the car in the floor is a
  second render pass, so it is on for `high` and `ultra` only (Quality ›
  Floor reflection forces it on or off). The contact shadow is painted, not
  ray-traced or shadow-mapped.
- **No real-time lamps.** Headlights and tail lights are emissive materials.
- **Models are baked offline.** Logos stripped, meshes merged per material,
  meshopt-compressed. The 911 GT3 keeps its full 2.5M-triangle detail (39 MB,
  about 120 draw calls).
- **Two levels of detail.** A light copy (about 480k triangles, 4 MB) loads first
  and is drawn while the camera or car moves on the medium and low tiers. The
  full-detail model takes over as soon as everything is still, so every still
  frame is full detail.
- **Antialiasing is built in.** MSAA from the WebGL context is cheap on the Pi's
  tile-based GPU. Post-processing (bloom) only runs on the ultra tier.

| Tier | Used for | Resolution | Extras |
| --- | --- | --- | --- |
| `low` | software GL, very weak GPUs | ≤ 0.75× | no clearcoat, lighter geometry, half-size garage textures |
| `medium` | **Raspberry Pi 5**, phones | ≤ 1× | clearcoat paint, box-projected floor reflections |
| `high` | laptops and desktops | ≤ 1.5×, supersampled stills | real-time shadows, car mirrored in the floor, sharper reflections |
| `ultra` | strong desktop GPUs | ≤ 2× | shadows, floor mirror at 0.75×, bloom on the LEDs |

`Auto` (the default) starts from the detected GPU. While you move it scales the
resolution to stay above 30 fps, and it changes tier if needed. To force a tier,
add `?quality=low|medium|high|ultra` to the URL. `?autoquality=0` freezes
automatic switching.

## Controls

| Input | Action |
| --- | --- |
| Drag / scroll / right-drag | Orbit / zoom / pan |
| Click a part or label | Show its info card |
| Click the open panel tab | Hide or show the control panel |
| `1` `2` `3` `4` `5` | Exterior, cabin, engine, underbody, top |
| `E` | Exploded view on/off |
| `L` | Exploded-view labels on/off |
| `X` | X-ray on/off |
| `D` | Open/close both doors |
| `F` | Headlights |
| `H` (hold) | Horn |
| `,` / `.` | Left / right indicator |
| `B` (hold) | Brake lights |
| `R` | Start/stop the engine |
| `W` / `↑` (hold) | Throttle: free-rev in neutral, accelerate in Drive |
| `S` / `↓` (hold) | Brake (slows down, lights the brake lamps) |
| `T` | Turntable |
| `Esc` | Close the info card |

On touch screens, the drive dock buttons replace the keys (see *Phones and tablets*).

## Develop

```bash
npm install
npm run dev       # http://localhost:5173 with hot reload
npm run build     # static bundle in dist/
npm run preview   # serve dist/ on http://localhost:8080
```

CI builds the app and the `linux/arm64` Docker image on every push and pull request.

### Adding a car

1. Find a **downloadable** model on Sketchfab with a CC0, CC-BY or CC-BY-SA licence
   (the fetch script refuses anything else). Add an entry to
   [`public/cars/manifest.json`](public/cars/manifest.json) with its `sketchfabUid`.
2. `npm run car:fetch -- <id>` downloads it into `.cars-cache/` (never committed)
   and writes the author and licence into the manifest. It needs a Sketchfab API
   token in `SKETCHFAB_API_TOKEN`, or a proxy that injects it.
3. `npm run car:bake -- <id> --inspect` lists the model's nodes and materials. Fill
   in the car's `bake` block (axes, real length, logos to drop, lamp materials to
   split, groups for doors, wheels and steering wheel, by node name or by a box in
   the model's own coordinates; `tri: true` on a box cuts single triangles out of
   merged meshes, e.g. one mesh holding all four rims), and `liteTriangles` for the moving-camera copy) and
   its `runtime` block (which materials are paint, glass, lamps, `driverEye` when
   the model has no separate steering wheel, `engineProfile` = the car's sound from
   [`src/data/engineProfiles.js`](src/data/engineProfiles.js)...). The Porsche entry is a full
   example; the F40 shows the per-triangle wheel boxes. Open `/?car=<id>` to check it.
4. `npm run car:bake -- <id>` writes `public/cars/<id>/car.glb` and copies the
   archive's licence text next to it, plus the phone copy `car-mobile.glb`
   (`npm run car:mobile -- <id>` rebuilds just that; a `bake.mobile` block with
   `triangles` / `textureSize` overrides the defaults). Add the car to [CREDITS.md](CREDITS.md).
   Skip models that look ripped from a racing game (part names like `_lodA`,
   `ManufacturerPlate`): their CC licence label is not one the uploader could give.

The code is split into independent modules. Each one is a `createX(ctx)` function
that attaches to shared anchors and only reports when it needs a new frame. See
[ARCHITECTURE.md](ARCHITECTURE.md) for the coordinate frame, the module contract,
the shared state keys and the performance budget.

```
public/cars/         manifest.json + baked car models (car.glb, LICENSE.txt)
tools/cars/          fetch + bake pipeline (Node, glTF-Transform, meshoptimizer)
src/
  main.js            app shell: renderer, loop, picking, keyboard, UI wiring
  core/              renderer, garage environment + floor reflections, camera rig, quality, render modes, state
  car/               model.js (loads a real car), mech/, wheels, animations, exploded view
  config/            configurator: paint, textures, presets
  data/              educational text for every part
  ui/                control panel and info card
```

## License

Code: [MIT](LICENSE). Car models: each under its own licence, see
[CREDITS.md](CREDITS.md). Car names are trademarks of their owners and are used only
to identify the vehicles; this project is not affiliated with or endorsed by them.
The specs on the mechanical info cards are representative values for a ~300 hp
front-engine, rear-wheel-drive coupe, meant for teaching.
