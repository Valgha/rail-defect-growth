// Makes SIMULATED ultrasonic test records. No real railway data is used here.
// The growth law below is deliberately different from the one the engine assumes.
(function (root) {
  const Rules = typeof module !== 'undefined' && module.exports ? require('./rules.js') : root.Rules;
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    return { u, n };
  }
  // Assumed link between crack size and the two readings. Illustrative, not from the manual.
  const echo = d => ({ v: Math.min(100, 3.6 * Math.pow(d.a, 1.05) * d.fv), h: Math.min(100, (d.probe === 'Centre' ? 5.2 : 2.9) * Math.pow(d.a, 0.9) * d.fh), probe: d.probe, place: d.place, type: d.type });
  const DEFAULTS = { seed: 7, startKm: 412, lengthKm: 60, defects: 420, runs: 11, gmtPerRun: 8 };

  function simulate(opts) {
    const o = Object.assign({}, DEFAULTS, opts), r = rng(o.seed), defects = [];
    const special = Array.from({ length: 4 }, () => { const from = o.startKm + r.u() * (o.lengthKm - 1); return [from, from + 0.3 + r.u() * 0.4]; }); // bridges and tunnels
    for (let i = 0; i < o.defects; i++) {
      const near = i > 20 && r.u() < 0.15 ? defects[Math.floor(r.u() * i)] : null; // some sit close together
      const type = near ? near.type : r.u() < 0.6 ? 'Weld' : 'Rail';
      const km = near ? near.km + (r.u() < 0.5 ? -1 : 1) * (3 + r.u() * 12) / 1000 : o.startKm + r.u() * o.lengthKm;
      const dormant = r.u() < 0.35;
      defects.push({
        id: i, km, type, probe: near ? near.probe : r.u() < 0.55 ? 'Centre' : 'Gauge',
        place: special.some(([a, b]) => km >= a && km <= b) ? 'Special' : 'Normal',
        fv: Math.exp(0.2 * r.n()), fh: Math.exp(0.15 * r.n()), // same size, different echo: tilt and depth
        rail: near ? near.rail : r.u() < 0.5 ? 'Left' : 'Right',
        a: 3 + r.u() * 6, // hidden crack size, mm
        born: r.u() < 0.55 ? 0 : r.u() * o.gmtPerRun * 7,
        c: dormant ? 0.0008 : (type === 'Weld' ? 0.0085 : 0.0065) * Math.exp(0.6 * r.n()),
        m: 1 + r.u() * 0.4, // above 1: growth speeds up as the crack gets bigger
        sizes: [], ifLeft: [], removedAt: null
      });
    }
    const records = [], runs = [];
    for (let k = 0; k < o.runs; k++) {
      const gmt = k * o.gmtPerRun, day = new Date(Date.UTC(2025, 0, 15 + Math.round(k * 73)));
      const date = day.toISOString().slice(0, 10);
      runs.push({ run: k + 1, date, gmt });
      // The trolley's distance counter is off by a few metres and drifts; it resets every 10 km.
      const legs = Array.from({ length: Math.ceil(o.lengthKm / 10) + 1 }, () => ({ off: 3 * r.n(), slope: 0.35 * r.n() }));
      const gain = Math.exp(0.07 * r.n()); // whole run reads a little high or low: machine setting, coupling
      const seen = [];
      for (const d of defects) {
        if (d.born > gmt) { d.sizes.push(null); d.ifLeft.push(null); continue; }
        if (k > 0) { // grow since last run in small steps
          const from = Math.max(d.born, gmt - o.gmtPerRun), n = 40, h = (gmt - from) / n;
          for (let s = 0; s < n; s++) d.a = Math.min(60, d.a + h * d.c * Math.exp(0.15 * r.n()) * Math.pow(d.a, d.m));
        }
        d.ifLeft.push(Rules.progress(echo(d))); // true state had the rail been left in place
        if (d.removedAt !== null) { d.sizes.push(null); continue; }
        d.sizes.push(d.a);
        if (r.u() > 0.95) continue; // missed
        const x = d.km - o.startKm, leg = legs[Math.max(0, Math.min(legs.length - 1, Math.floor(x / 10)))];
        const metres = leg.off + leg.slope * (x % 10) + 0.4 * r.n();
        const e = echo(d), rec = { run: k + 1, date, gmt, km: +(d.km + metres / 1000).toFixed(4), rail: d.rail, type: d.type, probe: d.probe, place: d.place,
          v: Math.round(Math.min(100, e.v * gain * Math.exp(0.13 * r.n()))), h: Math.round(Math.min(100, e.h * Math.exp(0.09 * r.n()))), truth: d.id };
        if (!Rules.recorded(rec)) continue; // only what the manual says to keep
        records.push(rec); seen.push({ d, rec, cls: Rules.classify(rec) });
      }
      for (const s of seen) { // IMR rails are replaced within days, so their history ends
        const pair = s.cls !== 'NR' && seen.some(q => q !== s && q.cls !== 'NR' && q.d.rail === s.d.rail && Math.abs(q.rec.km - s.rec.km) <= Rules.PAIR_KM);
        if (s.cls === 'IMR' || pair) s.d.removedAt = k + 1;
      }
      const falseCalls = Math.round(o.defects * 0.03);
      for (let f = 0; f < falseCalls; f++) records.push({ run: k + 1, date, gmt, km: +(o.startKm + r.u() * o.lengthKm).toFixed(4), rail: r.u() < 0.5 ? 'Left' : 'Right', type: r.u() < 0.6 ? 'Weld' : 'Rail', probe: 'Centre', place: 'Normal', v: Math.round(12 + r.u() * 18), h: Math.round(30 + r.u() * 12), truth: -1 });
    }
    records.sort((a, b) => a.run - b.run || a.km - b.km);
    return { options: o, runs, records, defects };
  }
  const api = { simulate, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof window !== 'undefined' ? window : globalThis);
