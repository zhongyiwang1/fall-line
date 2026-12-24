import { accept, summarise, profile, fakeDay } from './track.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('ski.' + k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('ski.' + k, JSON.stringify(v)); return true; } catch { return false; } };
const pad = n => String(n).padStart(2, '0');
const isoDay = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const showDate = (s, o = { weekday: 'short', day: 'numeric', month: 'short' }) => fromIso(s).toLocaleDateString(undefined, o);

// ---------- units ----------
let imperial = load('imperial', /-(US|LR|MM)$/.test(navigator.language));
const num = (n, d = 0) => n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });
const U = {
  height: m => imperial ? [num(m * 3.28084), 'ft'] : [num(m), 'm'],
  dist: m => imperial ? [num(m / 1609.344, 1), 'mi'] : [num(m / 1000, 1), 'km'],
  speed: ms => imperial ? [num(ms * 2.23694), 'mph'] : [num(ms * 3.6), 'km/h'],
  wind: k => imperial ? [num(k / 1.609344), 'mph'] : [num(k), 'km/h'],
  snow: cm => imperial ? [num(cm / 2.54, 1), 'in'] : [num(cm, cm > 0 && cm < 10 ? 1 : 0), 'cm'],
  temp: c => `${Math.round(imperial ? c * 1.8 + 32 : c) || 0}°`,
};
const txt = a => a.join(' ');
const dur = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)}`; };
const stats = list => list.map(([k, v, u]) => `<div><dt>${k}</dt><dd>${v}${u ? `<small>${u}</small>` : ''}</dd></div>`).join('');

// ---------- days ----------
function makeDay(pts, extra) {
  const s = summarise(pts);
  return { id: crypto.randomUUID?.() || String(Date.now() + Math.random()), date: isoDay(pts[0]?.t ?? Date.now()), place: '', notes: '',
    count: s.runs.length, vert: s.vert, dist: s.dist, top: s.top, skiing: s.skiing, secs: s.secs,
    segs: s.segs.map(({ kind, start, secs, vert, dist, top }) => ({ kind, start, secs, vert, dist, top })),
    profile: profile(pts, s.segs), ...extra };
}
const toPoints = fixes => fixes.reduce((a, f) => { const p = accept(f, a[a.length - 1]); if (p) a.push(p); return a; }, []);
function sampleDays() {
  return [['Zermatt', 2, 7, 1620, 2900], ['Zermatt', 3, 5, 1620, 2600], ['Verbier', 12, 8, 1500, 2700]].map(([place, ago, runs, base, top], i) => {
    const d = new Date(); d.setDate(d.getDate() - ago); d.setHours(9, 20, 0, 0);
    return makeDay(toPoints(fakeDay({ seed: i + 3, runs, base, top, start: +d, every: 6 })), { place, sample: true });
  });
}
let days = load('days', []);
const samples = days.length ? [] : sampleDays();
const allDays = () => (days.length ? days : samples).slice().sort((a, b) => b.date.localeCompare(a.date));
function commitDays(next) {
  if (!save('days', next)) { toast('Not saved: this browser’s storage is full or blocked. Back up and remove old days.'); return false; }
  days = next; return true;
}

// ---------- mountain picture ----------
// The day's altitude trace is the ridge line; runs are red, lifts are dashed.
function ridge(day, W, H, opts = {}) {
  const p = day.profile, id = opts.id || 'g';
  const span = p.length ? p[p.length - 1][0] - p[0][0] : 0;
  if (p.length < 2 || !span) return null;
  const alts = p.map(q => q[1]), lo = Math.min(...alts), hi = Math.max(...alts), rng = Math.max(hi - lo, 40);
  const padX = opts.small ? 0 : 16, topY = opts.small ? 8 : 62, botY = H - (opts.small ? 10 : 56);
  const x = q => padX + (q[0] - p[0][0]) / span * (W - 2 * padX), y = q => botY - (q[1] - lo) / rng * (botY - topY);
  const line = qs => qs.map((q, i) => `${i ? 'L' : 'M'}${x(q).toFixed(1)} ${y(q).toFixed(1)}`).join('');
  const area = `${line(p)}L${W} ${y(p[p.length - 1]).toFixed(1)}V${H}H0V${y(p[0]).toFixed(1)}Z`;
  return { x, y, lo, hi, line, area, p, id };
}
const farRange = (W, H, base, amp, k) => {
  let d = `M0 ${H}`;
  for (let i = 0; i <= 24; i++) d += `L${(W * i / 24).toFixed(0)} ${(H * base - amp * H * Math.abs(Math.sin(i * k) * Math.cos(i * k * .37 + 1))).toFixed(0)}`;
  return `<path d="${d}V${H}Z"`;
};
let selected = -1;
function drawMountain(day) {
  const box = $('mountain'), W = box.clientWidth, H = Math.max(250, Math.min(430, innerHeight * .42));
  if (!W) return;
  const far = farRange(W, H, .62, .42, .83) + ' fill="var(--far)" opacity=".55"/>' + farRange(W, H, .8, .4, 1.27) + ' fill="var(--mid)" opacity=".6"/>';
  const r = day && ridge(day, W, H);
  if (!r) {
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mountain range">${far}<path d="M0 ${H * .86}Q${W * .3} ${H * .72} ${W * .55} ${H * .84}T${W} ${H * .78}V${H}H0Z" fill="var(--snow1)"/></svg>`;
    return;
  }
  let runNo = 0, marks = '', lines = '', lastX = -99;
  day.segs.forEach((s, i) => {
    const qs = r.p.filter(q => q[2] === i);
    if (qs.length < 2) return;
    if (s.kind === 'lift') { lines += `<path d="${r.line(qs)}" fill="none" stroke="#0d2240" stroke-width="2" stroke-dasharray="2 5"/>`; return; }
    const n = runNo++, on = n === selected;
    lines += `<path d="${r.line(qs)}" fill="none" stroke="#d42c14" stroke-width="${on ? 8 : 4}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const cx = r.x(qs[0]), cy = r.y(qs[0]) - 20;
    if (cx - lastX > 30 || on) {
      lastX = cx;
      marks += `<circle cx="${cx}" cy="${cy}" r="13" fill="#d42c14" stroke="#fff" stroke-width="2"/><text x="${cx}" y="${cy + 5}" text-anchor="middle" style="fill:#fff;font-weight:800">${n + 1}</text>`;
    }
  });
  const t0 = day.segs[0]?.start, time = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const ends = day.t0 || t0;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Altitude through the day, ${runNo} runs, from ${txt(U.height(r.lo))} to ${txt(U.height(r.hi))}">
    <defs><linearGradient id="snowg" x2="0" y2="1"><stop stop-color="var(--snow1)"/><stop offset="1" stop-color="var(--snow2)"/></linearGradient></defs>
    ${far}<path d="${r.area}" fill="url(#snowg)"/>${lines}${marks}
    <text class="onSky" x="${Math.max(16, W * .05)}" y="30">High point ${txt(U.height(r.hi))}</text>
    <text x="16" y="${H - 14}">${ends ? time(ends) : ''}</text><text x="${W - 16}" y="${H - 14}" text-anchor="end">Low point ${txt(U.height(r.lo))}</text>
    <line id="cross" y1="40" y2="${H - 36}" stroke="#0d2240" stroke-width="1" visibility="hidden"/></svg><div class="tip" hidden></div>`;
  const svg = box.firstElementChild, tip = box.querySelector('.tip'), cross = $('cross');
  svg.onpointermove = e => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const q = r.p.reduce((a, b) => Math.abs(r.x(b) - px) < Math.abs(r.x(a) - px) ? b : a);
    const seg = day.segs[q[2]], n = seg?.kind === 'run' ? day.segs.slice(0, q[2] + 1).filter(s => s.kind === 'run').length : 0;
    tip.textContent = `${n ? 'Run ' + n : seg ? 'Lift' : 'Resting'}, ${txt(U.height(q[1]))}${day.t0 ? ', ' + time(day.t0 + q[0] * 1000) : ''}`;
    tip.hidden = false;
    tip.style.transform = `translate(${Math.max(8, Math.min(W - tip.offsetWidth - 8, r.x(q) - tip.offsetWidth / 2))}px,34px)`;
    cross.setAttribute('x1', r.x(q)); cross.setAttribute('x2', r.x(q)); cross.setAttribute('visibility', 'visible');
  };
  svg.onpointerleave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
}

