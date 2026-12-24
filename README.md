# Chassis Lab

A real-time 3D sports-car explorer for **engineering and education**. It runs in
the browser and is tuned to look as good as the **Raspberry Pi 5 (8 GB)** GPU
allows, on phones and tablets as well as on the Pi and desktops.

Pick one of **108 sports, rally and race cars**, from a 1954 300 SL Gullwing to the Valkyrie AMR
Pro, the Group B rally legends, Le Mans winners and Formula 1 cars, walk around it in a luxury garage, sit in the driver's seat, open the doors
and lids, start the engine and hear it rev, sound the horn, then pull the car apart in an exploded view and tap any part to study it on
its own in a 360° view. You can change the paint, wheels and interior, and switch
every light on.

> **Private, personal project.** This repository is private and for its owner only.
> Several car models are third-party uploads or game rips whose licence cannot be
> verified (see [Licences](#licences)). Do not publish the site, the repository or
> the model files.

![Ferrari SF90 Stradale in the garage, configurator open](docs/img/exterior.jpg)

| Exploded view with labels | Part inspector (solo 360° view) |
| --- | --- |
| ![Exploded view](docs/img/exploded.jpg) | ![Part inspector](docs/img/part-inspector.jpg) |
| **Doors and lids open** | **Cabin (driver's seat)** |
| ![Doors and lids open](docs/img/doors.jpg) | ![Cabin](docs/img/cabin.jpg) |
| **About this car** | **X-ray** |
| ![About card](docs/img/about-card.jpg) | ![X-ray](docs/img/xray.jpg) |

**Car hub**, here filtered to the cars from before 1990:

![Car hub](docs/img/hub.jpg)

*Screenshots taken from the current build in headless Chromium (software
rendering), so a real GPU looks a little sharper.*

## The cars

Choose a car in the **car hub** (or open `/?car=<id>`). Each one has its own
engine sound, horn, description and opening doors and lids.

![Part of the lineup](docs/img/lineup.jpg)

| Make | Cars |
| --- | --- |
| Alfa Romeo | 8C Competizione |
| Alpine | A110 |
| Aston Martin | DB5 Vantage, V8 Vantage S, V12 Vantage, Valkyrie AMR Pro, Valhalla |
| Audi | R8, Sport Quattro S1 (Group B rally) |
| BMW | M1, M3 CSL (E46), M4 CSL, i8 |
| Bugatti | Veyron 16.4, Chiron Sport, Divo |
| Chevrolet | Camaro ZL1 1LE, Corvette C8 Stingray, Corvette Z06 (C7) |
| Dodge | Challenger SRT Hellcat Widebody, Viper SRT |
| Ferrari | 250 GTO, Testarossa, F40, Enzo, 488 Pista, LaFerrari, SF90 Stradale, SF90 XX Stradale, 296 GTB, F8 Tributo, 458 Italia, 499P (Le Mans), F2004 (Formula 1), SF-23 (Formula 1), F50 |
| Ford | GT, Mustang Shelby GT500, GT40 Mk II (Le Mans), RS200 (Group B rally) |
| Honda | NSX (NC1), S2000 |
| Jaguar | XJR-9 (Group C, Le Mans), XJ220, E-Type Series 1 4.2 |
| Koenigsegg | Agera R, One:1, Jesko, Regera |
| Lamborghini | Miura P400 SV, Countach LP5000 QV, Murciélago LP 640, Aventador SVJ Roadster, Huracán STO, Centenario, Revuelto, Diablo VT |
| Lancia | Delta HF Integrale, Stratos, 037 Rally (Group B rally) |
| Lexus | LFA |
| Lotus | Emira, Evija (electric) |
| Maserati | MC20 |
| Mazda | RX-7, 787B (Le Mans) |
| McLaren | 720S Spider, 765LT, P1, Senna, Artura, F1 GT, MP4/4 (Formula 1), MCL60 (Formula 1) |
| Mercedes-AMG | GT Black Series, One, W14 (Formula 1) |
| Mercedes-Benz | 300 SL Gullwing, SLS AMG, CLK GTR |
| Mitsubishi | Lancer Evolution IX |
| Nissan | 350Z, GT-R Nismo (R35), Silvia S15, Skyline GT-R R34 |
| Pagani | Zonda C12, Huayra Roadster, Utopia |
| Peugeot | 205 Turbo 16 (Group B rally) |
| Porsche | 911 GT3 (992), 911 Turbo (930), Carrera GT, 918 Spyder, 718 Cayman GT4, 917K, 962 C, 963 (Le Mans), 959 |
| Red Bull | RB19 (Formula 1) |
| Rimac | Nevera (electric) |
| Shelby | Cobra 427 S/C |
| Subaru | Impreza WRX STI, Impreza WRC |
| Tesla | Roadster (electric) |
| Toyota | AE86 Sprinter Trueno, Supra Mk4, GR Supra, GR Yaris Rally1 |

The list is generated from [`public/cars/manifest.json`](public/cars/manifest.json).
There is one model per car, at the highest detail the source offers; the colour is
changed live in the app.

## Features

- **Real cars:** detailed 3D models, scaled to real size. On every car the doors,
  the hood or frunk and the trunk or engine cover open on hinges (where the model
  has them), each the way the real car's do: ordinary doors, Lamborghini scissor
  doors, McLaren / LaFerrari / Nevera butterfly doors, Koenigsegg dihedral doors
  Huayra, 300 SL and Valkyrie gullwings. The wheels spin and steer, the steering wheel
  turns, and the lamps light up. Logos and badges are removed.
- **Luxury garage:** the car sits on a turntable in a showroom garage with a
  matte honed-porcelain floor (no floor reflections), a hexagonal LED ceiling light, walnut slat and
  charcoal panel walls, LED strips and coves, a workbench and a tyre wall. The
  car's reflections are captured from that room, so the hex light and strips show
  up in the paint and glass.
- **Engine sound and horn for every car:** each car has its own live-synthesized
  engine (flat-six, V8, V10, V12, W16, rotary, hybrid V8/V12 and so on, and an
  electric drive for the Nevera, Evija and Tesla Roadster), picked automatically when the car loads. Pitch
  and timbre follow rpm, throttle and gear: starter motor, free revs against the
  limiter, automatic upshifts with an ignition cut, turbo whine and blow-off, and
  overrun crackle. The horn is a synthesized dual-tone horn. Everything is built
  from Web Audio oscillators and filters, with no recordings, and costs almost no
  CPU on the Pi. The **Sound** tab has volume, a rev counter, and lets you try
  another car's engine.
- **Background music:** "Night Garage", a slow deep-house / lounge loop composed
  in code for this app (`tools/music/`, `npm run music:render`), 80 s, ~800 KB,
  fetched only when music starts. It always sits well under the car: about 8 dB
  below an idling engine at default volumes, it dips another 6 dB while the engine
  runs and 10 dB under the horn, and the engine volume caps it. The note button in
  the top bar (key `M`) switches it; the **Sound** tab has its volume. Both are
  remembered per browser.
- **About this car:** the **About** button (key `C`) opens a card with the car's
  maker, years, class, key specs (power, torque, 0-100 km/h, top speed, weight,
  layout, gearbox, chassis), history and engineering highlights.
- **Interior:** the model's own cabin, seen from the driver's seat.
- **Mechanicals (engineering layer):** shown in x-ray, clay, blueprint and the
  exploded view, and built for each car from its real layout
  (`src/data/powertrains.js`): the right engine (flat-6, inline-6, V6, cross- or
  flat-plane V8, V10, V12, W16, twin-rotor Wankel, or the Nevera's four electric
  motors) with its real bore, stroke and bank angle, pushrod or overhead cams, its
  turbos, supercharger or individual throttle bodies, wet or dry sump, water or air
  cooling; placed front, front-mid, mid or rear on the car's real wheelbase. The
  gearbox sits where the car has it (behind the engine, rear transaxle, ahead of the
  engine, or across the car) with a clutch, dual clutch or torque converter; AWD cars
  get a front propshaft and differential or electric front motors; hybrids get their
  motors and battery. Suspension follows the car (double wishbone, MacPherson,
  multi-link, pushrod with inboard dampers, semi-trailing arm) and the brakes have the
  real disc sizes, piston counts and carbon-ceramic or iron discs. With the engine
  running, pistons, crank, cams, rotors, turbos and shafts move with correct
  geometry, in slow motion so you can follow them.
- **Exploded view:** a slider separates the body, cabin and running gear. Each
  part gets a label with a leader line. You can also show one system at a time,
  for example only the brakes.
- **Tap to open:** in the plain view, click or tap a door, hood, trunk or engine
  cover to open it, and again to close it. Press and hold it for its card instead.
  Every car opens both doors, the front lid and the rear lid. Under a lid the model
  left empty you see the car's own engine (from its powertrain in the mechanical
  layer) or a carpeted frunk or boot tub.
- **Tap-to-inspect parts:** click or tap a part to open its card: what it does, how
  it works, its materials, typical specs and a "did you know" fact. **View on its
  own** shows the part alone on a dark backdrop, slowly spinning, with full 360°
  orbit and zoom; the arrows step through every part. In the exploded view and in
  x-ray, clay or blueprint mode a tap goes straight to this solo view.
- **Configurator:** six preset looks (Factory, Grand Tourer, Track, Stealth,
  Efficiency, Heritage), paint colours with gloss, metallic, pearl and matte
  finishes, the car's factory wheels or 4 more designs in 18, 19 and 20 inch
  sizes, rim colour and finish, caliper colour, leather colour and trim (carbon,
  aluminium or wood).
- **Lights:** headlights with high beam, DRLs, indicators, tail and brake lights
  (automatic under hard braking) and hazards, on the model's own lamps.
- **Motion:** Ackermann steering, driving on a rolling road with body pitch and
  roll, a turntable, and a hoist for the underbody view.
- **Render modes:** realistic, ghost cutaway, clay and blueprint.
- **Ghost cutaway (X):** the body turns into a see-through outline so the engine,
  gearbox, motors and suspension show where they really sit. A slider cuts away the
  side facing you; engine, gearbox and motor cases turn to amber glass; parts can be
  coloured by system.
- **Animated powertrain:** with the engine on, pistons, conrods, crank, cams, turbos,
  the gearbox (constant-mesh gear pairs with the engaged gear lit, or planetary sets
  in automatics) and electric motor rotors move in step with the engine sound and
  the rev counter, with a combustion glow in each cylinder in firing order. Real
  time or slow motion (Motion › Engine).
- **Adaptive quality:** low, medium, high and ultra tiers, picked automatically
  from the GPU and frame rate, with dynamic resolution while moving and a sharp
  frame once you stop.
- **Car hub:** every car in one drawer that slides in from the left side: a
  picture of each car, grouped by maker, with power, 0–100 km/h and years, a
  search box, class filters (hypercars, supercars, sports cars, GT and muscle),
  **brand** and **era** pickers (before 1990, 1990s, 2000s, 2010s, 2020s, each
  with its car count) and sorting by brand, power or name. It is the first screen: opening the site
  without `?car=` shows the hub over the empty garage (with "Continue with" the
  last car you looked at) and loads nothing until a car is picked; a link with
  `?car=<id>` opens that car directly. Later, open it with the **Cars** tab on the left
  edge, the car name in the top bar, `G`, or a swipe in from the left edge on a
  phone.
- **3D print:** the **3D print** button in the top bar (key `P`) turns the car on
  screen into files for a 3D printer. Print the **whole car** as one piece or
  **every part** on its own (body shell, windows, lamps, interior, each door and
  lid, each wheel and tyre, steering wheel, and with the engineering layer every
  engine, gearbox, suspension and brake part), as a zip with one file per part and
  a list to pick single parts. Pose: **all closed**, **all open** (doors, hood and
  trunk) or **as shown**. Scale 1:8 to 1:64, STL or 3MF (3MF keeps a colour per part
  for multi-colour printers). **Printable solid** (default) rebuilds the model as a
  closed, watertight solid that slicers accept as is: thin panels are thickened, the
  cabin is filled behind the glass (or left open without the windows), axles
  hold the wheels on, and anything still loose gets a short strut so the car
  prints in one piece. **Original surfaces** exports the model's own triangles. Options:
  a **display stand** with the car's name and scale raised on the front (its own part,
  and its own colour in 3MF), and **Your printer**: pick one of 37 current FDM and
  resin printers (Bambu Lab, Prusa, Creality, Elegoo, Anycubic, Qidi, Snapmaker,
  Sovol, Flashforge; `src/print/printers.js`) or type your own build size. The card
  says whether the car (or every picked part, as it will lie) fits, with a one-tap
  scale that does; a print that only fits turned is turned for you, and 3MF files
  open in the middle of that bed. In every-part mode flat parts (doors, lids,
  wheels) are laid flat. The work runs in a background worker (`src/print/`), about
  10-45 s for a whole car on a desktop.
- **Compare mode:** `compare.html?a=<id>&b=<id>`, or **Compare two cars** in the
  car hub. Two cars stand side by side in the garage at true scale with their specs
  overlaid: power, torque, power to weight, 0–100, top speed and weight as paired
  bars with the winner and the gap, plus length, width, height and wheelbase measured
  from the 3D models. Views 3/4, front, side and top (the cars rearrange so both stay
  in sight), and **Overlay**, which puts car B on the same spot as an orange ghost to
  show which is longer, lower or wider. Pick either car from the top pickers or swap
  them. To stay inside the Pi's memory it loads only the light copies of both cars
  (`car-mobile.glb`), one after the other, never the full-detail models.
- **Spec charts:** `charts.html`, or **Spec charts** in the car hub. The whole
  lineup ranked by power, torque, power to weight, 0–100, top speed or weight; a
  scatter plot of any two specs (colour and shape show petrol, hybrid or electric);
  a sortable table; and the leaders. Filter by class, power source, drive and era.
  Tap a car for its numbers and its rank, then open it in the garage or compare
  it. No 3D on this page, so it is light everywhere. Numbers are read from the car
  description files (`src/data/specs.js`); approximate figures are marked ≈ and
  announced-only ones *.
- **Learn mode:** the **Learn** button in the top bar (key `Q`) has a **guided tour**
  and a **quiz** for every car. The tour walks through about a dozen stops (layout,
  engine, inside the running engine, turbo or supercharger, hybrid hardware, gearbox,
  driveline, cooling, suspension, brakes, cabin, exploded view): the camera flies to
  each part, the car switches to x-ray or the exploded view, the parts glow and a card
  explains them with the car's own numbers. Auto-play steps through on its own. The
  quiz asks ten questions: name the glowing part on the car, then its engine layout,
  induction, gearbox, brakes, suspension and numbers (0–100, top speed, power,
  decade), with the answer explained. Finished tours and the best score per car are
  remembered in the browser. Both are written from each car's data (`src/learn/`), so
  every car has them.
- **Photo mode:** the **Photo** button in the top bar (key `O`) clears the screen and
  turns the view into a camera. Framed **angles** per car (hero, low, front, rear ¾,
  profile, high, top, wheel, tail, cabin), then a **free camera** that orbits, pans
  and zooms past the normal limits (`WASD` + `Q`/`E` fly on a keyboard). **Lens**:
  focal length 16-200 mm (dolly zoom, so the car keeps its size), tilt, **depth of
  field** with aperture f/1.4-16 and tap-to-focus. **Light**: exposure, headlights,
  light glow. **Look**: Natural, Vivid, Cinematic, Noir, Film, Arctic, Golden and
  Vintage, plus contrast, saturation, warmth, vignette and grain. **Frame**: crop
  (16:9, 3:2, 4:3, 1:1, 4:5, 9:16) with a guide and thirds grid, size Screen / HD / 4K
  (8K on desktop GPUs), JPEG or PNG, an optional name badge. The shutter (`Space`)
  renders the shot again off screen at that size; **Save** downloads it and **Share**
  opens the phone's share sheet (where the browser can share files: phones and
  tablets over HTTPS). Nothing is allocated until photo mode opens, and depth of
  field is skipped while the camera moves on the Pi and phones.
