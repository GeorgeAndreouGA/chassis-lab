# Car descriptions

One JSON file per car, named after its id in `public/cars/manifest.json`
(`<id>.json`). The "About" card (`src/ui/carInfo.js`) loads only the current car's
file. **When you add a car, add its file here.** `npm run check:cars` lists cars
without one (they still get a basic card from the manifest specs).

```json
{
  "id": "porsche-911-gt3",
  "name": "Porsche 911 GT3 (992)",
  "maker": "Porsche",
  "country": "Germany",
  "years": "2021–present",
  "class": "Track-focused sports car",
  "tagline": "One sentence that says what makes this car special.",
  "specs": {
    "engine": "4.0 L flat-six, naturally aspirated",
    "power": "510 PS (375 kW) at 8,400 rpm",
    "torque": "470 Nm",
    "zeroTo100": "3.4 s",
    "topSpeed": "318 km/h",
    "weight": "1,435 kg (DIN)",
    "layout": "Rear engine, rear-wheel drive",
    "transmission": "7-speed dual-clutch",
    "chassis": "Steel and aluminium",
    "production": "1,000 cars"
  },
  "history": ["Paragraph", "Paragraph"],
  "highlights": ["Engineering point", "..."],
  "facts": ["Did you know?"]
}
```

Compare mode and the spec charts read numbers from `power`, `torque`, `weight`,
`zeroTo100`, `topSpeed` and the first year in `years` (see `src/data/specs.js`):
keep the number first with its unit (PS, kW or hp; Nm; kg; s; km/h), and words such
as "about", "over" or "estimated" mark it approximate.

All fields except `id` and `name` are optional; spec tiles show in the order of
`SPEC_FIELDS` in `src/data/carInfo.js`. Write for a curious student: plain words,
metric units first, and say which version of the car the numbers are for.
