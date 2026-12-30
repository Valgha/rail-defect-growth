// Scores the engine against two simple methods, on simulated sections it was not tuned on.
//   node evaluate.js        final score on 40 unseen sections, writes results.js
//   node evaluate.js tune   compares settings on 12 separate tuning sections
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { simulate } = require('./simulate.js'), E = require('./engine.js'), fs = require('fs'), path = require('path');
const TOPS = [5, 10, 20, 30, 40, 60], METHODS = ['engine', 'size', 'line'];
const blank = () => ({ snapshots: 0, cases: 0, crossed: 0, possible: TOPS.map(() => 0), hits: Object.fromEntries(METHODS.map(m => [m, TOPS.map(() => 0)])),
  linkGood: 0, linkAll: 0, in80: 0, n80: 0, bins: Array.from({ length: 5 }, () => ({ n: 0, p: 0, y: 0 })) });

function raw(seeds, opts = {}, ahead = 1) {
  const S = blank();
  for (const seed of seeds) {
    const sim = simulate({ seed }), { gmtPerRun } = sim.options;
    for (const k of [6, 7, 8]) { // stand at test k and predict 'ahead' tests later
      const res = E.analyse(sim.records.filter(r => r.run <= k), { horizon: gmtPerRun * ahead, ...opts }), then = res.now + gmtPerRun * ahead;
      const list = res.active.filter(t => !t.over).map(t => { // truth is used only to score, never to rank
        const ids = {}; t.readings.forEach(r => ids[r.truth] = (ids[r.truth] || 0) + 1);
        const top = Object.entries(ids).sort((a, b) => b[1] - a[1])[0], r = t.readings, a = r[r.length - 1], b = r[r.length - 2];
        if (r.length > 1) { S.linkAll += r.length; S.linkGood += top[0] === '-1' ? 0 : top[1]; }
        const next = a.truth >= 0 ? sim.defects[a.truth].ifLeft[k - 1 + ahead] : null;
        if (next && r.length >= 3) { S.n80++; if (next >= E.forecast(res, t, then, 0.1) && next <= E.forecast(res, t, then, 0.9)) S.in80++; }
        return { y: next !== null && next >= 1 ? 1 : 0, engine: t.risk, size: a.size, line: b ? a.size + (a.size - b.size) / (a.gmt - b.gmt) * (then - a.gmt) : a.size };
      });
      for (const c of list) { const b = S.bins[Math.min(4, Math.floor(c.engine * 5))]; b.n++; b.p += c.engine; b.y += c.y; }
      const pos = list.reduce((s, c) => s + c.y, 0); S.snapshots++; S.cases += list.length; S.crossed += pos;
      TOPS.forEach((n, i) => S.possible[i] += Math.min(n, pos));
      for (const m of METHODS) { const s = [...list].sort((a, b) => b[m] - a[m]); TOPS.forEach((n, i) => S.hits[m][i] += s.slice(0, n).reduce((q, c) => q + c.y, 0)); }
    }
  }
  return S;
}
const add = (a, b) => typeof a === 'number' ? a + b : Array.isArray(a) ? a.map((v, i) => add(v, b[i])) : Object.fromEntries(Object.keys(a).map(k => [k, add(a[k], b[k])]));
const finish = S => ({ tops: TOPS, snapshots: S.snapshots, cases: S.cases, crossed: S.crossed, bestPossible: S.possible.map(v => v / S.crossed),
  caught: Object.fromEntries(METHODS.map(m => [m, S.hits[m].map(v => v / S.crossed)])), linkPurity: S.linkGood / S.linkAll, in80: S.in80 / S.n80,
  bins: S.bins.map(b => ({ n: b.n, predicted: b.n ? b.p / b.n : null, actual: b.n ? b.y / b.n : null })) });
const run = (seeds, opts, ahead) => new Promise((ok, bad) => new Worker(__filename, { workerData: { seeds, opts, ahead } }).on('message', ok).on('error', bad));
const range = (a, n) => Array.from({ length: n }, (_, i) => a + i);

if (!isMainThread) parentPort.postMessage(raw(workerData.seeds, workerData.opts, workerData.ahead));
else if (require.main === module) (async () => {
  if (process.argv[2] === 'tune') {
    const hs = [{ halfLife: 60, gain: false }, { halfLife: 60 }, { halfLife: 25 }, { halfLife: 120 }];
    for (const ahead of [1, 3]) (await Promise.all(hs.map(h => run(range(1000, 12), h, ahead)))).forEach((s, i) => {
      const f = finish(s); console.log('ahead', ahead, JSON.stringify(hs[i]), 'engine', f.caught.engine.map(v => v.toFixed(3)).join(' '), 'size', f.caught.size.map(v => v.toFixed(3)).join(' '), 'in80', f.in80.toFixed(3), 'risk', f.bins.map(b => b.predicted.toFixed(2) + '>' + b.actual.toFixed(2)).join(' '));
    });
  } else {
    const all = {};
    for (const ahead of [1, 3]) all[ahead] = finish((await Promise.all(range(0, 4).map(i => run(range(4000 + i * 10, 10), {}, ahead)))).reduce(add));
    console.log(JSON.stringify(all, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v));
    fs.writeFileSync(path.join(__dirname, 'results.js'), '// Written by evaluate.js. Simulated data only.\nwindow.RESULTS = ' + JSON.stringify(all) + ';\n');
  }
})();
module.exports = { raw, finish };