- **Aero view:** the **Aero** button in the top bar (key `A`) shows how the air flows
  around the car. Animated **airflow lines** follow the car's own shape: they pile up
  on the nose, race over the roof and under the floor, bend around wings and mirrors
  and swirl in a slow wake behind, coloured by air speed. **Body pressure** paints the
  same solution on the car like a CFD plot (red where air piles up, blue where it is
  fast and the pressure drops). **Force arrows** show the downforce on the nose, the
  floor and diffuser, and the wing or spoiler, plus drag, in kilograms and newtons.
  A speed slider (50-350 km/h) scales the arrows and the numbers (they grow with
  speed squared): drag, the engine power it eats, downforce as a share of the car's
  weight, and the front/rear balance, plus what aero parts the car has. The airflow is
  computed once per car in a worker (about a second; ideal flow plus a modelled wake,
  `src/aero/`), the drag coefficient and downforce are approximate per-car figures in
  `src/data/aero.js`. Nothing is allocated until the view opens.
- **Test lab:** the **Lab** button in the top bar (key `K`), four tabs built from
  each car's own data (`src/perf/`), so every car has them. **Dyno:** power and
  torque curves with a live dot that follows the engine as you rev, a **dyno pull**
  that sweeps the revs with sound, drag along the chart to read `P = T × ω` at any
  rpm, and peak power, torque, power to weight and PS per litre. **Gears:** revs in
  each gear against road speed, and the push at the tyres against air drag (where
  they meet is top speed). **Runs:** 0–100, 0–200, quarter mile, top speed and
  braking from 100 or 200 km/h, played on the car (wheels spin, the body squats and
  dives, the engine sound follows the gears) with live speed, time, distance, g and
  what is holding it back. **Size:** dimension lines for length, width, height,
  wheelbase, tracks and overhangs, a 1.78 m person for scale and a tap-two-points
  tape measure. The figures are a model, not measurements: the curves are drawn
  through the published peaks, and the runs are a physics simulation whose launch
  grip is set to meet the official 0–100 (`npm run check:perf` compares every car).
