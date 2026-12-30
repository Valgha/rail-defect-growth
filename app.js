{
const $ = id => document.getElementById(id), esc = v => String(v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pct = p => p > .99 ? 'over 99%' : p < .01 ? 'under 1%' : Math.round(p * 100) + '%', SHOWN = 8; // demo stands at test 8 of 11
const sim = Sim.simulate({ seed: 7 }), demo = sim.records.filter(r => r.run <= SHOWN);
let recs = demo, own = false, reveal = false, overTab = false, res, pick, step = 8, name = '';
const ahead = () => +$('ahead').value, line = () => own ? $('line').value : 'Double', NAME = { OBS: 'OBS', NR: 'Marked O', IMR: 'IMR' };
const P = v => Math.round(v * 100); // progress to IMR as a percentage
const defect = t => own || t.last.truth < 0 ? null : sim.defects[t.last.truth];
const really = t => { const d = defect(t); return d ? d.ifLeft[SHOWN - 1 + ahead()] : null; };

function tip(el, text) { // hover and keyboard tooltip; text only
  const show = (x, y) => { const T = $('tip'); T.textContent = text; T.hidden = false; T.style.left = Math.max(8, Math.min(innerWidth - T.offsetWidth - 8, x + 12)) + 'px'; T.style.top = Math.max(8, y - T.offsetHeight - 10) + 'px'; };
  el.addEventListener('pointermove', e => show(e.clientX, e.clientY)); el.addEventListener('pointerleave', () => $('tip').hidden = true);
}
function run() {
  const gmts = [...new Set(recs.map(r => r.gmt))].sort((a, b) => a - b), gaps = gmts.slice(1).map((g, i) => g - gmts[i]).sort((a, b) => a - b);
  step = gaps.length ? gaps[gaps.length >> 1] : 8;
  res = Engine.analyse(recs, { line: line(), horizon: step * ahead() });
  pick = res.active.find(t => pick && t.id === pick.id) || res.active.find(t => !t.over && t.readings.length > 3) || res.active[0];
  draw();
}
function draw() {
  const kms = recs.map(r => r.km), lo = Math.floor(Math.min(...kms)), hi = Math.ceil(Math.max(...kms)), now = res.active.filter(t => t.over), soon = res.active.filter(t => !t.over && t.risk >= .5);
  const when = ahead() === 1 ? 'before the next test' : 'within the next 3 tests';
  $('place').textContent = own ? `${name}, km ${lo} to ${hi}` : `Demo section, km ${lo} to ${hi}`;
  $('notice').textContent = own ? 'Your file. It stays in this browser.' : 'Simulated data, not real railway records';
  $('head').textContent = `${soon.length} defect${soon.length === 1 ? '' : 's'} under watch will probably need removal ${when}`;
  $('sub').textContent = `These are OBS (observe) defects heading for IMR (remove immediately). ${now.length} more ${now.length === 1 ? 'is' : 'are'} IMR already. ${recs.length.toLocaleString('en-IN')} readings from ${gmts().length} tests were joined into ${res.active.length} defects still being tracked.`;
  $('reveal').hidden = own; $('lineBox').hidden = !own; $('reset').hidden = !own; $('reveal').textContent = reveal ? 'Hide what really happened' : 'Show what really happened'; $('reveal').setAttribute('aria-pressed', reveal);
  map(lo, hi); table(); detail(); score();
}
const gmts = () => [...new Set(recs.map(r => r.run))];
function map(lo, hi) {
  const s = $('map'), W = s.clientWidth, L = 46, R = 8, H = 260, x = k => L + (k - lo) / (hi - lo || 1) * (W - L - R), y = p => 200 - p * 180;
  const every = Math.max(1, Math.ceil((hi - lo) / (W < 600 ? 4 : 10)));
  let h = [0, .5, 1].map(p => `<line x1="${L}" x2="${W - R}" y1="${y(p)}" y2="${y(p)}" stroke="var(--${p ? 'grid' : 'axis'})"/><text x="${L - 8}" y="${y(p) + 4}" text-anchor="end">${p * 100}%</text>`).join('');
  h += `<line x1="${L}" x2="${W - R}" y1="214" y2="214" stroke="var(--ink)" stroke-width="3"/>`; // the rail
  for (let k = lo; k <= hi; k += every) h += `<text x="${x(k)}" y="236" text-anchor="${k === lo ? 'start' : k + every > hi && x(k) > W - 40 ? 'end' : 'middle'}">${k === lo ? 'km ' : ''}${k}</text>`;
  s.setAttribute('height', H - 14); s.innerHTML = h;
  for (const t of [...res.active].reverse()) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'), p = t.over ? 1 : t.risk, big = p >= .5, sel = t === pick;
    g.innerHTML = `<circle cx="${x(t.km)}" cy="${y(p)}" r="12" fill="transparent"/><circle cx="${x(t.km)}" cy="${y(p)}" r="${sel ? 8 : big ? 5 : 3}" fill="var(--${sel ? 'ink' : 's1'})" fill-opacity="${big || sel ? 1 : .45}" stroke="var(--bg)" stroke-width="${big || sel ? 2 : 0}"/>`;
    g.style.cursor = 'pointer'; g.onclick = () => choose(t); tip(g, `km ${t.km.toFixed(3)}, ${t.rail} rail, ${t.type}\n${NAME[t.cls]}, height ${t.last.v}%, movement ${t.last.h}%\n${t.over ? 'IMR now' : 'Chance of IMR ' + pct(t.risk)}`); s.append(g);
  }
}
function choose(t) { pick = t; $('tip').hidden = true; draw(); }
function table() {
  const all = res.active.filter(t => t.over === overTab), list = all.slice(0, overTab ? 60 : 20), show = reveal && !own && !overTab;
  $('tabnext').textContent = 'Likely next'; $('tabover').textContent = `IMR now (${res.active.filter(t => t.over).length})`;
  $('tabnext').setAttribute('aria-pressed', !overTab); $('tabover').setAttribute('aria-pressed', overTab);
  $('list').tHead.innerHTML = `<tr><th class="n">#<th class="n">Km<th>Rail<th class="opt">Type<th class="opt">Probe<th>Class now<th class="n opt">Growth, 10 GMT<th class="n">${overTab ? 'Reason' : 'Chance of IMR'}${show ? '<th class="n">Became IMR?' : ''}</tr>`;
  $('list').tBodies[0].innerHTML = list.map((t, i) => { const v = show ? really(t) : null;
    return `<tr tabindex="0" aria-selected="${t === pick}"><td class="n">${i + 1}<td class="n">${t.km.toFixed(3)}<td>${esc(t.rail)}<td class="opt">${esc(t.type)}<td class="opt">${esc(t.probe)}<td>${t.over ? '<span class="over">▲ IMR</span>' : NAME[t.cls]}<td class="n opt">${t.readings.length < 3 ? 'Too few tests' : '+' + Math.round((Math.exp(t.growth * 10) - 1) * 100) + '%'}<td class="n">${t.over ? (t.pair && t.cls !== 'IMR' ? 'Pair within 4 m' : t.place === 'Special' ? 'Bridge or tunnel' : 'Reading') : pct(t.risk)}${show ? `<td class="n">${v === null ? 'False call' : v >= 1 ? '<span class="yes">✓ Yes</span>' : 'No'}` : ''}</tr>`; }).join('');
  [...$('list').tBodies[0].rows].forEach((r, i) => { r.onclick = () => choose(list[i]); r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(list[i]); $('list').tBodies[0].rows[i].focus(); } }; });
  const hit = list.filter(t => (really(t) ?? 0) >= 1).length;
  $('tablenote').textContent = show ? `${hit} of these ${list.length} really became IMR.` : overTab ? 'The manual says to replace these within 3 days, with a 30 km/h speed limit until then.' : 'Not IMR yet, highest chance first. GMT is gross million tonnes, the traffic the rail has carried.';
}
function detail() {
  const s = $('chart'); if (!pick) return;
  const t = pick, d = defect(t), show = reveal && d, end = res.now + step * 3, first = Math.min(...recs.map(r => r.gmt));
  $('dhead').textContent = `Km ${t.km.toFixed(3)}, ${t.rail} rail, ${t.type.toLowerCase()}`;
  $('dsub').textContent = (t.over ? (t.pair && t.cls !== 'IMR' ? 'IMR now: another reportable defect lies within 4 metres.' : 'IMR now by its last reading.') : t.gmtLeft === null ? 'Unlikely to become IMR within 160 GMT.' : t.gmtLeft === 0 ? 'Probably IMR already, though its last reading was not.' : `Best estimate: becomes IMR after about ${t.gmtLeft} GMT more, or ${(t.gmtLeft / step).toFixed(1)} tests.`) + (t.place === 'Special' ? ' On a bridge or tunnel section, so any reportable echo is IMR.' : '');
  plane(t);
  const pts = []; for (let i = 0; i <= 12; i++) { const g = res.now + (end - res.now) * i / 12; pts.push([g, ...[.1, .5, .9].map(q => Engine.forecast(res, t, g, q))]); }
  const [iv, ih] = Rules.limits(t.last, line()).imr, most = Math.min(100 / iv, ih ? 100 / ih : 9); // readings stop at 100%, so progress does too
  const top = Math.min(3, most, Math.max(1.3, pts[12][2] * 1.15, ...t.readings.map(r => r.size * 1.1)));
  const W = s.clientWidth, L = 46, R = 12, H = 270, x = g => L + (g - first) / (end - first || 1) * (W - L - R), y = v => 240 - Math.min(v, top) / top * 225, tick = top > 1.6 ? 1 : .5;
  let h = ''; for (let v = 0; v <= top; v += tick) h += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${v ? 'grid' : 'axis'})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${P(v)}%</text>`;
  h += `<text x="${L}" y="262">${first} GMT</text><text x="${x(res.now)}" y="262" text-anchor="middle">Now, ${res.now}</text><text x="${W - R}" y="262" text-anchor="end">${end}</text><line x1="${x(res.now)}" x2="${x(res.now)}" y1="${y(top)}" y2="240" stroke="var(--axis)"/>`;
  h += `<path d="M${pts.map(p => x(p[0]) + ' ' + y(p[3])).join('L')}L${[...pts].reverse().map(p => x(p[0]) + ' ' + y(p[1])).join('L')}Z" fill="var(--s1)" fill-opacity=".14"/><path d="M${pts.map(p => x(p[0]) + ' ' + y(p[2])).join('L')}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>`;
  h += `<line x1="${L}" x2="${W - R}" y1="${y(1)}" y2="${y(1)}" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="6 4"/><text class="b" x="${L + 4}" y="${y(1) - 7}">IMR at 100%</text>`;
  h += `<path d="M${t.readings.map(r => x(r.gmt) + ' ' + y(r.size)).join('L')}" fill="none" stroke="var(--s1)" stroke-width="2"/>`;
  if (show) h += `<path d="M${d.ifLeft.map((v, i) => v === null ? null : x(sim.runs[i].gmt) + ' ' + y(v)).filter(Boolean).join('L')}" fill="none" stroke="var(--s2)" stroke-width="2"/>`;
  s.setAttribute('height', H); s.innerHTML = h; $('truthkey').hidden = !show;
  for (const r of t.readings) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'g'); c.innerHTML = `<circle cx="${x(r.gmt)}" cy="${y(r.size)}" r="12" fill="transparent"/><circle cx="${x(r.gmt)}" cy="${y(r.size)}" r="5" fill="var(--s1)" stroke="var(--bg)" stroke-width="2"/>`; tip(c, `Test ${r.run}, ${r.date}\nHeight ${r.v}%, movement ${r.h}%\n${P(r.size)}% of the way to IMR`); s.append(c); }
  $('hist').tBodies[0].innerHTML = t.readings.map(r => `<tr><td>${r.run}<td>${esc(r.date)}<td class="n">${r.v}<td class="n">${r.h}<td>${NAME[Rules.classify(r, line())]}</tr>`).join('');
}
function plane(t) { // the manual's own chart: height against movement, with this defect's readings on it
  const s = $('plane'), W = s.clientWidth, L = 46, R = 12, x = h => L + h / 100 * (W - L - R), y = v => 236 - v / 100 * 222, lim = Rules.limits(t.last, line()), [ov, oh] = lim.obs, [iv, ih] = lim.imr, only = ov === iv && oh === ih;
  const box = (v, h, c, o) => `<rect x="${x(h)}" y="${y(100)}" width="${x(100) - x(h)}" height="${y(v) - y(100)}" fill="${c}" fill-opacity="${o}"/>`;
  let g = (only ? '' : box(ov, oh, '#fbb315', .2)) + `<rect x="${x(ih)}" y="${y(100)}" width="${x(100) - x(ih)}" height="${y(iv) - y(100)}" fill="var(--bg)"/>` + box(iv, ih, '#dc3c3d', .22);
  for (const v of [0, 20, 40, 60, 80, 100]) g += `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text><text x="${x(v)}" y="254" text-anchor="${v === 100 ? 'end' : 'middle'}">${v}%</text>`;
  g += `<path d="M${L} ${y(100)}V${y(0)}H${W - R}" fill="none" stroke="var(--axis)"/><text x="${W - R}" y="274" text-anchor="end">Echo movement</text><text x="${L}" y="274">Up: echo height</text>`;
  g += `<text class="b" x="${x(100) - 8}" y="${y(100) + 18}" text-anchor="end">IMR: remove</text>${only ? '' : `<text class="b" x="${x(100) - 8}" y="${y(ov) - 8}" text-anchor="end">OBS: observe</text>`}`;
  g += `<path d="M${t.readings.map(r => x(r.h) + ' ' + y(r.v)).join('L')}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-opacity=".6"/>`;
  s.setAttribute('height', 280); s.innerHTML = g;
  t.readings.forEach((r, i) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'g'), last = i === t.readings.length - 1; c.innerHTML = `<circle cx="${x(r.h)}" cy="${y(r.v)}" r="12" fill="transparent"/><circle cx="${x(r.h)}" cy="${y(r.v)}" r="${last ? 7 : 4}" fill="var(--${last ? 'ink' : 's1'})" stroke="var(--bg)" stroke-width="2"/>${last ? `<text class="b" x="${x(r.h) + (r.h > 80 ? -11 : 11)}" y="${y(r.v) + 18}" text-anchor="${r.h > 80 ? 'end' : 'start'}">Latest</text>` : ''}`; tip(c, `Test ${r.run}, ${r.date}\nHeight ${r.v}%, movement ${r.h}%\n${NAME[Rules.classify(r, line())]}`); s.append(c); });
}
function score() {
  const r = window.RESULTS[ahead()], i = r.tops.indexOf(ahead() === 1 ? 20 : 40), v = m => Math.round(r.caught[m][i] * 100);
  $('scorehead').textContent = `Checking ${r.tops[i]} places finds ${v('engine')}% of the defects about to become IMR`;
  $('scoresub').textContent = `Share found when a crew can check only ${r.tops[i]} defects, ${ahead() === 1 ? 'one test ahead' : 'three tests ahead'}. Scored on 40 simulated sections the engine was not tuned on.`;
  $('score').innerHTML = [['engine', 'This engine', 's1'], ['size', 'Closest to IMR first', 's2'], ['line', 'Straight line through last two', 's3']].map(([m, n, c]) => `<span>${n}</span><div class="b"><i style="width:${v(m) * .82}%;background:var(--${c})"></i><b>${v(m)}%</b></div>`).join('');
  $('scorenote').textContent = `The gain over "closest to IMR first" is small: ${v('engine') - v('size')} point${v('engine') - v('size') === 1 ? '' : 's'}. The bigger value is a chance and a time for each defect. Perfect knowledge would score ${Math.round(r.bestPossible[i] * 100)}%. ${(r.linkPurity * 100).toFixed(1)}% of readings were joined to the right defect.`;
  $('cal').tBodies[0].innerHTML = r.bins.map((b, j) => `<tr><td>${j * 20} to ${j * 20 + 20}%<td class="n">${b.n.toLocaleString('en-IN')}<td class="n">${(b.predicted * 100).toFixed(1)}%<td class="n">${(b.actual * 100).toFixed(1)}%</tr>`).join('');
}
$('ahead').onchange = $('line').onchange = run;
$('tabnext').onclick = () => { overTab = false; draw(); }; $('tabover').onclick = () => { overTab = true; draw(); };
$('reveal').onclick = () => { reveal = !reveal; draw(); };
$('reset').onclick = () => { own = false; recs = demo; pick = null; $('msg').textContent = ''; run(); };
$('sample').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([Engine.toCSV(demo)], { type: 'text/csv' })); a.download = 'simulated-ultrasonic-tests.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
$('csv').onchange = async e => {
  const f = e.target.files[0]; if (!f) return; const before = [recs, own, name, pick];
  try { if (f.size > 12e6) throw new Error('The file is over 12 MB. Please load a shorter section.'); recs = Engine.parseCSV(await f.text()); own = true; reveal = false; name = f.name; pick = null; run(); $('msg').textContent = `Loaded ${recs.length.toLocaleString('en-IN')} readings.`; }
  catch (err) { [recs, own, name, pick] = before; run(); $('msg').textContent = 'Could not load that file. ' + err.message; }
  e.target.value = '';
};
let w = 0; new ResizeObserver(() => { if (innerWidth !== w) { w = innerWidth; if (res) draw(); } }).observe(document.body);
run();
}
