// Run: node --test test.js
const test = require('node:test'), assert = require('node:assert');
const { simulate } = require('./simulate.js'), E = require('./engine.js'), R = require('./rules.js');
const rec = (run, km, v, h, x = {}) => ({ run, date: '2026-01-01', gmt: (run - 1) * 8, km, rail: 'Left', type: 'Weld', probe: 'Centre', place: 'Normal', v, h, ...x });
const cls = (probe, place, v, h, type = 'Rail', line = 'Double') => R.classify({ probe, place, v, h, type }, line);

test('centre probe, normal track (II A 2B, II B 2B)', () => {
  assert.equal(cls('Centre', 'Normal', 60, 50), 'IMR'); assert.equal(cls('Centre', 'Normal', 59, 50), 'OBS'); assert.equal(cls('Centre', 'Normal', 100, 49), 'OBS');
  assert.equal(cls('Centre', 'Normal', 20, 30), 'OBS'); assert.equal(cls('Centre', 'Normal', 19, 100), 'NR'); assert.equal(cls('Centre', 'Normal', 100, 29), 'NR');
});
test('centre probe, special places (II A 2A, II B 2A)', () => { assert.equal(cls('Centre', 'Special', 20, 30), 'IMR'); assert.equal(cls('Centre', 'Special', 19, 90), 'NR'); assert.equal(cls('Centre', 'Special', 90, 29), 'NR'); });
test('gauge face probe (II A 4, II B 3)', () => {
  assert.equal(cls('Gauge', 'Normal', 60, 30), 'IMR'); assert.equal(cls('Gauge', 'Normal', 59, 30), 'OBS'); assert.equal(cls('Gauge', 'Normal', 90, 29), 'OBS'); assert.equal(cls('Gauge', 'Normal', 90, 14), 'NR');
  assert.equal(cls('Gauge', 'Special', 20, 15), 'IMR'); assert.equal(cls('Gauge', 'Special', 20, 14), 'NR');
});
test('centre probe on single lines, rails only (II A 3)', () => {
  assert.equal(cls('Centre', 'Normal', 20, 50, 'Rail', 'Single'), 'IMR'); assert.equal(cls('Centre', 'Normal', 100, 49, 'Rail', 'Single'), 'OBS'); assert.equal(cls('Centre', 'Normal', 20, 0, 'Rail', 'Single'), 'OBS');
  assert.equal(cls('Centre', 'Special', 20, 0, 'Rail', 'Single'), 'IMR'); assert.equal(cls('Centre', 'Normal', 20, 50, 'Weld', 'Single'), 'OBS');
});
test('progress reaches 1 exactly when the IMR rule is met', () => {
  for (const probe of ['Centre', 'Gauge']) for (const place of ['Normal', 'Special']) for (const line of ['Double', 'Single']) for (const type of ['Rail', 'Weld'])
    for (let v = 0; v <= 100; v += 5) for (let h = 0; h <= 100; h += 5) { const r = { v, h, probe, place, type }; assert.equal(R.progress(r, line) >= 1, R.classify(r, line) === 'IMR'); }
});
test('two reportable defects within 4 m are IMR (para 6.3.2)', () => {
  const near = E.analyse([rec(1, 412, 30, 35), rec(1, 412.0035, 30, 35)]), far = E.analyse([rec(1, 412, 30, 35), rec(1, 412.0045, 30, 35)]);
  assert.ok(near.active.every(t => t.over && t.pair)); assert.ok(far.active.every(t => !t.over));
  assert.ok(E.analyse([rec(1, 412, 30, 35), rec(1, 412.003, 30, 35, { rail: 'Right' })]).active.every(t => !t.over));
  assert.ok(E.analyse([rec(1, 412, 30, 35), rec(1, 412.003, 12, 35)]).active.every(t => !t.over));
});
test('simulation is repeatable and keeps only what the manual says to keep', () => {
  const a = simulate({ seed: 3 }); assert.deepEqual(a.records, simulate({ seed: 3 }).records); assert.ok(a.records.every(r => R.recorded(r)));
});
test('the engine gives the same answer without the hidden truth column', () => {
  const s = simulate({ seed: 4 }), strip = s.records.map(({ truth, ...r }) => r);
  assert.deepEqual(E.analyse(strip).active.map(t => [t.id, t.risk]), E.analyse(s.records).active.map(t => [t.id, t.risk]));
});
test('CSV survives a round trip', () => { const recs = simulate({ seed: 5 }).records.map(({ truth, ...r }) => r); assert.deepEqual(E.parseCSV(E.toCSV(recs)), recs); });
test('bad CSV files are refused with a reason', () => {
  const H = 'run,date,gmt,km,rail,type,probe,place,v,h\n';
  assert.throws(() => E.parseCSV('run,date\n1,x'), /Missing column: gmt/); assert.throws(() => E.parseCSV(H), /no data rows/);
  assert.throws(() => E.parseCSV(H + '1,x,0,412,Left,Weld,Centre,Normal,abc,5'), /Row 2: "v" is not/); assert.throws(() => E.parseCSV(H + '1,x,0,412,Left,Weld,Centre,Normal,120,5'), /between 0 and 100/);
  assert.throws(() => E.parseCSV(H + '1,x,0,412,Left,Weld,Side,Normal,20,5'), /Centre or Gauge/); assert.equal(E.parseCSV(H + '1,x,0,412,left,WELD,centre,normal,20,5')[0].type, 'Weld');
});
test('rails and probes are never mixed', () => assert.equal(E.analyse([rec(1, 412, 30, 35), rec(2, 412, 30, 35, { rail: 'Right' }), rec(3, 412, 30, 35, { probe: 'Gauge' })]).tracks.length, 3));
test('a shifted run is lined up before joining', () => {
  const recs = []; for (let i = 0; i < 12; i++) { recs.push(rec(1, 412 + i * 0.3, 25, 33)); recs.push(rec(2, 412 + i * 0.3 + 0.007, 27, 34)); }
  const r = E.analyse(recs); assert.equal(r.tracks.length, 12); assert.ok(r.tracks.every(t => t.readings.length === 2));
});
test('a fast grower outranks a steady defect that is closer to IMR', () => {
  const s = simulate({ seed: 6, runs: 9 }).records.filter(r => r.km > 415), add = [];
  for (let i = 0; i < 9; i++) { add.push(rec(i + 1, 412.5, 49 + i % 2, 60)); if (i > 2) add.push(rec(i + 1, 413.5, [21, 25, 30, 35, 41, 48][i - 3], [30, 33, 37, 41, 46, 52][i - 3])); }
  const r = E.analyse([...s, ...add]), at = km => r.active.find(t => Math.abs(t.km - km) < 0.01); assert.ok(at(413.5).risk > at(412.5).risk);
});
test('risk is a probability and rises with a longer look-ahead', () => {
  const recs = simulate({ seed: 8 }).records, m = new Map(E.analyse(recs, { horizon: 24 }).active.map(t => [t.id, t.risk]));
  for (const t of E.analyse(recs, { horizon: 4 }).active) { assert.ok(t.risk >= 0 && t.risk <= 1); assert.ok(m.get(t.id) >= t.risk - 1e-6); }
});