- **Time of day and weather:** the **Scene** tab changes the light in the same
  garage. **Showroom** is the default, **Golden**, **Dusk**, **Night** and **Spot**
  (one light over the car) re-tint the walls, floor and LEDs, and the reflections in
  the paint change with them. Dusk and Night switch the headlights on by themselves
  (a switch turns that off). In the dark the lamps light the room: pools on the
  floor, light on the walls, a red wash behind the car when you brake, glare on the
  lamps and soft beams in the haze (high beam too). **Weather** adds **Mist**,
  **Rain** and a **Storm** with lightning: rain falls through the beams, water beads
  and runs down the paint and glass (the **Water on the paint** slider works on its
  own, too), the floor goes darker with rings where drops land (still matte, never
  a mirror), with rain and thunder sound. The choice is remembered in the browser
  (`?time=night&weather=rain` in the URL sets it for a link). Rain is the only thing
  that redraws by itself: switch **Animate the rain** off for a crisp still or to
  rest a Pi; on weak hardware it is drawn at 30 fps.
- **AR on phones:** the **AR** button in the top bar (key `V`) puts the car in your
  room at real size. On **Android** (Chrome with Google Play Services for AR) it opens
  the camera: aim at the floor and the car follows a ring that shows the room it needs,
  tap to put it down, drag to turn it, pinch to resize it (1:1 down to a model on a
  desk, or the **1:1** button cycles real size, 1:4, 1:10, 1:24), tap a door or lid to
  open it. Buttons switch doors, lights, engine, horn, ghost view, exploded view and
  paint colour, and your paint, wheels and open doors come along; the engine sound and
  horn play (the Scene tab's light and wet paint come along; rain, glare and beams stay in the garage). On **iPhone and iPad** (no WebXR in Safari) the car as it looks right now is
  built into a USDZ file in the browser (about 90k triangles, 8-10 MB, a second or two)
  and opens in **AR Quick Look**. On a computer the card shows a QR code that opens the
  same car on the phone. Android needs https (see *AR on phones* below); iPhone does not.
- **Phones and tablets:** a touch layout with a drive dock and a lighter phone
  model of each car (see below).

## Controls

| Input | Action |
| --- | --- |
| Drag / scroll / right-drag | Orbit / zoom / pan |
| Click a part or label | Open its part card |
| `G` | Car hub (pick another car) |
| `1` `2` `3` `4` `5` | Exterior, cabin, engine, underbody, top view (the top bar also has Front and Side) |
| `R` | Start/stop the engine |
| `W` / `↑` (hold) | Throttle: free-rev in neutral, accelerate in Drive |
| `S` / `↓` (hold) | Brake (slows down, lights the brake lamps) |
| `H` (hold) | Horn |
| `M` | Music on/off |
| `F` | Headlights |
| `,` / `.` | Left / right indicator |
| `B` (hold) | Brake lights |
| `D` | Open/close both doors |
| `T` | Turntable |
| `E` | Exploded view on/off |
| `L` | Exploded-view labels on/off |
| `X` | X-ray on/off |
| `C` | About this car |
| `P` | 3D print (export the car as STL / 3MF) |
| `Q` | Learn: guided tour and quiz (`←` `→` move through the tour, `Enter` next question) |
| `O` | Photo mode (`Space` shutter, `U` hide controls, `WASD` `Q` `E` fly, `Esc` leave) |
| `V` | AR: the car in your room at real size (phones; a QR code on a computer) |
| `A` | Aero view: airflow, body pressure and downforce (`Esc` leaves) |
| `K` | Test lab: dyno, gears, test runs and size (`Esc` leaves) |
| `I` | Show the selected part on its own (360° view) |
| `←` `→` or `[` `]` | Previous / next part in the part card |
| `Esc` | Close the card |

Drive mode (the gearbox) is in the **Motion** tab. The browser only plays sound
after the first click, tap or key press.

### Phones and tablets

The app detects touch screens and switches to a touch layout:

- a **drive dock** at the bottom: Engine, Lights, Doors, Horn (hold), Brake (hold)
  and Gas (hold; also starts the engine);
- the control panel becomes a **settings sheet** behind the sliders button in the
  top bar, and the camera views become a swipeable strip;
- one finger orbits, pinch zooms, two fingers pan, tap a door or lid to open it,
  press and hold a part for its card,
  double-tap to re-frame the view;
- portrait screens get a wider field of view so the whole car fits.

Phones load a **phone model** of each car (`car-mobile.glb`: about 95k-540k
triangles, 1024 px textures, 1.4-7.4 MB instead of up to 39 MB for the full
model). Tablets and computers load the full-detail model. *Quality → Car detail*
switches between them (remembered per browser); `?detail=mobile|full` does the same
from the URL, and `?device=phone|tablet|desktop` fakes the device for testing. If a
phone browser runs out of graphics memory anyway, the app offers to reload with the
phone model.

Tip: *Add to Home Screen* (iOS Share menu, Android browser menu) opens it full
screen, with no address bar. Android Chrome also gets a fullscreen button.

![Phone: garage, car hub, doors open, exploded view, cabin](docs/img/phone.jpg)

## AR on phones

The **AR** button (top bar, key `V`) opens a card that checks what the device can do:

| Device | What happens |
| --- | --- |
| Android, Chrome, ARCore phone, page on **https** | **Start AR**: the live scene over the camera (WebXR `immersive-ar`, `src/ar/session.js`) |
| iPhone / iPad, Safari | **Prepare AR model** builds a USDZ from the car on screen, then **Open in AR** (AR Quick Look, `src/ar/usdz.js`) |
| Android over plain **http** | The card explains that WebXR needs https and how to get it |
| A computer | A QR code that opens the same car on the phone |

In AR (Android): move the phone slowly over the floor; the car follows the aim point
(a ring shows the room it needs, and the top line says how many metres). **Tap** to
put it down. One finger **turns** it, two fingers turn and **resize** it, a tap on a
door, hood or trunk opens it. **Move** picks it up again, the size button cycles real
size / 1:4 / 1:10 / 1:24 (a model on your desk), the eye button hides the controls for
a screenshot. Doors, lights, engine, horn (hold), ghost, explode and paint are buttons
too. The car uses the light copy of the model so a phone keeps up, and the real room's
light and reflections are used where the phone provides them.

Quick Look cannot recolour or animate: the file is a snapshot of the car **as it is
when you press Prepare** (paint, wheels, open doors, exploded view). Change something
and the card says the file is older; press Prepare again.

### Why Android needs https, and how to get it on the Pi

Browsers only offer WebXR on `https://` pages (and `localhost`). The Pi is normally
opened over plain `http://<pi-address>:8080`, so Android Chrome has no AR there (the
card says so). iPhone and iPad are not affected. Ways to get https, easiest first:

1. **Tailscale** (private, nothing public): install Tailscale on the Pi and on the
   phone, turn on HTTPS certificates for the tailnet once in the Tailscale admin
   console, then on the Pi run

   ```sh
   tailscale serve --bg 8080       # prints https://<pi-name>.<tailnet>.ts.net
   tailscale serve status          # shows it again; `tailscale serve off` stops it
   ```

   Open that address on the phone. Only devices in your tailnet can reach it.
   (Do not use `tailscale funnel`: that is public.)
2. **A host with a certificate**: [`host_nginx.conf`](host_nginx.conf) is an nginx
   reverse proxy that serves the app at `https://<your-host>/chassis-lab/`.
3. **Just to try it** on one Android phone: in Chrome open
   `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add the Pi's address
   (for example `http://192.168.1.20:8080`), enable the flag and relaunch.

The container's headers allow it (`Permissions-Policy: xr-spatial-tracking=(self)`);
no other server setting is needed. `?ar=webxr|quicklook|insecure|none|desktop`
forces a card for testing.

## Run it on a Raspberry Pi 5

### 1. Prepare the Pi

Use Raspberry Pi OS (64-bit, Bookworm or newer) with the desktop, then install
Docker and the GitHub CLI:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in afterwards
sudo apt install -y gh
```

### 2. Get the code

The repository is private, so sign in to GitHub first:

```bash
gh auth login                    # GitHub.com, HTTPS, log in with a browser or token
gh repo clone GeorgeAndreouGA/chassis-lab
cd chassis-lab
```

The car models are in the repository, so the clone is several hundred MB.

### 3. Start the server

```bash
docker compose up -d --build
```

The first build takes a few minutes on the Pi. After that it starts in seconds,
and with `restart: unless-stopped` it comes back after a reboot.

Check it:

```bash
docker compose ps                  # STATUS should say "healthy"
curl http://localhost:8080/healthz # -> ok
```

### 4. Open it

On the Pi itself, launch Chromium full-screen with GPU acceleration:

```bash
./scripts/pi-kiosk.sh
```

From a computer, phone or tablet on the same network, open
`http://<pi-address>:8080`.

### Update

```bash
cd chassis-lab
git pull
docker compose up -d --build
```

### Resource limits

The container is a static nginx server only. All rendering happens in the browser
on the GPU, so the server needs very little. The values are fixed in
`docker-compose.yml` (there is no `.env`); edit that file to change them:

| Setting | Value | Where |
| --- | --- | --- |
| Host port | `8080` | `ports: - "8080:8080"` (change the left number) |
| CPU limit | `0.50` cores | `deploy.resources.limits.cpus` |
| Memory limit | `128M` | `deploy.resources.limits.memory` |

### Serving it under a subpath

The app only uses relative URLs, so it works at any path, such as
`https://example.com/garage/`, with nothing to configure in the app or the
container. Point your reverse proxy at the Pi; it can either strip the prefix or
pass it through unchanged.

**Ready-made nginx config:** [`host_nginx.conf`](host_nginx.conf) serves the app
over HTTPS at `https://example.com/chassis-lab/`, redirects HTTP to HTTPS, adds
HSTS, allows only `GET`/`HEAD` and streams the large car models. On the host
that runs nginx:

```bash
sudo cp host_nginx.conf /etc/nginx/conf.d/chassis-lab.conf
sudo nano /etc/nginx/conf.d/chassis-lab.conf   # the 3 "CHANGE ME" lines: Pi address, domain
sudo nginx -t && sudo systemctl reload nginx
```

It expects a Let's Encrypt certificate at `/etc/letsencrypt/live/<domain>/`
(`sudo certbot certonly --webroot -w /var/www/html -d <domain>`). Rename
`/chassis-lab/` in its two `location` lines to use another subpath.

Minimal equivalents for other setups:

```nginx
# nginx on the proxy host, prefix stripped (trailing slash on proxy_pass)
location /garage/ { proxy_pass http://<pi-address>:8080/; }
```

```caddyfile
# Caddy, prefix stripped
handle_path /garage/* { reverse_proxy <pi-address>:8080 }
```

A visit to `/garage` without the trailing slash is redirected to `/garage/`.

### Security

There is no admin page, API, login or upload: the server only answers `GET`/`HEAD`
for the files built into the image, plus `/healthz` for the health check.

- **Container:** runs as the unprivileged `nginx` user, read-only filesystem
  (only a 16 MB `/tmp`), all Linux capabilities dropped, `no-new-privileges`,
  64-process and memory/CPU limits, log rotation.
- **Web server:** no version in headers, no directory listings, hidden files
  (`.git`, `.env`, ...) never served, every other method answered with 405,
  1 KB request body limit.
- **Headers:** a strict Content-Security-Policy (only this site's own scripts,
  no inline scripts, no third-party requests, cannot be framed),
  `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy` (camera, microphone, location off; WebXR allowed for AR), and
  same-origin COOP/CORP.

HTTPS is the reverse proxy's job; HSTS belongs there too.

## Quality and performance

The app is built around the Pi 5's VideoCore VII (WebGL2):

- **It only renders when something changes.** When the car and camera are still,
  the GPU does nothing.
- **Lighting is baked.** The garage's lighting is painted into its textures and
  its LED fixtures are emissive geometry, so the room costs about 12 draw calls
  and no real-time lights. Reflections and ambient light on the car come from an
  environment map captured from inside the garage once at start-up. The floor
  and turntable are matte (no reflections, no mirror pass), lit by a baked light
  map. The contact shadow is painted, not ray-traced or shadow-mapped.
- **No real-time lamps.** Headlights and tail lights are emissive materials. In the
  dark their light on the room is analytic (a few cheap evaluations in the garage's
  own materials, only while a lamp is on), the glare is a sprite per lamp and the
  beams are one soft ray-marched volume each. The time of day is a re-tint of the
  baked room plus one new reflection capture per change; rain is one instanced draw
  that falls entirely on the GPU, and the wet paint shader is only compiled in the
  first time the car gets wet.
- **Models are baked offline.** Logos stripped, meshes merged per material,
  meshopt-compressed. Full models are up to 39 MB (the 911 GT3 keeps all of its
  2.5M triangles).
- **Two levels of detail.** For heavy cars, a light copy (the phone model) loads
  first and is drawn while the camera or car moves on the medium and low tiers. The
  full-detail model takes over as soon as everything is still, so every still frame
  is full detail.
- **One car in memory.** Each car is its own page load: picking another car in
  the hub reloads the page, and on leaving, the old car's meshes, textures, audio
  and the WebGL context are freed (`src/core/unload.js`), so the back/forward
  cache can't keep it alive. Other cars are never preloaded, so memory stays at
  one car's worth on the Pi however many cars you look at.
- **The part inspector is cheap.** In the solo view only one part is drawn.
- **Antialiasing is built in.** MSAA from the WebGL context is cheap on the Pi's
  tile-based GPU. Post-processing (bloom) only runs on the ultra tier.

| Tier | Used for | Resolution | Extras |
| --- | --- | --- | --- |
| `low` | software GL, very weak GPUs | ≤ 0.75× | no clearcoat, lighter geometry, half-size garage textures |
| `medium` | **Raspberry Pi 5**, phones | ≤ 1× | clearcoat paint |
| `high` | laptops and desktops | ≤ 1.5×, supersampled stills | real-time shadows, sharper reflections in the paint |
| `ultra` | strong desktop GPUs | ≤ 2× | shadows, bloom on the LEDs |

`Auto` (the default) starts from the detected GPU. While you move it scales the
resolution to stay above 30 fps, and it changes tier if needed. To force a tier,
add `?quality=low|medium|high|ultra` to the URL. `?autoquality=0` freezes
automatic switching.

## Develop

```bash
npm install
npm run dev         # http://localhost:5173 with hot reload
npm run build       # static bundle in dist/
npm run preview     # serve dist/ on http://localhost:8080
npm run check:cars  # list cars that are missing a description file
```

CI builds the app and the `linux/arm64` Docker image on every push and pull request.

### Adding a car

1. Find a **downloadable** model on Sketchfab and add an entry to
   [`public/cars/manifest.json`](public/cars/manifest.json) with its `sketchfabUid`.
2. `npm run car:fetch -- <id>` downloads it into `.cars-cache/` (never committed)
   and writes the author and the uploader's licence label into the manifest. It
   only accepts uploads labelled CC0, CC-BY or CC-BY-SA. It needs a Sketchfab API
   token in `SKETCHFAB_API_TOKEN`, or a proxy that injects it.
3. `npm run car:bake -- <id> --inspect` lists the model's nodes and materials. Fill
   in the car's `bake` block (axes, real length, logos to drop, lamp materials to
   split, groups for doors, wheels and steering wheel, by node name or by a box in
   the model's own coordinates; `tri: true` on a box cuts single triangles out of
   merged meshes, e.g. one mesh holding all four rims; `liteTriangles` marks cars
   heavy enough to draw the phone copy while moving) and its `runtime` block (which materials are paint, glass,
   lamps, `driverEye` when the model has no separate steering wheel...). The
   Porsche entry is a full example; the F40 shows the per-triangle wheel boxes.
   Open `/?car=<id>` to check it.
   Doors and lids the bake leaves welded into the body are cut out when the car
   loads: give the `runtime.pivots` entry a `cut` (outlines in car space, see
   `src/car/panels.js`) and a door `style`. Draw the outlines with the authoring
   view at `/tools/cars/panels.html?car=<id>` on the dev server (`color=pieces`
   shows which parts of the model are already separate). A lid outline can use
   `y: 'auto'` there (its floor drops to just under the skin); bake the number it
   reports into the manifest. Run `window.bays()` after cutting: a lid whose
   `solid` share is under 0.5 looks into a void, so give its pivot `bay: true`
   (`src/car/bays.js` then fills it with the engine or a luggage tub).
