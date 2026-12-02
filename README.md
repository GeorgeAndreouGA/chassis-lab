# Chassis Lab

Real-time 3D car visualizer for **engineering and education**, running in the
browser and tuned to look as good as possible on a **Raspberry Pi 5 (8 GB)**.

Explore a procedurally built 2+2 GT coupe: orbit the exterior, sit in the cabin,
open the doors, hood and trunk, explode the powertrain and chassis apart, and click
any part to learn what it does. Change paint, wheels and materials, and switch the
lights and animations on.

> Status: early scaffold. The body, studio and app shell work; interior,
> mechanicals, configurator, lights and adaptive quality are being built in
> parallel (see [ARCHITECTURE.md](ARCHITECTURE.md)).

## Run on a Raspberry Pi 5 (Docker)

```bash
git clone https://github.com/GeorgeAndreouGA/chassis-lab.git
cd chassis-lab
docker compose up -d --build
# open http://<pi-address>:8080 in Chromium on the Pi
```

The container only serves static files (nginx, unprivileged, read-only). Limits
are set in `docker-compose.yml` and can be overridden with environment variables:

| variable | default | |
| --- | --- | --- |
| `CHASSIS_PORT` | `8080` | host port |
| `CHASSIS_CPUS` | `0.50` | CPU limit |
| `CHASSIS_MEMORY` | `128M` | memory limit |

Rendering happens on the Pi's GPU in the browser. For best results run Chromium
with GPU rasterisation: `chromium --ignore-gpu-blocklist --enable-gpu-rasterization`.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static bundle in dist/
```

Append `?quality=low|medium|high|ultra` to the URL to force a quality tier.

## Controls

| | |
| --- | --- |
| Drag / scroll | orbit / zoom |
| Click | select a part and read about it |
| `1`–`5` | exterior, cabin, engine, underbody, top views |
| `E` | toggle exploded view |
| `X` | toggle x-ray |
| `D` / `H` / `R` / `T` | doors, headlights, engine, turntable |

## License

MIT. All geometry is generated in code, so there are no third-party model licenses.