// ---------- tracking ----------
let live = null; // {pts, sim, watch, timer, saved}
let wake = null, viewId = null, pending = null;
const pack = p => [p.t, +p.lat.toFixed(6), +p.lon.toFixed(6), p.alt === null ? null : +p.alt.toFixed(1), +p.spd.toFixed(1)];
const unpack = ([t, lat, lon, alt, spd]) => ({ t, lat, lon, alt, spd });
const gpsNote = m => { $('gps').hidden = !m; $('gps').textContent = m || ''; };

async function keepAwake() {
  try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
}
function persist() {
  if (!live || live.sim) return;
  if (!save('live', live.pts.map(pack))) gpsNote('Storage is full, so this day is only held in memory. Finish and save soon.');
}
function onFix(pos) {
  const c = pos.coords, last = live.pts[live.pts.length - 1];
  const fix = { t: pos.timestamp, lat: c.latitude, lon: c.longitude, alt: c.altitude, acc: c.accuracy, spd: c.speed };
  if (last && fix.t - last.t < 2000) return;
  const p = accept(fix, last);
  if (!p) { if (c.accuracy > 40) gpsNote(`Weak GPS signal (within ${Math.round(c.accuracy)} m). Waiting for a better fix.`); return; }
  live.pts.push(p);
  gpsNote(p.alt === null ? 'This device isn’t reporting altitude, so runs can’t be counted. Phones with GPS do.' : '');
  if (Date.now() - live.saved > 10000) { live.saved = Date.now(); persist(); }
  renderTrack();
}
function start(resume) {
  if (!navigator.geolocation) return gpsNote('This browser has no location support.');
  live = { pts: resume || [], sim: false, saved: Date.now() };
  gpsNote('Looking for GPS. Keep this screen open: browsers stop location when the phone locks.');
  live.watch = navigator.geolocation.watchPosition(onFix, e => {
    if (e.code === 1) {
      if (live.pts.length) persist();
      stopSensors(); live = null;
      gpsNote('Location is blocked. Allow it for this site in your browser settings, then start again.');
      renderTrack();
    } else gpsNote('No GPS fix yet. It works best outdoors with a clear view of the sky.');
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  keepAwake(); selected = -1; renderTrack();
}
function simulate() {
  const d = new Date(); d.setHours(9, 0, 0, 0);
  const fixes = fakeDay({ seed: 1 + Math.floor(Math.random() * 500), runs: 5, base: 1620, top: 2700, start: +d });
  live = { pts: [], sim: true };
  selected = -1;
  live.timer = setInterval(() => {
    for (const f of fixes.splice(0, 12)) { const p = accept(f, live.pts[live.pts.length - 1]); if (p) live.pts.push(p); }
    if (!fixes.length) clearInterval(live.timer);
    renderTrack();
  }, 120);
  renderTrack();
}
function stopSensors() {
  if (live?.watch != null) navigator.geolocation.clearWatch(live.watch);
  clearInterval(live?.timer); wake?.release?.(); wake = null;
}
function finish() {
  if (live.sim || live.pts.length < 2) {
    const sim = live.sim; stopSensors(); live = null; localStorage.removeItem('ski.live'); renderTrack();
    return gpsNote(sim ? '' : 'Nothing was recorded, so there is nothing to save.');
  }
  persist();
  pending = makeDay(live.pts, { t0: live.pts[0].t });
  openDialog({ ...pending, place: load('place', null)?.name || '' }, 'recorded');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist(); else if (live && !live.sim) keepAwake();
});
addEventListener('pagehide', persist);

function renderTrack() {
  let day, title, note, buttons;
  if (live) {
    day = makeDay(live.pts, { t0: live.pts[0]?.t });
    const p = live.pts[live.pts.length - 1];
    title = p ? txt(U.speed(p.spd)) : 'Finding you…';
    note = `${live.sim ? 'Simulation, sped up. Nothing is saved.' : 'Recording.'}${p?.alt != null ? ` Now at ${txt(U.height(p.alt))}.` : ''}`;
    buttons = `<button id="finish" class="stop">${live.sim ? 'End simulation' : 'Finish day'}</button>`;
  } else {
    const list = allDays();
    day = list.find(d => d.id === viewId) || list[0];
    const kept = load('live', null);
    title = day.place; note = `${showDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}${day.sample ? '. Sample day, replaced by your first one.' : ''}`;
    buttons = kept?.length ? '<button id="resume">Resume unfinished day</button><button id="closeKept" class="ghost">Save it as it is</button>'
      : '<button id="start">Start tracking</button><button id="sim" class="ghost">Try a simulation</button>';
  }
  if (day.segs.length && !day.t0) day = { ...day, t0: day.segs[0].start - (day.profile.find(q => q[2] === 0)?.[0] || 0) * 1000 };
  $('dayTitle').textContent = title; $('dayNote').textContent = note;
  if ($('trackActions').dataset.html !== buttons) { $('trackActions').innerHTML = buttons; $('trackActions').dataset.html = buttons; }
  $('dayStats').innerHTML = stats([['Vertical skied', ...U.height(day.vert)], ['Runs', day.count], ['Top speed', ...U.speed(day.top)], ['Distance downhill', ...U.dist(day.dist)]]);
  const runs = day.segs.filter(s => s.kind === 'run');
  $('runs').innerHTML = runs.length ? `<table><thead><tr><th>Run</th><th class="opt">Started</th><th>Vertical</th><th>Time</th><th>Top speed</th></tr></thead><tbody>${runs.map((r, i) =>
    `<tr data-run="${i}" tabindex="0" class="${i === selected ? 'on' : ''}"><td><span class="num">${i + 1}</span></td><td class="opt">${new Date(r.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</td><td>${txt(U.height(r.vert))}</td><td>${dur(r.secs)}</td><td>${txt(U.speed(r.top))}</td></tr>`).join('')}</tbody></table>`
    : `<p>${live ? 'Your first run appears here once you’ve dropped 25 metres (82 feet).' : 'This day was added by hand, so there are no separate runs.'}</p>`;
  drawMountain(day);
}
$('trackActions').onclick = e => ({
  start: () => start(), sim: simulate, finish, resume: () => start(load('live', []).map(unpack)),
  closeKept: () => { live = { pts: load('live', []).map(unpack), sim: false, saved: Date.now() }; finish(); },
})[e.target.id]?.();
const pickRun = e => {
  const tr = e.target.closest('tr[data-run]');
  if (!tr || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault(); const i = +tr.dataset.run; selected = selected === i ? -1 : i; renderTrack();
  $('runs').querySelector(`[data-run="${i}"]`)?.focus({ preventScroll: true });
};
$('runs').onclick = pickRun; $('runs').onkeydown = pickRun;
$('locate').onclick = () => {
  const out = $('position'); out.textContent = 'Finding your position…';
  if (!navigator.geolocation) { out.textContent = 'This browser has no location support.'; return; }
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    out.textContent = `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}\n${c.altitude !== null ? `Altitude ${txt(U.height(c.altitude))}. ` : ''}Accurate to ${txt(U.height(c.accuracy))}.`;
  }, e => { out.textContent = e.code === 1 ? 'Location is blocked. Allow it for this site in your browser settings.' : 'No GPS fix. Move into the open and try again.'; },
  { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
};

// ---------- snow ----------
const RESORTS = [
  ['Melchsee-Frutt', 46.7746, 8.2685, 1080, 2255], ['Klewenalp', 46.9397, 8.4768, 1200, 1938],
  ['Zermatt', 46.0207, 7.7491, 1620, 3883], ['Verbier', 46.0961, 7.2286, 1500, 3330], ['St. Anton', 47.1297, 10.2685, 1304, 2811],
  ['Val d’Isère', 45.4481, 6.9806, 1850, 3456], ['Whistler', 50.1163, -122.9574, 675, 2284], ['Vail', 39.6061, -106.355, 2475, 3527],
  ['Jackson Hole', 43.5875, -110.8279, 1924, 3185], ['Park City', 40.6514, -111.508, 2080, 3056], ['Mammoth', 37.6308, -119.0326, 2424, 3369],
  ['Niseko', 42.8625, 140.6987, 260, 1200], ['Hakuba', 36.702, 137.83, 760, 1831], ['Valle Nevado', -33.355, -70.249, 2860, 3670],
].map(([name, lat, lon, base, top]) => ({ name, lat, lon, base, top }));
let place = load('place', RESORTS[0]), found = null, wxToken = 0;
const SKY = c => c <= 1 ? 'clear' : c === 2 ? 'partly cloudy' : c === 3 ? 'overcast' : c <= 48 ? 'fog' : c <= 57 ? 'drizzle' : c <= 67 ? 'rain' : c <= 77 ? 'snow' : c <= 82 ? 'rain showers' : c <= 86 ? 'snow showers' : 'thunderstorms';

function renderPlaces() {
  const list = found || (RESORTS.some(r => r.name === place.name) ? RESORTS : [place, ...RESORTS]);
  $('places').innerHTML = list.map((r, i) => `<button data-i="${i}" aria-pressed="${r.name === place.name && r.lat === place.lat}">${esc(r.name)}${r.area ? `, ${esc(r.area)}` : ''}</button>`).join('') || '<p>No places found. Try the nearest town.</p>';
  $('places').onclick = e => { const b = e.target.closest('button'); if (!b) return; place = list[b.dataset.i]; found = null; save('place', place); renderPlaces(); loadSnow(); };
}
$('search').onsubmit = async e => {
  e.preventDefault(); const q = $('q').value.trim();
  if (!q) { found = null; return renderPlaces(); }
  const local = RESORTS.filter(r => r.name.toLowerCase().includes(q.toLowerCase()));
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8`);
    if (!r.ok) throw 0;
    found = [...local, ...((await r.json()).results || []).map(g => ({ name: g.name, area: [g.admin1, g.country].filter(Boolean).join(', '), lat: g.latitude, lon: g.longitude, base: g.elevation ?? null, top: null }))];
  } catch { found = local.length ? local : null; renderPlaces(); return toast('Search needs a connection. Try again when you have signal.'); }
  renderPlaces();
};

async function loadSnow() {
  const token = ++wxToken, key = `${place.lat},${place.lon}`, box = $('weather');
  const old = load('wx', {})[key];
  if (old) renderSnow(old); else box.innerHTML = '<p>Loading the forecast…</p>';
  if (old && Date.now() - old.at < 15 * 60000) return;
  const n = place.top ? 2 : 1, rep = v => Array(n).fill(v).join(',');
  const elev = place.top ? `&elevation=${place.base},${place.top}` : '';
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${rep(place.lat)}&longitude=${rep(place.lon)}${elev}&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,weather_code,snow_depth,freezing_level_height&daily=snowfall_sum,rain_sum,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max&past_days=3&forecast_days=7&timezone=auto`);
    if (!r.ok) throw 0;
    const j = await r.json(), wx = { at: Date.now(), place, levels: [].concat(j).map(({ current, daily }) => ({ current, daily })) };
    const all = load('wx', {}); all[key] = wx;
    save('wx', Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 12)));
    if (token === wxToken) renderSnow(wx);
  } catch {
    if (token !== wxToken) return;
    if (old) box.insertAdjacentHTML('afterbegin', '<p class="notice">Couldn’t update. Showing the last forecast saved on this device.</p>');
    else { box.innerHTML = '<p class="notice">Couldn’t load the forecast. Check your connection.</p><button id="retry">Try again</button>'; $('retry').onclick = loadSnow; }
  }
}