4. `npm run car:bake -- <id>` writes `public/cars/<id>/car.glb`, copies the
   archive's licence text next to it, and writes the phone copy `car-mobile.glb`
   (`npm run car:mobile -- <id>` rebuilds just that; a `bake.mobile` block with
   `triangles` / `textureSize` overrides the defaults).
5. Give the car its own engine sound: add a profile to
   [`src/data/engineProfiles.js`](src/data/engineProfiles.js) and set
   `runtime.engineProfile` to its id. Keep one profile per car.
6. Add its description, `src/data/cars/<id>.json` (format in
   [`src/data/cars/README.md`](src/data/cars/README.md)), and add the car to
   [CREDITS.md](CREDITS.md).
7. `npm run car:thumbs -- <id>` renders its car hub picture,
   `public/cars/<id>/thumb.webp` (480 × 270, about 10 KB), in the real app with
   headless Chromium. `npm run car:thumbs` alone does every car that has none;
   `--all` redoes them all. `npm run check:cars` lists cars still missing a
   description or a picture.

Bake one car at a time: parallel bakes overwrite each other's manifest changes.

### Code layout

The code is split into independent modules. Each one is a `createX(ctx)` function
that attaches to shared anchors and only reports when it needs a new frame. See
[ARCHITECTURE.md](ARCHITECTURE.md) for the coordinate frame, the module contract,
the shared state keys and the performance budget.

