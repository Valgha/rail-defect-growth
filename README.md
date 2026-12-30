# Rail defect growth demo

Live: https://valgha.github.io/rail-defect-growth/

Working demo for the Rail Tech challenge IC0000000177, "Defect Growth Propagation Analysis in Rails and Welds".
**All built-in data is simulated.** Not affiliated with Indian Railways.

- `index.html`, `app.js`: the dashboard. Open `index.html` directly; it needs no server or internet.
- `rules.js`: the OBS and IMR rules from the RDSO manual (Revised 2022, up to ACS-2), 70 degree centre and gauge face probes only. The 70 degree charts were read from images in the PDF, so check them against the manual before real use.
- `engine.js`: joins repeat tests, learns growth rates, forecasts and ranks. Never sees the true sizes.
- `simulate.js`: makes the simulated test records. Its growth law differs from the one the engine assumes.
- `evaluate.js`: scores the engine on 40 unseen sections and writes `results.js`. `node evaluate.js tune` uses 12 separate sections.
- `test.js`: `node --test test.js`

CSV columns: `run, date, gmt, km, rail, type, probe, place, v, h`
- gmt: traffic carried so far, gross million tonnes
- rail: Left or Right. type: Rail or Weld. probe: Centre or Gauge (use Gauge for both gauge face and non-gauge face)
- place: Special for tunnels, major bridges, their 100 m approaches and near weld holes. Otherwise Normal
- v: echo height, % of full screen. h: echo movement, % of horizontal scale

Before real use: real repeat ultrasonic records, real growth rates, the probes not covered here, and review by a track or ultrasonic testing engineer.