// Best day: fresh snow (that day plus the day before) counts for it; gusts over 40 km/h and rain at the base count against.
function bestDay(up, low, from) {
  let best = null;
  for (let i = from; i < up.time.length; i++) {
    const fresh = (up.snowfall_sum[i - 1] || 0) + (up.snowfall_sum[i] || 0) * .5, gust = up.wind_gusts_10m_max[i] || 0, rain = low.rain_sum[i] || 0;
    const score = Math.min(fresh, 40) - Math.max(0, gust - 40) * .5 - rain * 2;
    if (!best || score > best.score) best = { i, score, prev: up.snowfall_sum[i - 1] || 0, gust, rain };
  }
  return best;
}
function renderSnow(wx) {
  const low = wx.levels[0], up = wx.levels[wx.levels.length - 1], two = wx.levels.length > 1, d = up.daily, b = low.daily, p = wx.place;
  const now = up.current.time.slice(0, 10), t = Math.max(0, d.time.indexOf(now)), best = bestDay(d, b, t);
  const past = d.snowfall_sum.slice(Math.max(0, t - 3), t).reduce((a, n) => a + n, 0), next = d.snowfall_sum.slice(t).reduce((a, n) => a + (n || 0), 0);
  const level = (l, name, elev, top) => `<div class="level ${top ? 'top' : ''}"><h2>${name}${elev != null ? ` <span>${txt(U.height(elev))}</span>` : ''}</h2><b>${U.temp(l.current.temperature_2m)}</b>
    <p>Feels like ${U.temp(l.current.apparent_temperature)}, ${SKY(l.current.weather_code)}</p><p>Wind ${txt(U.wind(l.current.wind_speed_10m))}, gusts ${txt(U.wind(l.current.wind_gusts_10m))}</p>
    ${l.current.snow_depth != null ? `<p>About ${txt(U.snow(Math.round(l.current.snow_depth * 100)))} of snow on the ground</p>` : ''}</div>`;
  const max = Math.max(10, ...d.snowfall_sum), when = i => i === t ? 'today' : showDate(d.time[i], { weekday: 'long' });
  const why = [best.prev >= 1 ? `${txt(U.snow(best.prev))} of new snow the day before` : 'little new snow', `gusts up to ${txt(U.wind(best.gust))}`, best.rain >= .5 ? 'some rain at the base' : 'no real rain at the base'].join(', ');
  $('weather').innerHTML = `<h1>${esc(p.name)}: ${next >= 1 ? `${txt(U.snow(next))} of snow in the next 7 days` : 'no real snow in the next 7 days'}</h1>
    <p>Best day looks like <strong>${when(best.i)}</strong>: ${why}. ${txt(U.snow(past))} fell in the last 3 days.${up.current.freezing_level_height != null ? (up.current.freezing_level_height > (p.base ?? 0) ? ` Freezing level ${txt(U.height(up.current.freezing_level_height))}.` : ' Below freezing all the way down.') : ''}</p>
    <div class="levels ${two ? '' : 'one'}">${two ? level(low, 'Base', p.base) + level(up, 'Summit', p.top, true) : level(up, 'In town', p.base, true)}</div>
    <h2>Day by day${two ? ' at the summit' : ''}</h2>
    <div class="day head"><span>Day</span><span>Snowfall</span><span class="r">High / low</span><span class="r">Gusts</span></div>
    ${d.time.map((iso, i) => `<div class="day ${i < t ? 'past' : ''} ${i === best.i ? 'best' : ''}"><span class="when">${i === t ? 'Today' : showDate(iso, { weekday: 'short', day: 'numeric' })}</span>
      <span class="bar"><i style="width:${(d.snowfall_sum[i] || 0) / max * 70}%"></i>${txt(U.snow(d.snowfall_sum[i] || 0))}</span><span class="r">${U.temp(d.temperature_2m_max[i])} / ${U.temp(d.temperature_2m_min[i])}</span><span class="r">${txt(U.wind(d.wind_gusts_10m_max[i]))}</span></div>`).join('')}
    <p class="src">Model forecast from <a href="https://open-meteo.com/" style="color:inherit">Open-Meteo</a>, updated ${new Date(wx.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Resort heights are approximate. Snow depth is an estimate for the area, not the resort’s own measurement. This is not an avalanche forecast: check the local bulletin before leaving marked runs.</p>`;
}

