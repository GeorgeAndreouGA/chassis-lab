# Chassis Lab

A real-time 3D car anatomy explorer for **engineering and education**. It runs in
the browser and is tuned to look as good as the **Raspberry Pi 5 (8 GB)** GPU allows.

You can walk around a 2+2 GT coupe, sit in the driver's seat, open the doors, hood
and trunk, start the engine and watch the pistons move, then pull the whole car apart
in an exploded view. Click any part to see what it does. You can change the paint,
wheels and interior, and switch every light on.

All geometry is generated in code, with no model files and no third-party asset
licences. The whole app is about 255 kB gzipped.

![Exterior](docs/img/exterior.png)

| Exploded view with labels | Engine bay |
| --- | --- |
| ![Exploded view](docs/img/exploded.png) | ![Engine bay](docs/img/engine-bay.png) |
| **Cabin (driver's seat)** | **X-ray** |
| ![Cabin](docs/img/cabin.png) | ![X-ray](docs/img/xray.png) |

## Features

- **Body:** a lofted coupe shell with real panel gaps. The doors, hood and trunk are
  cut from the same surface, so they line up exactly when closed. The doors swing on
  inclined hinges, and gas struts lift the hood and trunk.
- **Interior:** a 2+2 cabin with sport seats, a swept dashboard, a flat-bottom
  steering wheel that turns with the front wheels, pedals, a centre console, door
  cards, and a live instrument cluster and centre display (RPM, speed, gear,
  steering angle).
- **Mechanicals:** a turbocharged inline-4 (block, head, camshafts, pistons and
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
  and matte finishes, and 4 wheel designs in 18, 19 and 20 inch sizes. You can
  also change the rim finish, caliper colour, leather colour and trim (carbon,
  aluminium or wood).
- **Lights:** LED headlamps with low and high beam, DRLs and sequential
  indicators. There is a full-width tail light bar, brake lights (automatic under
  hard braking), hazards, puddle lights, cabin ambient light in any colour, and
  light pools on the floor.
- **Motion:** Ackermann steering, driving on a rolling road with body pitch and
  roll, a turntable, and a hoist for the underbody view.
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
- **Lighting is baked.** Studio reflections and ambient light come from an
  environment map built once at start-up. The contact shadow is painted, not
  ray-traced or shadow-mapped.
- **No real-time lamps.** Headlights and tail lights are emissive materials, and
  the light they cast on the floor is a decal.
- **Antialiasing is built in.** MSAA from the WebGL context is cheap on the Pi's
  tile-based GPU. Post-processing (bloom) only runs on the ultra tier.
- **Geometry is merged per material.** The whole car is about 280 draw calls
  and 18 shader programs.

| Tier | Used for | Resolution | Extras |
| --- | --- | --- | --- |
| `low` | software GL, very weak GPUs | ≤ 0.75× | no clearcoat, lighter geometry |
| `medium` | **Raspberry Pi 5**, phones | ≤ 1× | clearcoat paint |
| `high` | laptops and desktops | ≤ 1.5×, supersampled stills | real-time shadows |
| `ultra` | strong desktop GPUs | ≤ 2× | shadows + bloom |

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

## Develop

```bash
npm install
npm run dev       # http://localhost:5173 with hot reload
npm run build     # static bundle in dist/
npm run preview   # serve dist/ on http://localhost:8080
```

CI builds the app and the `linux/arm64` Docker image on every push and pull request.

The code is split into independent modules. Each one is a `createX(ctx)` function
that attaches to shared anchors and only reports when it needs a new frame. See
[ARCHITECTURE.md](ARCHITECTURE.md) for the coordinate frame, the module contract,
the shared state keys and the performance budget.

```
src/
  main.js            app shell: renderer, loop, picking, keyboard, UI wiring
  core/              renderer, studio environment, camera rig, quality, render modes, state
  car/               body (loft), interior/, mech/, wheels, lights, animations, exploded view
  config/            configurator: paint, textures, presets
  data/              educational text for every part
  ui/                control panel and info card
```

## License

[MIT](LICENSE). The specs on the info cards are representative values for a
~300 hp front-engine, rear-wheel-drive coupe, meant for teaching, not any real car.
