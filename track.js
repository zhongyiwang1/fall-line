// Pure tracking logic: GPS fixes in, runs and totals out. No DOM, no storage.
// A point is {t: ms, lat, lon, alt: metres|null, spd: m/s|null}.
const REVERSAL = 25;    // metres the altitude must turn before a new run or lift starts
const SETTLE = 3;       // metres of wobble still treated as standing at the top or bottom
const MAX_SPEED = 50;   // m/s; anything faster is a GPS jump
const MAX_ACCURACY = 40; // metres

const rad = d => d * Math.PI / 180;
export function metres(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Turns a raw fix into a point, or null if it should be ignored.
export function accept(fix, last) {
  if (fix.acc > MAX_ACCURACY) return null;
  let alt = Number.isFinite(fix.alt) ? fix.alt : null;
  let spd = Number.isFinite(fix.spd) && fix.spd >= 0 ? fix.spd : null;
  if (last) {
    const dt = (fix.t - last.t) / 1000;
    if (dt < 1) return null;
    const moved = metres(last, fix) / dt;
    if (moved > MAX_SPEED) return null;
    if (spd === null) spd = moved;
    if (alt !== null && last.alt !== null && dt < 30) alt = last.alt + (alt - last.alt) * 0.5; // smooth altitude noise
  }
  return { t: fix.t, lat: fix.lat, lon: fix.lon, alt, spd: spd !== null && spd <= MAX_SPEED ? spd : 0 };
}

// Splits a day into runs (down) and lifts (up). Returns [{kind, from, to}] as point indexes.
export function segments(pts) {
  const p = pts.map((q, i) => ({ i, a: q.alt })).filter(q => q.a !== null);
  const out = [];
  if (p.length < 2) return out;
  const extreme = q => ({ best: q.a, mark: q.a, first: q.i, last: q.i });
  // "first" is when we reached the top/bottom, "last" is when we left it: the gap is queueing or lunch.
  const extend = (e, q, up) => {
    const s = up ? 1 : -1;
    if ((q.a - e.mark) * s > SETTLE) { e.mark = q.a; e.first = q.i; }
    if ((q.a - e.best) * s >= -SETTLE) e.last = q.i;
    if ((q.a - e.best) * s > 0) e.best = q.a;
  };
  let hi = extreme(p[0]), lo = extreme(p[0]), dir = 0, start = null;
  for (const q of p) {
    if (dir >= 0) extend(hi, q, true);
    if (dir <= 0) extend(lo, q, false);
    if (dir >= 0 && hi.best - q.a >= REVERSAL) {
      if (dir > 0) out.push({ kind: 'lift', from: start, to: hi.first });
      dir = -1; start = hi.last; lo = extreme(q);
    } else if (dir <= 0 && q.a - lo.best >= REVERSAL) {
      if (dir < 0) out.push({ kind: 'run', from: start, to: lo.first });
      dir = 1; start = lo.last; hi = extreme(q);
    }
  }
  if (dir > 0) out.push({ kind: 'lift', from: start, to: hi.first });
  if (dir < 0) out.push({ kind: 'run', from: start, to: lo.first });
  return out.filter(s => s.to > s.from);
}

// Median of three neighbours, so a single bad fix cannot set the day's top speed.
function topSpeed(pts, from, to) {
  let top = 0;
  for (let i = from + 1; i < to; i++) {
    const m = [pts[i - 1].spd, pts[i].spd, pts[i + 1].spd].sort((a, b) => a - b)[1];
    if (m > top) top = m;
  }
  return top;
}

export function summarise(pts) {
  const segs = segments(pts).map(s => {
    let dist = 0;
    for (let i = s.from + 1; i <= s.to; i++) dist += metres(pts[i - 1], pts[i]);
    return { ...s, start: pts[s.from].t, secs: (pts[s.to].t - pts[s.from].t) / 1000,
      vert: Math.abs(pts[s.to].alt - pts[s.from].alt), dist, top: topSpeed(pts, s.from, s.to) };
  });
  const runs = segs.filter(s => s.kind === 'run');
  const sum = k => runs.reduce((n, r) => n + r[k], 0);
  return { segs, runs, vert: sum('vert'), dist: sum('dist'), skiing: sum('secs'),
    top: Math.max(0, ...runs.map(r => r.top)),
    secs: pts.length ? (pts[pts.length - 1].t - pts[0].t) / 1000 : 0 };
}

// Small altitude profile for storage and drawing: [seconds from start, metres, segment index or -1].
export function profile(pts, segs, max = 360) {
  if (!pts.length) return [];
  const edge = new Set(segs.flatMap(s => [s.from, s.to]));
  const step = Math.max(1, Math.ceil(pts.length / max));
  const out = [];
  pts.forEach((p, i) => {
    if (p.alt === null || (i % step && !edge.has(i) && i !== pts.length - 1)) return;
    out.push([Math.round((p.t - pts[0].t) / 1000), Math.round(p.alt), segs.findIndex(s => i >= s.from && i <= s.to)]);
  });
  return out;
}

// A made-up day of raw fixes, used for the sample season and the indoor simulation.
export function fakeDay({ seed = 1, runs = 6, base = 1500, top = 2300, start = Date.now(), every = 4 } = {}) {
  let s = seed * 7919 % 2147483647;
  const rnd = () => (s = s * 48271 % 2147483647) / 2147483647;
  const fixes = [];
  let t = start, alt = base, lat = 46.02, lon = 7.75;
  const push = (spd, da) => {
    t += every * 1000; alt += da; lat += spd * every / 111000 * (da < 0 ? -1 : da > 0 ? 1 : 0);
    fixes.push({ t, lat, lon, alt: alt + (rnd() - 0.5) * 3, acc: 8, spd });
  };
  const wait = secs => { for (let i = 0; i < secs / every; i++) push(0, 0); };
  wait(60);
  for (let r = 0; r < runs; r++) {
    const peak = base + (top - base) * (0.55 + 0.45 * rnd());
    while (alt < peak) push(4.5, 2.4 * every);
    wait(r === Math.floor(runs / 2) ? 1500 : 90);
    const pace = 8 + rnd() * 6, low = base + (r < runs - 1 ? rnd() * (top - base) * 0.25 : 0);
    let k = 0;
    while (alt > low) {
      const v = pace * (0.75 + 0.45 * Math.sin(k++ / 7)) + rnd() * 1.5;
      push(v, -Math.min(v * 0.24 * every, alt - low + 0.01));
      if (rnd() < 0.012) wait(40);
    }
    wait(120);
  }
  return fixes;
}