// ---------- season ----------
const seasonOf = iso => { const [y, m] = iso.split('-').map(Number), s = m >= 9 ? y : y - 1; return `${s}/${pad((s + 1) % 100)}`; };
function renderSeason() {
  const list = allDays(), cur = seasonOf(isoDay(Date.now())), mine = list.filter(d => seasonOf(d.date) === cur);
  const sample = !days.length, sum = k => mine.reduce((n, d) => n + (d[k] || 0), 0), skied = new Set(mine.map(d => d.date)).size, goal = load('goal', 15);
  $('seasonTitle').textContent = `${skied} day${skied === 1 ? '' : 's'} on snow in ${cur}`;
  $('seasonNote').textContent = sample ? 'Sample season. It disappears when you save your first day.' : 'Saved on this device only. Back up now and then.';
  $('seasonStats').innerHTML = stats([['Vertical skied', ...U.height(sum('vert'))], ['Runs', num(sum('count'))], ['Top speed', ...U.speed(Math.max(0, ...mine.map(d => d.top || 0)))], ['Distance downhill', ...U.dist(sum('dist'))]]);
  $('goal').innerHTML = `<div class="goalline"><span>${skied >= goal ? 'Goal reached' : `${goal - skied} to go`}</span><label for="goalN">Season goal, days <input id="goalN" type="number" min="1" max="300" value="${goal}"></label></div><div class="meter"><i style="width:${Math.min(100, skied / goal * 100)}%"></i></div>`;
  $('goalN').onchange = e => { save('goal', Math.max(1, Math.min(300, Math.round(+e.target.value) || 15))); renderSeason(); };
  $('days').innerHTML = list.map(d => {
    const r = ridge(d, 150, 60, { small: true });
    const facts = [d.count ? `${d.count} run${d.count === 1 ? '' : 's'}` : '', d.vert ? `${txt(U.height(d.vert))} vertical` : '', d.top ? `top ${txt(U.speed(d.top))}` : ''].filter(Boolean).join(', ');
    return `<article class="log" data-id="${esc(d.id)}"><svg viewBox="0 0 150 60" preserveAspectRatio="none" aria-hidden="true"><path d="${r ? r.area : 'M0 50L45 22L70 38L105 12L150 46V60H0Z'}" fill="var(--snow1)"/></svg>
      <div><h3>${esc(d.place)}</h3><p>${showDate(d.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${facts ? `. ${facts}` : ''}</p>${d.notes ? `<p class="note">${esc(d.notes)}</p>` : ''}</div>
      <div class="actions"><button class="quiet" data-do="open">Open</button>${d.sample ? '' : '<button class="quiet" data-do="edit">Edit</button><button class="quiet" data-do="delete">Delete</button>'}</div></article>`;
  }).join('');
}
$('days').onclick = e => {
  const act = e.target.dataset.do; if (!act) return;
  const id = e.target.closest('article').dataset.id, day = allDays().find(d => d.id === id);
  if (act === 'open') { viewId = id; selected = -1; show('track'); scrollTo(0, 0); if (live) toast('Finish the current day to see an older one.'); }
  if (act === 'edit') openDialog(day, 'edit');
  if (act === 'delete' && commitDays(days.filter(d => d.id !== id))) { renderSeason(); toast('Day deleted.', () => { commitDays([...days, day]); renderSeason(); }); }
};
$('addDay').onclick = () => openDialog({ date: isoDay(Date.now()), place: load('place', null)?.name || '' }, 'add');