```
public/cars/         manifest.json + baked car models (car.glb, car-mobile.glb, LICENSE.txt)
tools/cars/          fetch + bake + phone-copy pipeline (Node, glTF-Transform, meshoptimizer)
tools/check-cars.mjs lists cars without a description file
tools/music/         background music: composed in code, rendered in Chromium, encoded to public/audio/music.mp3
src/
  main.js            app shell: renderer, loop, picking, keyboard, UI wiring
  core/              renderer, garage, atmosphere (time of day, weather), lamp light + beams, rain, camera rig, quality, render modes, device detection, state, unload
  car/               model.js (loads a real car), mech/, wheels, animations, exploded view
  audio/             engine synth, engine model, horn, background music, rain and thunder
  config/            configurator: paint, textures, presets
  data/              part texts, part details, engine profiles, cars/<id>.json descriptions
  learn/             learn mode: guided tour + quiz written from each car's data, part glow
  print/             3D print export: collect the car's parts, watertight remesh, STL / 3MF / zip writers (worker)
  photo/             photo mode render pipeline: depth of field, glow, develop (looks), high-res capture
  ar/                AR: WebXR session (Android), USDZ export for Quick Look (iPhone), on-screen controls
  aero/              Aero view: voxelise the car, solve the airflow (worker), streamline ribbons, force arrows, pressure paint
  ui/                control panel, Scene tab, car hub, part inspector, About card, 3D print card, photo mode, credits, touch layout
  compare/           compare.html: two light car models side by side + spec overlay
  charts/            charts.html: spec ranking, scatter, table (no WebGL)
```

## Licences

- **Code:** [MIT](LICENSE).
- **Car models:** downloaded from Sketchfab. [CREDITS.md](CREDITS.md) and the
  in-app **Credits** button list each model's uploader and the licence label the
  uploader chose. Several of these uploads are re-uploads of other people's work
  or rips from racing games, so the uploader may not have had the right to grant
  that licence and the label cannot be relied on. The models are kept here for
  private, personal use only and must not be redistributed.
- **Names:** car names and model designations are trademarks of their owners and
  are used only to identify the vehicles. This project is not affiliated with or
  endorsed by any manufacturer.

The engine, gearbox, driveline, suspension and brake specs on the mechanical part
cards are the real car's (public spec-sheet values); smaller items (bushes, spring
rates, pads) keep representative teaching values. The geometry is built in code from
those numbers, so it is a faithful layout, not a scan of the real parts.
