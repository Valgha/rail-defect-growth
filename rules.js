// Defect classes from the RDSO Manual for Ultrasonic Testing of Rails and Welds (Revised 2022, up to ACS-2):
// Annexure II A items 2 to 4 (rails), Annexure II B items 2 and 3 (welds), and paragraph 6.3.2.
// Covers the 70 degree centre and gauge face / non-gauge face probes only.
//   v = flaw peak height, % of full screen height.   h = extent of echo movement, % of horizontal scale.
//   place "Special" = tunnels, major bridges, their 100 m approaches, and near weld holes.
(function (root) {
  const T = { // [v, h] needed for each class
    Centre: { Normal: { imr: [60, 50], obs: [20, 30] }, Special: { imr: [20, 30], obs: [20, 30] } },
    Gauge: { Normal: { imr: [60, 30], obs: [20, 15] }, Special: { imr: [20, 15], obs: [20, 15] } },
    // Rails (not welds) on single lines, and 'D' marked rails, are tested with 10 dB extra gain.
    CentreSingle: { Normal: { imr: [20, 50], obs: [20, 0] }, Special: { imr: [20, 0], obs: [20, 0] } }
  };
  const limits = (r, line) => T[r.probe === 'Centre' && r.type === 'Rail' && line === 'Single' ? 'CentreSingle' : r.probe][r.place];
  const meets = (r, [v, h]) => r.v >= v && r.h >= h;
  const classify = (r, line) => { const L = limits(r, line); return meets(r, L.imr) ? 'IMR' : meets(r, L.obs) ? 'OBS' : 'NR'; };
  // Below 20% height but with enough movement: not reportable, yet marked 'O' and its details are kept.
  const recorded = (r, line) => { const L = limits(r, line); return classify(r, line) !== 'NR' || (r.v >= 10 && r.v < 20 && r.h >= L.obs[1]); };
  // How far along the way to IMR: 1 means the IMR rule is met, because both readings must pass.
  const progress = (r, line) => { const [v, h] = limits(r, line).imr; return Math.min(r.v / v, h ? r.h / h : Infinity); };
  const PAIR_KM = 0.004; // two or more defects within 4.0 m are classed IMR
  const api = { limits, classify, recorded, progress, PAIR_KM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