let mode = '', editing = null;
function openDialog(day, m) {
  mode = m; editing = day;
  $('dialogTitle').textContent = { add: 'Add a day', edit: 'Edit day', recorded: 'Save this day' }[m];
  $('dialogNote').textContent = m === 'recorded' ? `${day.count} run${day.count === 1 ? '' : 's'}, ${txt(U.height(day.vert))} vertical, ${dur(day.secs)} on the mountain.` : '';
  $('dialogCancel').textContent = m === 'recorded' ? 'Keep recording' : 'Cancel';
  $('fPlace').value = day.place || ''; $('fDate').value = day.date; $('fNotes').value = day.notes || '';
  $('fNumbers').hidden = m === 'recorded' || !!day.segs?.length;
  $('fVertLabel').textContent = `Vertical, ${imperial ? 'feet' : 'metres'}`;
  $('fRuns').value = day.count || ''; $('fVert').value = day.vert ? Math.round(imperial ? day.vert * 3.28084 : day.vert) : '';
  $('dayDialog').showModal();
}
// Cancelling a recorded day must never lose it: carry on recording.
$('dayDialog').addEventListener('close', () => { if (mode === 'recorded' && live && live.watch == null) start(live.pts); mode = ''; });
$('dialogCancel').onclick = () => $('dayDialog').close();
$('dayForm').onsubmit = e => {
  e.preventDefault();
  const day = { count: 0, vert: 0, dist: 0, top: 0, skiing: 0, secs: 0, segs: [], profile: [], ...editing,
    id: editing.id || crypto.randomUUID?.() || String(Date.now()), place: $('fPlace').value.trim() || 'Unnamed', date: $('fDate').value, notes: $('fNotes').value.trim() };
  if (!$('fNumbers').hidden) { day.count = +$('fRuns').value || 0; day.vert = (+$('fVert').value || 0) / (imperial ? 3.28084 : 1); }
  if (!commitDays([...days.filter(d => d.id !== day.id), day])) return;
  if (mode === 'recorded') { stopSensors(); live = null; localStorage.removeItem('ski.live'); gpsNote(''); viewId = day.id; }
  mode = ''; $('dayDialog').close(); renderAll(); toast('Day saved.');
};

