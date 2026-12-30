// Turns separate ultrasonic test runs into defect histories, growth estimates and a priority list.
// It only sees the measured records. It never reads the simulator's true sizes.
(function (root) {
  const Rules = typeof module !== 'undefined' && module.exports ? require('./rules.js') : root.Rules;
  // 'size' below means progress to IMR: 1 = the IMR rule is met (see rules.js).
  const DEF = { gate: 2.2, search: 14, windowKm: 2.5, halfLife: 60, limit: 1, horizon: 8, line: 'Double', gain: true };
  const same = (a, b) => a.rail === b.rail && a.type === b.type && a.probe === b.probe;
  const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
  const lower = (arr, km) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; arr[m].km < km ? lo = m + 1 : hi = m; } return lo; };
  function phi(z) { // normal CDF
    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }

  // Step 1: line up each run with the known defects, then join readings of the same defect.
  function link(records, o) {
    const tracks = [], runs = [...new Set(records.map(r => r.run))].sort((a, b) => a - b);
    for (const run of runs) {
      const recs = records.filter(r => r.run === run).map(r => ({ ...r })).sort((a, b) => a.km - b.km);
      const known = [...tracks].sort((a, b) => a.km - b.km);
      const reach = o.search / 1000, pairs = [];
      for (const r of recs) for (let i = lower(known, r.km - reach); i < known.length && known[i].km <= r.km + reach; i++)
        if (same(known[i], r)) pairs.push({ km: r.km, d: (r.km - known[i].km) * 1000 });
      for (const r of recs) {
        let shift = 0;
        const near = pairs.slice(lower(pairs, r.km - o.windowKm), lower(pairs, r.km + o.windowKm)).map(p => p.d);
        if (near.length >= 4) { // the shift most neighbours agree on
          let best = -1, at = 0;
          for (const c of near) { let s = 0; for (const d of near) s += Math.exp(-((d - c) ** 2) / 2); if (s > best) { best = s; at = c; } }
          shift = median(near.filter(d => Math.abs(d - at) < 2));
        }
        r.aligned = r.km - shift / 1000;
      }
      const cand = [];
      recs.forEach((r, ri) => { for (let i = lower(known, r.aligned - o.gate / 1000); i < known.length && known[i].km <= r.aligned + o.gate / 1000; i++)
        if (same(known[i], r)) cand.push({ ri, t: known[i], d: Math.abs(known[i].km - r.aligned) }); });
      cand.sort((a, b) => a.d - b.d);
      const usedR = new Set(), usedT = new Set();
      for (const c of cand) { if (usedR.has(c.ri) || usedT.has(c.t)) continue; usedR.add(c.ri); usedT.add(c.t); const r = recs[c.ri]; c.t.readings.push(r); c.t.km += (r.aligned - c.t.km) / c.t.readings.length; }
      recs.forEach((r, ri) => { if (!usedR.has(ri)) tracks.push({ km: r.aligned, rail: r.rail, type: r.type, probe: r.probe, readings: [r] }); });
    }
    return tracks;
  }

  // Step 2: weighted straight line through ln(size) against traffic. Recent readings count more.
  function line(t, now, o) {
    let W = 0, X = 0, Y = 0;
    const p = t.readings.map(r => ({ x: r.gmt, y: Math.log(r.size) - (r.shift || 0), w: Math.pow(0.5, (now - r.gmt) / o.halfLife) }));
    const top = Math.max(...p.map(q => q.w)); p.forEach(q => { q.w /= top; W += q.w; X += q.w * q.x; Y += q.w * q.y; });
    X /= W; Y /= W; let sxx = 0, sxy = 0, sse = 0;
    for (const q of p) { sxx += q.w * (q.x - X) ** 2; sxy += q.w * (q.x - X) * (q.y - Y); }
    const slope = sxx > 0 ? sxy / sxx : 0;
    for (const q of p) sse += q.w * (q.y - Y - slope * (q.x - X)) ** 2;
    return { W, X, Y, sxx, slope, sse, n: p.length };
  }

  // Step 3: learn the usual spread of growth rates for each defect type, so that a defect with
  // few readings leans on its group and one with many readings speaks for itself.
  const GRID = Array.from({ length: 61 }, (_, i) => i * 0.0015); // growth per GMT
  function learn(fits, sigma) {
    let w = GRID.map(() => 1 / GRID.length);
    const use = fits.filter(f => f.n >= 3 && f.sxx > 0);
    if (use.length < 8) return GRID.map((g, i) => Math.exp(-g / 0.015)).map((v, _, a) => v / a.reduce((x, y) => x + y));
    const L = use.map(f => GRID.map(g => Math.exp(-0.5 * f.sxx * (f.slope - g) ** 2 / sigma ** 2) + 1e-12));
    for (let it = 0; it < 40; it++) {
      const next = GRID.map(() => 0);
      for (const l of L) { let s = 0; for (let j = 0; j < w.length; j++) s += w[j] * l[j]; for (let j = 0; j < w.length; j++) next[j] += w[j] * l[j] / s; }
      w = next.map(v => v / L.length);
    }
    return w.map((v, i) => (v * 2 + (w[i - 1] ?? v) + (w[i + 1] ?? v)) / 4).map((v, _, a) => 0.98 * v / a.reduce((x, y) => x + y) + 0.02 / a.length);
  }

  // Step 4: check past predictions. Hide each defect's latest reading, predict it from the earlier
  // ones, and learn how far off that was (cracks speed up as they grow, a straight line does not).
  function selfCheck(tracks, prior, sigma, o) {
    let num = 0, den = 0, extra = 0; const rows = [];
    for (const t of tracks) {
      if (t.readings.length < 4) continue;
      const last = t.readings[t.readings.length - 1], early = { readings: t.readings.slice(0, -1) };
      const f = line(early, early.readings[early.readings.length - 1].gmt, o), post = blend(prior[t.group], f, sigma);
      const g = post.reduce((a, p, j) => a + p * GRID[j], 0), dist = last.gmt - f.X, move = g * dist, varG = post.reduce((a, p, j) => a + p * (GRID[j] - g) ** 2, 0);
      rows.push({ move, miss: Math.log(last.size) - (last.shift || 0) - f.Y - move, W: f.W, known: varG * dist * dist });
    }
    for (const r of rows) { num += r.miss * r.move; den += r.move ** 2; }
    if (rows.length < 20 || den <= 0) return { boost: 0, spread: 0.3, checked: rows.length };
    const boost = Math.max(0, Math.min(1, num / den));
    for (const r of rows) extra += (r.miss - boost * r.move) ** 2 - sigma ** 2 * (1 + 1 / r.W) - r.known * (1 + boost) ** 2; // leave out what the growth estimate already allows for
    return { boost, spread: Math.sqrt(Math.max(0, extra / den)), checked: rows.length };
  }
  function blend(prior, f, sigma) {
    if (!(f.sxx > 0)) return prior;
    // The small constant allows for a bad reading or a wrong join: an impossible jump is mostly ignored.
    const v = GRID.map((g, j) => prior[j] * (Math.exp(-0.5 * f.sxx * (f.slope - g) ** 2 / sigma ** 2) + 0.02)), s = v.reduce((a, b) => a + b, 0);
    return s > 0 ? v.map(x => x / s) : prior;
  }

  function chance(f, post, m, gmt, limit) { // probability that size is over the limit at this traffic
    const target = Math.log(limit); let p = 0;
    for (let j = 0; j < GRID.length; j++) {
      const move = GRID[j] * (gmt - f.X), sd = Math.sqrt(m.sigma ** 2 / f.W + (m.spread * move) ** 2);
      p += post[j] * phi((f.Y + move * (1 + m.boost) - target) / sd);
    }
    return Math.min(1, p);
  }
  function sizeAt(f, post, m, gmt, q) { // size at a given percentile
    let lo = 0.01, hi = 60;
    for (let i = 0; i < 28; i++) { const mid = Math.sqrt(lo * hi); 1 - chance(f, post, m, gmt, mid) < q ? lo = mid : hi = mid; }
    return Math.sqrt(lo * hi);
  }

  function analyse(records, opts) {
    const o = Object.assign({}, DEF, opts);
    const now = Math.max(...records.map(r => r.gmt)), lastRun = Math.max(...records.map(r => r.run));
    const tracks = link(records.map(r => ({ ...r, size: Math.max(0.02, Rules.progress(r, o.line)) })), o).map((t, i) => Object.assign(t, { id: i + 1, f: line(t, now, o) }));
    if (o.gain) { // a whole run reading high or low shows up as the same miss on most defects
      const miss = {};
      for (const t of tracks) if (t.f.n >= 4) for (const r of t.readings) (miss[r.run] ||= []).push(Math.log(r.size) - t.f.Y - t.f.slope * (r.gmt - t.f.X));
      for (const t of tracks) { for (const r of t.readings) r.shift = miss[r.run] && miss[r.run].length >= 25 ? median(miss[r.run]) : 0; t.f = line(t, now, o); }
    }
    const many = tracks.filter(t => t.f.n >= 4);
    const sigma = many.length >= 5 ? Math.max(0.05, Math.sqrt(many.reduce((s, t) => s + t.f.sse, 0) / many.reduce((s, t) => s + t.f.W * (1 - 2 / t.f.n), 0))) : 0.15;
    const prior = {};
    for (const t of tracks) t.group = t.type + t.probe;
    for (const g of new Set(tracks.map(t => t.group))) prior[g] = learn(tracks.filter(t => t.group === g).map(t => t.f), sigma);
    const model = { sigma, ...selfCheck(tracks, prior, sigma, o) };
    for (const t of tracks) {
      const last = t.readings[t.readings.length - 1];
      t.post = blend(prior[t.group], t.f, sigma);
      t.last = last; t.growth = (1 + model.boost) * t.post.reduce((a, p, j) => a + p * GRID[j], 0);
      t.cls = Rules.classify(last, o.line); t.place = last.place;
      t.pair = t.cls !== 'NR' && last.run >= lastRun - 1 && tracks.some(q => { const l = q.readings[q.readings.length - 1]; return q !== t && q.rail === t.rail && l.run === last.run && Math.abs(l.km - last.km) <= Rules.PAIR_KM && Rules.classify(l, o.line) !== 'NR'; });
      t.over = t.cls === 'IMR' || t.pair; // needs removal now
      // Seen in one of the last two runs. A single old sighting is treated as a likely false call.
      t.active = last.run >= lastRun - 1 && !(t.over && last.run < lastRun);
      t.risk = chance(t.f, t.post, model, now + o.horizon, o.limit);
      t.gmtLeft = null;
      if (t.active) for (let g = 0; g <= 160; g += 1) if (chance(t.f, t.post, model, now + g, o.limit) >= 0.5) { t.gmtLeft = g; break; }
    }
    const active = tracks.filter(t => t.active).sort((a, b) => b.over - a.over || b.risk - a.risk);
    return { options: o, now, lastRun, model, tracks, active };
  }
  const forecast = (res, t, gmt, q) => sizeAt(t.f, t.post, res.model, gmt, q);

  // Reads a CSV with the columns: run, date, gmt, km, rail, type, probe, place, v, h
  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) throw new Error('The file has no data rows.');
    if (lines.length > 100001) throw new Error('The file has more than 100,000 rows. Please load a shorter section.');
    const head = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase()), need = ['run', 'date', 'gmt', 'km', 'rail', 'type', 'probe', 'place', 'v', 'h'];
    const miss = need.filter(n => !head.includes(n));
    if (miss.length) throw new Error('Missing column: ' + miss.join(', ') + '.');
    return lines.slice(1).map((l, i) => {
      const c = l.split(',').map(v => v.trim().replace(/^"|"$/g, '')), r = {};
      need.forEach(n => r[n] = c[head.indexOf(n)] ?? '');
      for (const n of ['run', 'gmt', 'km', 'v', 'h']) { const v = r[n] === '' ? NaN : Number(r[n]); if (!Number.isFinite(v)) throw new Error(`Row ${i + 2}: "${n}" is not a number.`); r[n] = v; }
      for (const n of ['v', 'h']) if (r[n] < 0 || r[n] > 100) throw new Error(`Row ${i + 2}: "${n}" must be between 0 and 100.`);
      for (const [n, ok] of [['rail', ['Left', 'Right']], ['type', ['Rail', 'Weld']], ['probe', ['Centre', 'Gauge']], ['place', ['Normal', 'Special']]]) {
        const hit = ok.find(v => v.toLowerCase() === r[n].toLowerCase()); if (!hit) throw new Error(`Row ${i + 2}: "${n}" must be ${ok.join(' or ')}.`); r[n] = hit;
      }
      return r;
    });
  }
  const toCSV = recs => 'run,date,gmt,km,rail,type,probe,place,v,h\n' + recs.map(r => [r.run, r.date, r.gmt, r.km, r.rail, r.type, r.probe, r.place, r.v, r.h].join(',')).join('\n') + '\n';

  const api = { analyse, forecast, parseCSV, toCSV, link, DEF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