// ---------- backup ----------
$('export').onclick = () => {
  if (!days.length) return toast('Nothing to back up yet: these are sample days.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'fall-line', days })], { type: 'application/json' }));
  a.download = `fall-line-${isoDay(Date.now())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
const N = v => Number.isFinite(v) ? v : 0;
$('import').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'fall-line' || !Array.isArray(data.days)) throw 0;
    const clean = data.days.map(d => {
      if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) throw 0;
      return { id: String(d.id), date: d.date, place: String(d.place || 'Unnamed'), notes: String(d.notes || ''), t0: N(d.t0) || undefined,
        count: N(d.count), vert: N(d.vert), dist: N(d.dist), top: N(d.top), skiing: N(d.skiing), secs: N(d.secs),
        segs: (d.segs || []).map(s => ({ kind: s.kind === 'run' ? 'run' : 'lift', start: N(s.start), secs: N(s.secs), vert: N(s.vert), dist: N(s.dist), top: N(s.top) })),
        profile: (d.profile || []).map(q => [N(q[0]), N(q[1]), N(q[2])]) };
    });
    const have = new Set(days.map(d => d.id)), fresh = clean.filter(d => !have.has(d.id));
    if (commitDays([...days, ...fresh])) { renderAll(); toast(`${fresh.length} day${fresh.length === 1 ? '' : 's'} restored.`); }
  } catch { toast('That file isn’t a Fall Line backup.'); }
};

// ---------- shell ----------
let toastTimer;
function toast(msg, undo) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = msg; t.hidden = false; b.hidden = !undo; t.style.paddingRight = undo ? '' : '18px';
  b.onclick = () => { t.hidden = true; undo?.(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 4000);
}
let view = 'track';
function show(v) {
  view = v;
  for (const s of ['track', 'snow', 'season']) $(s).hidden = s !== v;
  document.querySelectorAll('nav button').forEach(b => b.dataset.view === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
  if (v === 'track') renderTrack();
  if (v === 'snow') { renderPlaces(); loadSnow(); }
  if (v === 'season') renderSeason();
}
function renderAll() { $('units').textContent = imperial ? 'ft, °F' : 'm, °C'; $('units').setAttribute('aria-label', `Units: ${imperial ? 'imperial' : 'metric'}. Switch`); show(view); }
document.querySelector('nav').onclick = e => { if (e.target.dataset.view) { show(e.target.dataset.view); scrollTo(0, 0); } };
$('units').onclick = () => { imperial = !imperial; save('imperial', imperial); renderAll(); };
const resizer = new ResizeObserver(() => { if (view === 'track') renderTrack(); });
if (['snow', 'season'].includes(location.hash.slice(1))) view = location.hash.slice(1);
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v !== view && ['track', 'snow', 'season'].includes(v)) show(v); });
renderAll();
resizer.observe(document.body.querySelector('header'));
navigator.serviceWorker?.register('sw.js').catch(() => {});
