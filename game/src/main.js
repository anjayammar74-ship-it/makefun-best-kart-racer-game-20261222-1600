// Sprout Circuit GP — an original garden kart racer.
//
// Signature mechanic (one clause): you sow seeds behind your kart as you
// race, and they sprout into vine boost pads that anyone can ride — so the
// racing line is something the whole grid grows, lap by lap, and a Rain
// Cloud pickup grows every seed on the track at once.
//
// Everything is drawn with canvas paths (no images, no network), the sound
// is synthesised with WebAudio, and the whole game is this file plus
// data.js. Keyboard: WASD/arrows drive, E sows a seed, Space uses the item,
// Shift drifts, P pauses, M mutes, R restarts. Mouse: click menus, hold to
// steer toward the pointer, right-click sows a seed.
import { TRACKS, RACERS, ITEMS, MODES, SCENERY, BENDS, CONTENT_UNITS } from './data.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
const DEMO = params.get('demo') === '1';

// ---------- deterministic RNG (same garden every visit, fair screenshots) --
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const fmtTime = (s) => {
  if (!isFinite(s)) return '--:--.-';
  const m = Math.floor(s / 60), sec = s - m * 60;
  return m + ':' + sec.toFixed(1).padStart(4, '0');
};

// ---------- tiny synth: engine hum, sprout pops, item chimes ----------------
let AC = null, muted = false, engineOsc = null, engineGain = null;
function audio() {
  if (AC || SHOT) return AC;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineGain = AC.createGain();
    engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 60;
    engineGain.gain.value = 0;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  } catch { AC = null; }
  return AC;
}
function beep(freq, dur = 0.12, type = 'sine', vol = 0.12, slide = 0) {
  if (!audio() || muted) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  sow: () => beep(520, 0.09, 'triangle', 0.10, 260),
  sprout: () => { beep(740, 0.10, 'sine', 0.10, 420); },
  boost: () => beep(300, 0.35, 'sawtooth', 0.08, 700),
  item: () => { beep(880, 0.09, 'square', 0.06); setTimeout(() => beep(1320, 0.12, 'square', 0.06), 80); },
  thump: () => beep(110, 0.16, 'sine', 0.20, -60),
  spin: () => beep(900, 0.4, 'triangle', 0.10, -700),
  count: (go) => beep(go ? 1046 : 523, go ? 0.4 : 0.15, 'square', 0.10),
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.28, 'triangle', 0.14), i * 140)),
};

// ---------- track building: Catmull-Rom loop from hand-tuned radii ---------
const SAMPLES = 480;          // spline samples per lap
const ROAD_HALF = 86;         // half the road width in world px
let track = null;             // { pts, tan, len, scenery, crates, signs, def }

function buildTrack(def, mode) {
  const rnd = mulberry(def.seed);
  const n = def.radii.length;
  const ctrl = def.radii.map((r, i) => {
    const a = (i / n) * Math.PI * 2;
    const rx = 1500 * r, ry = 980 * (0.9 + r * 0.18);
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry };
  });
  let pts = [];
  const per = Math.floor(SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      pts.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  if (mode.id === 'mirror') pts = pts.map(p => ({ x: -p.x, y: p.y }));
  if (mode.id === 'reverse') pts.reverse();
  const N = pts.length;
  const tan = pts.map((p, i) => {
    const q = pts[(i + 1) % N];
    const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (q.x - p.x) / d, y: (q.y - p.y) / d, seg: d };
  });
  const len = tan.reduce((s, t) => s + t.seg, 0);

  // Trackside scenery: seeded, offset clear of the road, all 12 kinds used.
  const scenery = [];
  for (let i = 0; i < 340; i++) {
    const idx = Math.floor(rnd() * N);
    const side = rnd() < 0.5 ? -1 : 1;
    const kind = SCENERY[i % SCENERY.length];
    // Clearance floor: solid kinds (42px thump radius) stay >=54px clear
    // of the kerb even after jitter; soft kinds never overlap the road.
    const off = ROAD_HALF + (kind.solid ? 118 : 58) + rnd() * 420;
    const p = pts[idx], t = tan[idx];
    scenery.push({
      kind: kind.kind, solid: kind.solid,
      x: p.x + (-t.y) * side * off + (rnd() - 0.5) * 44,
      y: p.y + (t.x) * side * off + (rnd() - 0.5) * 44,
      s: 0.75 + rnd() * 0.9, hue: rnd(), phase: rnd() * Math.PI * 2,
    });
  }
  // Item crates: rows of three across the road, eight rows per lap.
  const crates = [];
  for (let r = 0; r < 8; r++) {
    const idx = Math.floor((r + 0.5) * N / 8);
    for (const lane of [-0.55, 0, 0.55]) {
      const p = pts[idx], t = tan[idx];
      crates.push({ x: p.x + (-t.y) * lane * ROAD_HALF, y: p.y + t.x * lane * ROAD_HALF, idx, timer: 0, phase: rnd() * 6 });
    }
  }
  // Sixteen named bend signs on the outside of the road.
  const signs = BENDS.map((name, i) => {
    const idx = Math.floor(i * N / BENDS.length);
    const p = pts[idx], t = tan[idx];
    const side = (p.x * t.y - p.y * t.x) > 0 ? 1 : -1;
    return { name, x: p.x + (-t.y) * side * (ROAD_HALF + 34), y: p.y + t.x * side * (ROAD_HALF + 34) };
  });
  // Flower speckles for ground texture, precomputed once.
  const speckles = [];
  for (let i = 0; i < 900; i++) {
    const idx = Math.floor(rnd() * N), side = rnd() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 14 + rnd() * 560;
    const p = pts[idx], t = tan[idx];
    speckles.push({ x: p.x + (-t.y) * side * off, y: p.y + t.x * side * off, c: rnd(), r: 2 + rnd() * 3.4 });
  }
  return { pts, tan, len, scenery, crates, signs, speckles, def, N };
}
const ptAt = (i) => track.pts[((i % track.N) + track.N) % track.N];
const tanAt = (i) => track.tan[((i % track.N) + track.N) % track.N];

// Nearest spline sample near a kart's last known index (window search keeps
// it cheap and stops shortcuts across the infield counting as progress).
function nearestIdx(k) {
  let best = k.idx, bd = Infinity;
  for (let o = -14; o <= 26; o++) {
    const i = ((k.idx + o) % track.N + track.N) % track.N;
    const p = track.pts[i];
    const d = (p.x - k.x) ** 2 + (p.y - k.y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}

// ---------- race state ------------------------------------------------------
const S = {
  screen: 'menu',           // menu | countdown | race | results
  trackIx: 0, modeIx: 0,
  karts: [], seeds: [], pads: [], hazards: [], particles: [], floaters: [],
  time: 0, countdown: 0, banner: '', bannerT: 0, message: '', messageT: 0,
  paused: false, finishedAt: 0, rain: false, night: false, shake: 0,
  bestLap: Infinity, lastLapStart: 0, results: [], cam: { x: 0, y: 0, zoom: 1 },
  hover: null, buttons: [],
};
const player = () => S.karts[0];
const mode = () => MODES[S.modeIx];

function makeKart(def, slot) {
  // Grid: two columns behind the start line, player starts 6th of 12 so
  // there is a field to overtake (solo in Time Trial).
  const row = Math.floor(slot / 2), col = slot % 2;
  const back = 4 + row * 7;
  const p = ptAt(-back), t = tanAt(-back);
  const lane = (col === 0 ? -0.42 : 0.42) * ROAD_HALF;
  return {
    def, name: def.name, isPlayer: def === RACERS[0],
    x: p.x + (-t.y) * lane, y: p.y + t.x * lane,
    ang: Math.atan2(t.y, t.x), vx: 0, vy: 0, speed: 0,
    idx: ((track.N - back) % track.N), progress: -back, lap: 1,
    seeds: 6, item: null, itemT: 0, boost: 0, shield: 0, spin: 0, chill: 0,
    magnet: 0, invuln: 0, sowCd: 0, aiLane: (mulberry(def.skill * 1e5)() - 0.5) * 0.9,
    aiSow: 2 + slot, aiItem: 3 + slot * 0.7, finished: false, finishTime: 0,
    lapTimes: [], lapStart: 0, wheel: 0, drift: 0, offroad: false, place: slot + 1,
  };
}

function startRace() {
  const def = TRACKS[S.trackIx], m = mode();
  track = buildTrack(def, m);
  S.night = !!(def.night || m.id === 'night');
  S.rain = m.id === 'rainy';
  const grid = m.id === 'timetrial' ? [RACERS[0]] : RACERS;
  // Player in grid slot 5 (6th), AI fill the rest in roster order.
  const order = m.id === 'timetrial' ? grid
    : [...RACERS.slice(1, 6), RACERS[0], ...RACERS.slice(6)];
  S.karts = order.map((d, slot) => makeKart(d, slot));
  S.karts.sort((a, b) => (b.isPlayer ? 1 : 0) - (a.isPlayer ? 1 : 0));
  S.seeds = []; S.pads = []; S.hazards = []; S.particles = []; S.floaters = [];
  S.time = 0; S.countdown = 3.6; S.screen = 'countdown'; S.paused = false;
  S.bestLap = Infinity; S.lastLapStart = 0; S.results = [];
  S.standings = [...S.karts].sort((a, b) => b.progress - a.progress);
  S.standings.forEach((k, i) => { k.place = i + 1; });
  S.banner = def.name; S.bannerT = 2.6;
  S.message = '';
  S.messageT = 0;
  const p = player();
  S.cam.x = p.x; S.cam.y = p.y; S.cam.zoom = 1;
  announce(def.name + ', ' + m.name + ', ' + m.laps + ' laps. Countdown starting.');
}
function announce(t) { statusEl.textContent = t; }
function banner(t, dur = 2.2) { S.banner = t; S.bannerT = dur; }
function message(t, dur = 3.2) { S.message = t; S.messageT = dur; }
function floater(x, y, text, color = '#fff') { S.floaters.push({ x, y, text, color, t: 0 }); }

// ---------- input -----------------------------------------------------------
const keys = {};
let mouse = { x: W / 2, y: H / 2, down: false };
addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  audio();
  if (S.screen === 'menu') {
    if (e.key === 'Enter') startRace();
    if (e.key === 'ArrowRight') S.trackIx = (S.trackIx + 1) % TRACKS.length;
    if (e.key === 'ArrowLeft') S.trackIx = (S.trackIx + TRACKS.length - 1) % TRACKS.length;
    if (e.key === 'ArrowDown') S.modeIx = (S.modeIx + 1) % MODES.length;
    if (e.key === 'ArrowUp') S.modeIx = (S.modeIx + MODES.length - 1) % MODES.length;
  } else if (S.screen === 'results' && (e.key === 'Enter' || e.key === 'r' || e.key === 'R')) {
    S.screen = 'menu';
  } else {
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') S.paused = !S.paused;
    if (e.key === 'm' || e.key === 'M') { muted = !muted; message(muted ? 'Sound off' : 'Sound on', 1.2); }
    if (e.key === 'r' || e.key === 'R') startRace();
    if ((e.key === 'e' || e.key === 'E') && S.screen === 'race') sowSeed(player());
    if (e.key === ' ' && S.screen === 'race') useItem(player());
  }
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousemove', (e) => { mouse = { ...mouse, ...canvasPos(e) }; });
cv.addEventListener('mousedown', (e) => {
  audio();
  const p = canvasPos(e); mouse = { ...p, down: true };
  if (e.button === 2 && S.screen === 'race') { sowSeed(player()); return; }
  for (const b of S.buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); return; }
  }
});
addEventListener('mouseup', () => { mouse.down = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
const down = (...ks) => ks.some(k => keys[k]);

// ---------- the signature mechanic: sow, sprout, ride -----------------------
function sowSeed(k) {
  if (k.seeds <= 0 || k.sowCd > 0 || k.spin > 0) {
    if (k.isPlayer && k.seeds <= 0) message('No seeds! Grab a floating crate 🌱', 1.6);
    return;
  }
  k.seeds--; k.sowCd = 0.45;
  const bx = k.x - Math.cos(k.ang) * 34, by = k.y - Math.sin(k.ang) * 34;
  S.seeds.push({ x: bx, y: by, t: 0, grow: S.rain ? 0.8 : 1.6, owner: k });
  burst(bx, by, 6, '#8a5a2b', 60);
  if (k.isPlayer) { sfx.sow(); floater(bx, by - 18, '🌱 sown', '#c8f7a8'); }
}
function sprout(seed, big = false) {
  S.pads.push({ x: seed.x, y: seed.y, t: 0, life: big ? 16 : 12, r: big ? 52 : 42, owner: seed.owner });
  burst(seed.x, seed.y, big ? 26 : 14, '#57d977', 130);
  if (seed.owner.isPlayer) { sfx.sprout(); floater(seed.x, seed.y - 24, '🌿 vine boost!', '#a8ffb0'); }
}
function burst(x, y, n, color, spd) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = spd * (0.3 + Math.random());
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t: 0, life: 0.5 + Math.random() * 0.5, color, r: 2 + Math.random() * 3.5 });
  }
}

// ---------- items -----------------------------------------------------------
function giveItem(k) {
  // Trailing karts draw stronger items; the leader mostly gets seeds.
  const place = k.place, pool = [];
  for (const it of ITEMS) {
    let w = 10;
    if (it.id === 'carrot' || it.id === 'rain') w = place > 7 ? 14 : 2;
    if (it.id === 'seeds') w = place <= 3 ? 22 : 10;
    if (it.id === 'frost' || it.id === 'gust') w = place > 4 ? 13 : 5;
    for (let i = 0; i < w; i++) pool.push(it);
  }
  k.item = pool[Math.floor(Math.random() * pool.length)];
  if (k.isPlayer) { sfx.item(); message(k.item.icon + ' ' + k.item.name + ' — ' + k.item.desc + '  [Space]', 2.6); }
}
function hitKart(k, kind) {
  if (k.invuln > 0 || k.finished) return;
  if (k.shield > 0) {
    k.shield = 0; k.invuln = 1.2;
    floater(k.x, k.y - 34, '🛡 blocked!', '#bfe8ff');
    if (k.isPlayer) message('Pollen Shield blocked the hit!', 1.8);
    return;
  }
  k.spin = kind === 'honey' ? 0.7 : 0.9;
  k.boost = 0; k.invuln = 2.6;
  burst(k.x, k.y, 18, '#ffd23f', 150);
  if (k.isPlayer) { sfx.spin(); S.shake = 7; message(kind === 'honey' ? 'Stuck in honey! 🍯' : 'Spun out! 🌰', 1.8); }
}
function useItem(k) {
  if (!k.item || k.spin > 0) return;
  const it = k.item; k.item = null;
  const behind = { x: k.x - Math.cos(k.ang) * 40, y: k.y - Math.sin(k.ang) * 40 };
  switch (it.id) {
    case 'seeds': k.seeds += 6; floater(k.x, k.y - 34, '+6 🌱', '#c8f7a8'); break;
    case 'rain': {
      const n = S.seeds.length;
      for (const s of S.seeds) sprout(s, true);
      S.seeds = [];
      // Boost scales with how much garden actually grew (capped), and a
      // dry track refunds 3 seeds so the item is never a dead draw.
      k.boost = Math.max(k.boost, n ? 0.8 + Math.min(n, 10) * 0.05 : 0.6);
      if (!n) k.seeds += 3;
      banner(n ? '🌧 Rain Cloud — ' + n + ' seeds sprouted!' : '🌧 Rain Cloud — dry track, +3 🌱', 1.8);
      if (k.isPlayer) sfx.boost();
      break;
    }
    case 'sun': k.boost = Math.max(k.boost, 1.5); if (k.isPlayer) sfx.boost(); break;
    case 'carrot': k.boost = Math.max(k.boost, 2.6); k.invuln = Math.max(k.invuln, 2.6); if (k.isPlayer) sfx.boost(); break;
    case 'acorn': S.hazards.push({ kind: 'acorn', x: behind.x, y: behind.y, t: 0, owner: k }); break;
    case 'honey': S.hazards.push({ kind: 'honey', x: behind.x, y: behind.y, t: 0, owner: k }); break;
    case 'pollen': k.shield = 12; floater(k.x, k.y - 34, '🛡 shield up', '#bfe8ff'); break;
    case 'magnet': k.magnet = 6; floater(k.x, k.y - 34, '🧲 magnet on', '#ffb0b0'); break;
    case 'gust':
      for (const o of S.karts) {
        if (o === k) continue;
        const d = Math.hypot(o.x - k.x, o.y - k.y);
        if (d < 210) {
          const a = Math.atan2(o.y - k.y, o.x - k.x);
          o.vx += Math.cos(a) * 340; o.vy += Math.sin(a) * 340;
          floater(o.x, o.y - 30, '💨', '#fff');
        }
      }
      burst(k.x, k.y, 24, '#e8f6ff', 240);
      break;
    case 'frost':
      for (const o of S.karts) if (o !== k && o.progress > k.progress && o.progress - k.progress < 130) {
        o.chill = 2.4; floater(o.x, o.y - 30, '❄ chilled', '#bfe8ff');
      }
      break;
  }
  if (k.isPlayer) floater(k.x, k.y - 52, it.icon + ' ' + it.name, '#ffe9a8');
}

// ---------- driving ---------------------------------------------------------
const TOP = 452; // px/s on road, before boost
function driveKart(k, ctl, dt) {
  const fx = Math.cos(k.ang), fy = Math.sin(k.ang);
  const fwd = k.vx * fx + k.vy * fy;
  const latx = k.vx - fx * fwd, laty = k.vy - fy * fwd;
  let top = TOP * (k.isPlayer ? 1.045 : k.def.skill * (k.def._band || 1));
  if (k.boost > 0) top *= 1.42;
  if (k.chill > 0) top *= 0.55;
  if (k.offroad) top *= 0.50; // grass still halves top speed, brief clips punish less
  if (k.spin > 0) { k.ang += dt * 9; ctl = { throttle: 0, steer: 0, drift: false }; }

  const accel = ctl.throttle > 0 ? (k.boost > 0 ? 560 : 380) : ctl.throttle < 0 ? -300 : 0;
  let nf = fwd + accel * dt;
  nf -= nf * (ctl.throttle ? 0.25 : 0.9) * dt;                    // drag / coast
  if (nf > top) nf = Math.max(top, nf - 520 * dt);
  if (nf < -150) nf = -150;
  const grip = ctl.drift ? 2.05 : 9.5;                             // drift = loose rear, a touch slidey-er
  const latKeep = Math.exp(-grip * dt);
  k.vx = fx * nf + latx * latKeep;
  k.vy = fy * nf + laty * latKeep;

  const steerAuthority = clamp(Math.abs(nf) / 190, 0, 1) * (ctl.drift ? 1.55 : 1);
  k.ang += ctl.steer * 2.55 * steerAuthority * dt * (nf < 0 ? -1 : 1);
  k.drift = lerp(k.drift, ctl.drift && Math.abs(nf) > 200 ? 1 : 0, dt * 6);
  k.speed = nf;
  k.x += k.vx * dt; k.y += k.vy * dt;
  k.wheel += nf * dt * 0.09;
  if (k.drift > 0.5 && Math.abs(nf) > 220 && Math.random() < 0.7)
    S.particles.push({ x: k.x - fx * 22, y: k.y - fy * 22, vx: -k.vx * 0.15, vy: -k.vy * 0.15, t: 0, life: 0.45, color: '#e8e0cc', r: 4 + Math.random() * 4 });
  if (k.boost > 0 && Math.random() < 0.9)
    S.particles.push({ x: k.x - fx * 30, y: k.y - fy * 30, vx: -fx * 160, vy: -fy * 160, t: 0, life: 0.32, color: Math.random() < 0.5 ? '#7dff8a' : '#ffe066', r: 3 + Math.random() * 4 });
}

function aiControl(k, dt) {
  // Aim at a point ahead on the spline, lane wandering with personality;
  // brake for curvature by looking further ahead and comparing headings.
  const look = 16 + Math.floor(Math.abs(k.speed) / 26);
  const laneWander = Math.sin(S.time * 0.35 + k.def.skill * 40) * 0.35;
  const lane = clamp(k.aiLane + laneWander, -0.72, 0.72) * ROAD_HALF;
  const tp = ptAt(k.idx + look), tt = tanAt(k.idx + look);
  const tx = tp.x + (-tt.y) * lane, ty = tp.y + tt.x * lane;
  const want = Math.atan2(ty - k.y, tx - k.x);
  const diff = angDiff(want, k.ang);
  const far = tanAt(k.idx + look + 26), near = tanAt(k.idx + 4);
  const curve = Math.abs(angDiff(Math.atan2(far.y, far.x), Math.atan2(near.y, near.x)));
  let throttle = 1;
  if (curve > 0.85 && k.speed > 300) throttle = 0.25;
  else if (curve > 0.55 && k.speed > 375) throttle = 0.6;
  if (Math.abs(diff) > 1.15) throttle = -0.4;                      // facing wrong way: reverse-turn
  k.wrongT = Math.abs(diff) > 1.15 ? (k.wrongT || 0) + dt : 0;
  if (k.wrongT > 2.2) { // spun right round: point back down the road
    const t = tanAt(k.idx);
    k.ang = Math.atan2(t.y, t.x); k.wrongT = 0;
    burst(k.x, k.y, 10, '#c8f7a8', 90);
  }
  // Mild rubber-banding keeps the pack honest but beatable. Asymmetric:
  // trailing AI closes a little faster than a leading AI is slowed, and
  // the caps (0.93-1.04) keep a clean player lap genuinely winnable.
  const gap = player().progress - k.progress;
  k.def._band = clamp(1 + gap * (gap > 0 ? 0.00055 : 0.00045), 0.93, 1.04);

  // Stuck recovery: if barely moving while trying, reverse out briefly.
  k.stuckT = (Math.abs(k.speed) < 46 && S.time > 2) ? (k.stuckT || 0) + dt : 0;
  if (k.stuckT > 1.1) {
    k.stuckT = 0; k.stuckCount = (k.stuckCount || 0) + 1;
    if (k.stuckCount >= 2) { // truly wedged: reset to the road centre
      const p = ptAt(k.idx), t = tanAt(k.idx);
      k.x = p.x; k.y = p.y; k.ang = Math.atan2(t.y, t.x);
      k.vx = t.x * 140; k.vy = t.y * 140; k.stuckCount = 0; k.spin = 0;
      burst(k.x, k.y, 14, '#c8f7a8', 110);
    } else k.recover = 0.8;
  }
  if (k.recover > 0) {
    k.recover -= dt;
    return { throttle: -1, steer: k.def.aggro > 0.5 ? 1 : -1, drift: false };
  }
  k.aiSow -= dt;
  if (k.aiSow <= 0) { sowSeed(k); k.aiSow = 3.5 + Math.random() * 5 - k.def.aggro * 1.5; }
  k.aiItem -= dt;
  if (k.item && k.aiItem <= 0) { useItem(k); k.aiItem = 2.5 + Math.random() * 4; }
  // Steering inverts in reverse (driveKart), so flip the AI's ask too,
  // otherwise a spun kart reverse-turns away from the road forever.
  const steer = clamp(diff * 2.4, -1, 1) * (throttle < 0 ? -1 : 1);
  return { throttle, steer, drift: curve > 0.7 && k.speed > 320 };
}

function playerControl() {
  if (DEMO || SHOT === 'race' || SHOT === 'finish') return aiControl(player(), 1 / 60);
  let throttle = 0, steer = 0;
  if (down('w', 'arrowup')) throttle = 1;
  if (down('s', 'arrowdown')) throttle = -1;
  if (down('a', 'arrowleft')) steer = -1;
  if (down('d', 'arrowright')) steer = 1;
  if (mouse.down && S.screen === 'race') {
    // Hold mouse: steer toward the pointer, throttle on.
    const p = player();
    const wx = S.cam.x + (mouse.x - W / 2) / S.cam.zoom;
    const wy = S.cam.y + (mouse.y - H / 2) / S.cam.zoom;
    const diff = angDiff(Math.atan2(wy - p.y, wx - p.x), p.ang);
    steer = clamp(diff * 2.2, -1, 1);
    if (throttle === 0) throttle = 1;
  }
  return { throttle, steer, drift: down('shift') };
}

// ---------- race update -----------------------------------------------------
function update(dt) {
  if (S.screen === 'countdown') {
    const before = Math.ceil(S.countdown);
    S.countdown -= dt;
    const after = Math.ceil(S.countdown);
    if (after !== before && after >= 0) sfx.count(after === 0);
    if (S.countdown <= 0) {
      S.screen = 'race'; banner('GO! 🌱', 1.1);
      for (const k of S.karts) k.lapStart = 0;
      announce('Go!');
    }
    updateCamera(dt);
    return;
  }
  if (S.screen !== 'race' || S.paused) return;
  S.time += dt;
  const m = mode();

  for (const k of S.karts) {
    if (k.finished) { // victory lap cruise
      driveKart(k, aiControl(k, dt), dt);
      continue;
    }
    const ctl = k.isPlayer ? playerControl() : aiControl(k, dt);
    driveKart(k, ctl, dt);
    for (const key of ['boost', 'shield', 'spin', 'chill', 'magnet', 'invuln', 'sowCd'])
      k[key] = Math.max(0, k[key] - dt);

    // Progress along the spline, lap counting, finish detection.
    const near = nearestIdx(k);
    let delta = near.idx - k.idx;
    if (delta > track.N / 2) delta -= track.N;
    if (delta < -track.N / 2) delta += track.N;
    k.progress += delta;
    k.idx = near.idx;
    k.offroad = near.dist > ROAD_HALF + 6;
    const lapNow = Math.floor(k.progress / track.N) + 1;
    if (lapNow > k.lap) {
      k.lap = lapNow;
      const lapTime = S.time - k.lapStart;
      k.lapTimes.push(lapTime); k.lapStart = S.time;
      if (k.isPlayer) {
        if (lapTime < S.bestLap) S.bestLap = lapTime;
        if (k.lap <= m.laps) {
          banner(k.lap === m.laps ? '🏁 FINAL LAP!' : 'LAP ' + k.lap + ' / ' + m.laps, 1.9);
          message('Lap time ' + fmtTime(lapTime) + ' · best ' + fmtTime(S.bestLap), 2.6);
          sfx.count(true);
        }
      }
    }
    if (k.progress >= m.laps * track.N && !k.finished) {
      k.finished = true; k.finishTime = S.time;
      if (k.isPlayer) finishRace();
    }

    // Vine boost pads: anyone can ride what anyone grew.
    for (const pad of S.pads) {
      if (Math.hypot(k.x - pad.x, k.y - pad.y) < pad.r && k.boost < 0.55) {
        k.boost = 0.85;
        burst(k.x, k.y, 10, '#7dff8a', 120);
        if (k.isPlayer) { sfx.boost(); floater(k.x, k.y - 36, '🌿 vine boost!', '#a8ffb0'); }
        if (pad.owner !== k && pad.owner.isPlayer) floater(pad.x, pad.y - 30, k.name + ' rode your vine!', '#ffe9a8');
      }
    }
    // Item crates (magnet glove pulls them in from further away).
    for (const c of track.crates) {
      if (c.timer > 0) continue;
      const d = Math.hypot(k.x - c.x, k.y - c.y);
      if (d < 40 || (k.magnet > 0 && d < 170)) {
        c.timer = 6;
        if (!k.item) giveItem(k); else { k.seeds += 2; if (k.isPlayer) floater(k.x, k.y - 34, '+2 🌱', '#c8f7a8'); }
        burst(c.x, c.y, 12, '#ffd23f', 110);
      }
    }
    // Hazards dropped by rivals (your own are safe for the first second).
    for (const hz of S.hazards) {
      if (hz.owner === k && hz.t < 1) continue;
      if (Math.hypot(k.x - hz.x, k.y - hz.y) < 34) {
        hitKart(k, hz.kind);
        hz.t = 999;
      }
    }
    // Solid scenery thumps.
    for (const sc of track.scenery) {
      if (!sc.solid) continue;
      const dx = k.x - sc.x, dy = k.y - sc.y, d2 = dx * dx + dy * dy;
      if (d2 < 42 * 42 && d2 > 0.01) {
        const d = Math.sqrt(d2);
        k.x = sc.x + dx / d * 42; k.y = sc.y + dy / d * 42;
        k.vx = dx / d * 130; k.vy = dy / d * 130;
        if (k.isPlayer && Math.abs(k.speed) > 120) { sfx.thump(); S.shake = Math.max(S.shake, 4); }
      }
    }
  }

  // Kart-on-kart shoving (aggro personalities shove harder).
  for (let i = 0; i < S.karts.length; i++) for (let j = i + 1; j < S.karts.length; j++) {
    const a = S.karts[i], b = S.karts[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0.01 && d < 52) {
      const push = (52 - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      const shove = 60 + Math.max(a.def.aggro, b.def.aggro) * 90;
      a.vx -= ux * shove * dt * 8; a.vy -= uy * shove * dt * 8;
      b.vx += ux * shove * dt * 8; b.vy += uy * shove * dt * 8;
    }
  }

  // Seeds sprout; pads wither; hazards fade; crates respawn.
  for (const s of S.seeds) s.t += dt;
  const ripe = S.seeds.filter(s => s.t >= s.grow);
  S.seeds = S.seeds.filter(s => s.t < s.grow);
  for (const s of ripe) sprout(s);
  for (const p of S.pads) p.t += dt;
  S.pads = S.pads.filter(p => p.t < p.life);
  for (const hz of S.hazards) hz.t += dt;
  S.hazards = S.hazards.filter(hz => hz.t < 14);
  for (const c of track.crates) c.timer = Math.max(0, c.timer - dt);

  // Places by total progress (finished karts keep their finish order).
  const sorted = [...S.karts].sort((a, b) =>
    (b.finished - a.finished) || (a.finished ? a.finishTime - b.finishTime : b.progress - a.progress));
  sorted.forEach((k, i) => { k.place = i + 1; });
  S.standings = sorted;

  updateFx(dt);
  updateCamera(dt);
  if (engineGain && !muted) {
    const p = player();
    engineOsc.frequency.value = 55 + Math.abs(p.speed) * 0.32 + (p.boost > 0 ? 40 : 0);
    engineGain.gain.value = S.screen === 'race' ? 0.028 : 0;
  }
}
function updateFx(dt) {
  for (const p of S.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; }
  S.particles = S.particles.filter(p => p.t < p.life);
  for (const f of S.floaters) { f.t += dt; f.y -= 34 * dt; }
  S.floaters = S.floaters.filter(f => f.t < 1.6);
  S.bannerT = Math.max(0, S.bannerT - dt);
  S.messageT = Math.max(0, S.messageT - dt);
  S.shake = Math.max(0, S.shake - dt * 22);
}
function updateCamera(dt) {
  const p = player(); if (!p) return;
  const lookX = p.x + Math.cos(p.ang) * clamp(p.speed, 0, 460) * 0.34;
  const lookY = p.y + Math.sin(p.ang) * clamp(p.speed, 0, 460) * 0.34;
  const t = 1 - Math.exp(-dt * 4.2);
  S.cam.x = lerp(S.cam.x, lookX, t);
  S.cam.y = lerp(S.cam.y, lookY, t);
  S.cam.zoom = lerp(S.cam.zoom, p.boost > 0 ? 0.92 : 1.02, dt * 2);
}
function finishRace() {
  const m = mode();
  // Rivals still out get a projected time from their remaining distance,
  // so the results board is complete the moment you cross the line.
  S.results = [...S.karts].map(k => ({
    name: k.name, isPlayer: k.isPlayer, color: k.def.color,
    time: k.finished ? k.finishTime
      : S.time + Math.max(0, (m.laps * track.N - k.progress)) / track.N * (track.len / 380),
    best: k.lapTimes.length ? Math.min(...k.lapTimes) : Infinity,
    projected: !k.finished,
  })).sort((a, b) => a.time - b.time);
  S.screen = 'results';
  S.finishedAt = S.time;
  const place = S.results.findIndex(r => r.isPlayer) + 1;
  if (place === 1) sfx.fanfare();
  announce('Finished ' + place + ' of ' + S.results.length + ' in ' + fmtTime(S.time));
  if (engineGain) engineGain.gain.value = 0;
}

// ---------- drawing ---------------------------------------------------------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color = '#fff', align = 'left', weight = 700) {
  ctx.font = weight + ' ' + size + 'px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color = '#fff', align = 'center') {
  ctx.font = '800 ' + size + 'px system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillText(str, x + 3, y + 3);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');

function drawWorld(now) {
  const def = track.def;
  ctx.fillStyle = def.grass; ctx.fillRect(0, 0, W, H);
  ctx.save();
  const shx = (Math.random() - 0.5) * S.shake, shy = (Math.random() - 0.5) * S.shake;
  ctx.translate(W / 2 + shx, H / 2 + shy);
  ctx.scale(S.cam.zoom, S.cam.zoom);
  ctx.translate(-S.cam.x, -S.cam.y);
  const viewR = 980 / S.cam.zoom;
  const nearCam = (x, y, pad = 120) => Math.abs(x - S.cam.x) < viewR + pad && Math.abs(y - S.cam.y) < viewR * 0.72 + pad;

  // Mown stripes + flower speckles on the grass.
  ctx.save();
  ctx.beginPath(); ctx.rect(S.cam.x - viewR, S.cam.y - viewR, viewR * 2, viewR * 2); ctx.clip();
  ctx.fillStyle = def.grass2;
  for (let i = -8; i < 9; i++) if (i % 2 === 0)
    ctx.fillRect(S.cam.x - viewR, Math.floor((S.cam.y - viewR) / 190 + i) * 190, viewR * 2, 190);
  for (const sp of track.speckles) {
    if (!nearCam(sp.x, sp.y, 10)) continue;
    ctx.fillStyle = ['#ffd6e8', '#fff3a6', '#ffffff', '#ffb0b0'][Math.floor(sp.c * 4)];
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, 7); ctx.fill();
  }
  ctx.restore();

  // Road: kerb, dirt, centre dashes, start/finish chequers.
  const roadPath = () => {
    ctx.beginPath();
    track.pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
  };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  roadPath(); ctx.strokeStyle = def.edge; ctx.lineWidth = ROAD_HALF * 2 + 22; ctx.stroke();
  roadPath(); ctx.strokeStyle = '#c94f4f'; ctx.lineWidth = ROAD_HALF * 2 + 10; ctx.setLineDash([46, 46]); ctx.stroke(); ctx.setLineDash([]);
  roadPath(); ctx.strokeStyle = def.road; ctx.lineWidth = ROAD_HALF * 2; ctx.stroke();
  roadPath(); ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.lineWidth = ROAD_HALF * 1.25; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 5; ctx.setLineDash([30, 42]);
  roadPath(); ctx.stroke(); ctx.setLineDash([]);
  { // chequered start line across the road at sample 0
    const p = ptAt(0), t = tanAt(0);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
      const lane = -ROAD_HALF + (c + 0.5) * ROAD_HALF * 2 / 8;
      const cx = p.x + (-t.y) * lane + t.x * (r - 0.5) * 20;
      const cy = p.y + t.x * lane + t.y * (r - 0.5) * 20;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(t.y, t.x));
      ctx.fillStyle = (r + c) % 2 ? '#222' : '#fff';
      ctx.fillRect(-10, -ROAD_HALF / 8, 20, ROAD_HALF / 4);
      ctx.restore();
    }
    // Start gantry banner.
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(t.y, t.x) + Math.PI / 2);
    ctx.fillStyle = '#5f3d1e'; ctx.fillRect(-ROAD_HALF - 26, -6, 12, 12); ctx.fillRect(ROAD_HALF + 14, -6, 12, 12);
    ctx.restore();
  }

  // Vine boost pads and sown seeds (the grown racing line).
  for (const pad of S.pads) {
    if (!nearCam(pad.x, pad.y)) continue;
    const pulse = 1 + Math.sin(now * 6 + pad.x) * 0.06;
    const fade = clamp((pad.life - pad.t) / 2, 0.25, 1);
    ctx.save(); ctx.translate(pad.x, pad.y); ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(46,160,67,.85)';
    ctx.beginPath(); ctx.ellipse(0, 0, pad.r * pulse, pad.r * 0.72 * pulse, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#a8ffb0'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0, 0, pad.r * 0.8 * pulse, pad.r * 0.55 * pulse, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#d8ffd8';
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + pad.x;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * pad.r * 0.55, Math.sin(a) * pad.r * 0.4, 11, 5, a, 0, 7); ctx.fill();
    }
    text('🌿', 0, 1, 30, '#fff', 'center');
    ctx.restore();
  }
  for (const s of S.seeds) {
    if (!nearCam(s.x, s.y)) continue;
    const g = s.t / s.grow;
    ctx.fillStyle = '#5f3d1e';
    ctx.beginPath(); ctx.ellipse(s.x, s.y, 17, 10, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#57d977'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.quadraticCurveTo(s.x + 3, s.y - 8 - g * 14, s.x, s.y - 12 - g * 18); ctx.stroke();
    ctx.fillStyle = '#7dff8a';
    ctx.beginPath(); ctx.ellipse(s.x - 6, s.y - 12 - g * 18, 7, 4, -0.6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s.x + 6, s.y - 14 - g * 18, 7, 4, 0.6, 0, 7); ctx.fill();
  }
  // Hazards.
  for (const hz of S.hazards) {
    if (!nearCam(hz.x, hz.y)) continue;
    if (hz.kind === 'honey') {
      ctx.fillStyle = 'rgba(255,176,32,.85)';
      ctx.beginPath(); ctx.ellipse(hz.x, hz.y, 40, 27, hz.x, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,220,120,.9)';
      ctx.beginPath(); ctx.ellipse(hz.x - 8, hz.y - 6, 17, 9, hz.x, 0, 7); ctx.fill();
      text('🍯', hz.x, hz.y, 24, '#fff', 'center');
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(hz.x, hz.y + 8, 20, 8, 0, 0, 7); ctx.fill();
      text('🌰', hz.x, hz.y + Math.sin(now * 5 + hz.x) * 3, 40, '#fff', 'center');
    }
  }
  // Item crates: floating seed boxes with a sprout mark.
  for (const c of track.crates) {
    if (c.timer > 0 || !nearCam(c.x, c.y)) continue;
    const bob = Math.sin(now * 3.4 + c.phase) * 6;
    ctx.save(); ctx.translate(c.x, c.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0, 30 - bob, 24, 8, 0, 0, 7); ctx.fill();
    const grad = ctx.createLinearGradient(-24, -24, 24, 24);
    grad.addColorStop(0, '#ffe066'); grad.addColorStop(1, '#ff9f2e');
    ctx.fillStyle = grad; rr(-25, -25, 50, 50, 11); ctx.fill();
    ctx.strokeStyle = '#a34d12'; ctx.lineWidth = 4; rr(-25, -25, 50, 50, 11); ctx.stroke();
    ctx.strokeStyle = 'rgba(163,77,18,.65)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-25, 0); ctx.lineTo(25, 0); ctx.moveTo(0, -25); ctx.lineTo(0, 25); ctx.stroke();
    text('🌱', 0, 2, 32, '#fff', 'center');
    ctx.restore();
  }
  // Bend signs.
  for (const s of track.signs) {
    if (!nearCam(s.x, s.y, 40)) continue;
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.fillStyle = '#5f3d1e'; ctx.fillRect(-3, 0, 6, 26);
    ctx.fillStyle = '#8a5a2b'; rr(-58, -24, 116, 26, 6); ctx.fill();
    ctx.strokeStyle = '#5f3d1e'; ctx.lineWidth = 2; rr(-58, -24, 116, 26, 6); ctx.stroke();
    text(s.name, 0, -10, 12.5, '#ffe9c8', 'center');
    ctx.restore();
  }
  // Scenery sorted by y so karts weave in front/behind believably.
  const drawables = [];
  for (const sc of track.scenery) if (nearCam(sc.x, sc.y, 160)) drawables.push({ y: sc.y, sc });
  for (const k of S.karts) drawables.push({ y: k.y, kart: k });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.sc ? drawScenery(d.sc, now) : drawKart(d.kart, now);

  for (const p of S.particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of S.floaters) {
    ctx.globalAlpha = clamp(1.6 - f.t, 0, 1);
    shadowText(f.text, f.x, f.y, 19, f.color);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (S.night) { // vignette + lantern glow feel
    const g = ctx.createRadialGradient(W / 2, H / 2, 240, W / 2, H / 2, 760);
    g.addColorStop(0, 'rgba(10,16,48,0)'); g.addColorStop(1, 'rgba(8,12,40,.55)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (S.rain) {
    ctx.strokeStyle = 'rgba(190,225,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const x = (i * 173 + now * 620) % (W + 80) - 40;
      const y = (i * 291 + now * 980) % (H + 60) - 30;
      ctx.moveTo(x, y); ctx.lineTo(x - 7, y + 22);
    }
    ctx.stroke();
  }
}

function drawScenery(sc, now) {
  ctx.save(); ctx.translate(sc.x, sc.y); ctx.scale(sc.s, sc.s);
  const sway = Math.sin(now * 1.6 + sc.phase) * 0.03;
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.beginPath(); ctx.ellipse(4, 12, 30, 10, 0, 0, 7); ctx.fill();
  switch (sc.kind) {
    case 'pine':
      ctx.fillStyle = '#5f3d1e'; ctx.fillRect(-5, -6, 10, 22);
      ctx.rotate(sway);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = ['#1f5c38', '#27784a', '#2f9459'][i];
        ctx.beginPath();
        ctx.moveTo(0, -78 + i * 24); ctx.lineTo(30 - i * 6, -26 + i * 22); ctx.lineTo(-30 + i * 6, -26 + i * 22);
        ctx.closePath(); ctx.fill();
      }
      break;
    case 'mushroom':
      ctx.fillStyle = '#f4e3c8'; ctx.fillRect(-8, -16, 16, 26);
      ctx.fillStyle = sc.hue < 0.5 ? '#e2543e' : '#9b6dd6';
      ctx.beginPath(); ctx.arc(0, -14, 30, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff';
      for (const [x, y, r] of [[-14, -30, 5], [8, -38, 6], [18, -22, 4], [-2, -24, 4]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      }
      break;
    case 'boulder':
      ctx.fillStyle = '#8d97a3';
      ctx.beginPath(); ctx.moveTo(-30, 12); ctx.lineTo(-18, -20); ctx.lineTo(8, -30); ctx.lineTo(30, -8); ctx.lineTo(26, 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#aab4bf';
      ctx.beginPath(); ctx.moveTo(-18, -20); ctx.lineTo(8, -30); ctx.lineTo(12, -6); ctx.lineTo(-8, -2); ctx.closePath(); ctx.fill();
      break;
    case 'puddle':
      ctx.fillStyle = 'rgba(110,190,255,.75)';
      ctx.beginPath(); ctx.ellipse(0, 4, 42, 18, sc.phase, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.65)';
      ctx.beginPath(); ctx.ellipse(-12, 0, 16, 6, sc.phase, 0, 7); ctx.fill();
      break;
    case 'haybale':
      ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.arc(0, -8, 27, 0, 7); ctx.fill();
      ctx.strokeStyle = '#b8942e'; ctx.lineWidth = 3;
      for (const r of [9, 17, 25]) { ctx.beginPath(); ctx.arc(0, -8, r, 0, 7); ctx.stroke(); }
      break;
    case 'signpost':
      ctx.fillStyle = '#5f3d1e'; ctx.fillRect(-3, -30, 6, 44);
      ctx.fillStyle = '#8a5a2b'; rr(-26, -44, 52, 17, 4); ctx.fill();
      text('🌱➜', 0, -35, 14, '#ffe9c8', 'center');
      break;
    case 'lantern': {
      ctx.fillStyle = '#4a3421'; ctx.fillRect(-3, -34, 6, 48);
      const glow = ctx.createRadialGradient(0, -44, 2, 0, -44, S.night ? 74 : 34);
      glow.addColorStop(0, 'rgba(255,214,110,.95)'); glow.addColorStop(1, 'rgba(255,214,110,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -44, S.night ? 74 : 34, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd66e'; rr(-11, -56, 22, 26, 7); ctx.fill();
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 2.5; rr(-11, -56, 22, 26, 7); ctx.stroke();
      break;
    }
    case 'flowers':
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + sc.phase, fx = Math.cos(a) * 20, fy = Math.sin(a) * 10;
        ctx.strokeStyle = '#2f7a3e'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(fx, fy + 8); ctx.lineTo(fx, fy - 4); ctx.stroke();
        ctx.fillStyle = ['#ff8fb5', '#ffd23f', '#ff6b6b', '#c9b8ff'][i % 4];
        for (let p = 0; p < 5; p++) {
          const pa = p / 5 * Math.PI * 2;
          ctx.beginPath(); ctx.arc(fx + Math.cos(pa) * 5, fy - 7 + Math.sin(pa) * 5, 4.4, 0, 7); ctx.fill();
        }
        ctx.fillStyle = '#fff3a6'; ctx.beginPath(); ctx.arc(fx, fy - 7, 3.4, 0, 7); ctx.fill();
      }
      break;
    case 'stump':
      ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.ellipse(0, 4, 27, 15, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#c99a5e'; ctx.beginPath(); ctx.ellipse(0, -2, 25, 13, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#a87c44'; ctx.lineWidth = 2.5;
      for (const r of [7, 13, 19]) { ctx.beginPath(); ctx.ellipse(0, -2, r, r * 0.52, 0, 0, 7); ctx.stroke(); }
      break;
    case 'beehive':
      ctx.fillStyle = '#5f3d1e'; ctx.fillRect(-4, -6, 8, 20);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 ? '#e8b23a' : '#f2c84e';
        ctx.beginPath(); ctx.ellipse(0, -16 - i * 11, 24 - i * 3.4, 10, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#3a2a12'; ctx.beginPath(); ctx.ellipse(0, -18, 6, 5, 0, 0, 7); ctx.fill();
      break;
    case 'fence':
      ctx.fillStyle = '#a87c44';
      for (let i = -2; i <= 2; i++) { rr(i * 22 - 5, -26, 10, 38, 3); ctx.fill(); }
      ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-58, -18, 116, 7); ctx.fillRect(-58, -2, 116, 7);
      break;
    case 'reeds':
      ctx.strokeStyle = '#2f7a4e'; ctx.lineWidth = 3.5;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath(); ctx.moveTo(i * 9, 12);
        ctx.quadraticCurveTo(i * 9 + sway * 220, -18, i * 11 + sway * 320, -42 - Math.abs(i) * -4);
        ctx.stroke();
        ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.ellipse(i * 11 + sway * 320, -46, 4, 10, 0, 0, 7); ctx.fill();
      }
      break;
  }
  ctx.restore();
}

function drawKart(k, now) {
  ctx.save(); ctx.translate(k.x, k.y);
  // Name plate for rivals near the camera, so overtakes have names.
  if (!k.isPlayer && Math.hypot(k.x - S.cam.x, k.y - S.cam.y) < 560) {
    ctx.fillStyle = 'rgba(20,40,24,.72)'; rr(-42, -62, 84, 21, 9); ctx.fill();
    text(k.name, 0, -51, 13.5, '#fff', 'center');
    text(ordinal(k.place), -58, -51, 15, '#ffe066', 'center');
  }
  ctx.rotate(k.ang);
  ctx.fillStyle = 'rgba(0,0,0,.30)';
  ctx.beginPath(); ctx.ellipse(2, 9, 34, 20, 0, 0, 7); ctx.fill();
  if (S.night) { // headlight cone
    const g = ctx.createLinearGradient(26, 0, 240, 0);
    g.addColorStop(0, 'rgba(255,240,180,.34)'); g.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(26, -8); ctx.lineTo(245, -72); ctx.lineTo(245, 72); ctx.lineTo(26, 8); ctx.closePath(); ctx.fill();
  }
  // Wheels with spinning spokes.
  for (const [wx, wy] of [[19, -21], [19, 21], [-19, -22], [-19, 22]]) {
    ctx.save(); ctx.translate(wx, wy);
    ctx.fillStyle = '#26262b'; rr(-11, -6.5, 22, 13, 5); ctx.fill();
    ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(k.wheel) * 7, Math.sin(k.wheel) * 4);
    ctx.lineTo(-Math.cos(k.wheel) * 7, -Math.sin(k.wheel) * 4);
    ctx.stroke();
    ctx.restore();
  }
  // Body: rounded nose, side pods, rear wing, seat.
  const body = ctx.createLinearGradient(-30, 0, 34, 0);
  body.addColorStop(0, k.def.trim); body.addColorStop(0.45, k.def.color); body.addColorStop(1, k.def.color);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(36, 0); ctx.quadraticCurveTo(34, -17, 12, -19);
  ctx.lineTo(-16, -20); ctx.quadraticCurveTo(-32, -18, -32, 0);
  ctx.quadraticCurveTo(-32, 18, -16, 20); ctx.lineTo(12, 19);
  ctx.quadraticCurveTo(34, 17, 36, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = k.def.trim;
  rr(-38, -24, 12, 48, 5); ctx.fill();                       // rear wing
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(16, 0, 13, 8.5, 0, 0, 7); ctx.fill(); // nose stripe
  text('🌱', 15, 1, 15, '#2f7a3e', 'center');
  ctx.fillStyle = '#33383f'; rr(-16, -13, 24, 26, 8); ctx.fill();    // seat
  // Driver: helmet with visor and a sprout on top.
  ctx.fillStyle = k.def.color;
  ctx.beginPath(); ctx.arc(-4, 0, 12.5, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#20303f';
  ctx.beginPath(); ctx.ellipse(3, 0, 7, 9.5, 0, -1.25, 1.25); ctx.fill();
  ctx.strokeStyle = '#2f7a3e'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-4, -11); ctx.quadraticCurveTo(-3, -19, -1, -22); ctx.stroke();
  ctx.fillStyle = '#57d977';
  ctx.beginPath(); ctx.ellipse(-7, -21, 6, 3.4, -0.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3, -23, 6, 3.4, 0.6, 0, 7); ctx.fill();
  // Steering wheel + arms.
  ctx.strokeStyle = '#26262b'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.ellipse(11, 0, 4.5, 9, 0, 0, 7); ctx.stroke();
  if (k.shield > 0) {
    ctx.strokeStyle = 'rgba(140,220,255,.9)'; ctx.lineWidth = 3.5;
    ctx.setLineDash([12, 8]); ctx.lineDashOffset = -now * 40;
    ctx.beginPath(); ctx.arc(0, 0, 46, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  if (k.chill > 0) text('❄', 0, -34, 26, '#bfe8ff', 'center');
  if (k.spin > 0) text('💫', 0, -36, 26, '#fff', 'center');
  ctx.restore();
  if (k.isPlayer) { // bouncing marker so you never lose yourself
    const bob = Math.sin(now * 5) * 4;
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(k.x - 13, k.y - 66 + bob); ctx.lineTo(k.x + 13, k.y - 66 + bob); ctx.lineTo(k.x, k.y - 46 + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#a34d12'; ctx.lineWidth = 2.5; ctx.stroke();
  }
}

// ---------- HUD -------------------------------------------------------------
function panel(x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = 'rgba(16,38,22,' + alpha + ')';
  rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(168,255,176,.45)'; ctx.lineWidth = 2; rr(x, y, w, h, 14); ctx.stroke();
}
function drawMinimap(x, y, w, h) {
  panel(x, y, w, h, 0.78);
  text(track.def.name, x + w / 2, y + 17, 14.5, '#c8f7a8', 'center');
  const sx = (w - 26) / 3400, sy = (h - 48) / 2300, s = Math.min(sx, sy);
  const ox = x + w / 2, oy = y + h / 2 + 13;
  ctx.beginPath();
  track.pts.forEach((p, i) => i === 0 ? ctx.moveTo(ox + p.x * s, oy + p.y * s) : ctx.lineTo(ox + p.x * s, oy + p.y * s));
  ctx.closePath();
  ctx.strokeStyle = '#f4e3b2'; ctx.lineWidth = 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = '#6d5a3a'; ctx.lineWidth = 3.5; ctx.stroke();
  for (const pad of S.pads) { // grown vines show on the map
    ctx.fillStyle = '#57d977';
    ctx.beginPath(); ctx.arc(ox + pad.x * s, oy + pad.y * s, 3.4, 0, 7); ctx.fill();
  }
  for (const k of S.karts) {
    ctx.fillStyle = k.isPlayer ? '#ffe066' : k.def.color;
    ctx.beginPath(); ctx.arc(ox + k.x * s, oy + k.y * s, k.isPlayer ? 6 : 4.2, 0, 7); ctx.fill();
    ctx.strokeStyle = '#17351f'; ctx.lineWidth = 1.6; ctx.stroke();
  }
}
function drawHUD(now) {
  const p = player(), m = mode();
  // Top-left: place + lap, big and readable.
  panel(16, 14, 252, 104);
  shadowText(ordinal(p.place), 70, 52, 50, '#ffe066');
  text('of ' + S.karts.length, 126, 62, 17, '#c8f7a8');
  const onFinalLap = clamp(p.lap, 1, m.laps) >= m.laps;
  text((onFinalLap ? '🏁 LAP ' : 'LAP ') + clamp(p.lap, 1, m.laps) + ' / ' + m.laps,
       34, 98, 24, onFinalLap ? '#ffe066' : '#fff');
  // Progress bar through the whole race.
  ctx.fillStyle = 'rgba(255,255,255,.18)'; rr(140, 90, 112, 12, 6); ctx.fill();
  ctx.fillStyle = '#57d977';
  rr(140, 90, 112 * clamp(p.progress / (m.laps * track.N), 0, 1), 12, 6); ctx.fill();

  // Leaderboard under it.
  const rows = (S.standings || S.karts).slice(0, 12);
  panel(16, 128, 252, 30 + rows.length * 25);
  text('🏆 STANDINGS', 32, 146, 15, '#ffe9a8');
  rows.forEach((k, i) => {
    const y = 172 + i * 25;
    if (k.isPlayer) { ctx.fillStyle = 'rgba(255,224,102,.22)'; rr(24, y - 11, 236, 22, 7); ctx.fill(); }
    text(String(i + 1), 40, y, 15, '#c8f7a8', 'center');
    ctx.fillStyle = k.def.color; ctx.beginPath(); ctx.arc(62, y, 7, 0, 7); ctx.fill();
    text(k.name, 78, y, 15, k.isPlayer ? '#ffe066' : '#fff');
    const gap = k.isPlayer ? '' : (k.progress > p.progress ? '+' : '') +
      ((k.progress - p.progress) / track.N * (track.len / 390)).toFixed(1) + 's';
    text(k.finished ? '🏁' : gap, 252, y, 13.5, '#bfe8c8', 'right');
  });

  drawMinimap(W - 286, 14, 270, 196);

  // Top-centre: race clock + lap times.
  panel(W / 2 - 150, 14, 300, 66);
  shadowText(fmtTime(S.time), W / 2, 38, 34, '#fff');
  text('lap ' + fmtTime(S.time - p.lapStart) + '   best ' + fmtTime(S.bestLap), W / 2, 66, 15, '#c8f7a8', 'center');

  // Bottom-left: item slot + seed pouch (the mechanic, always visible).
  panel(16, H - 138, 344, 122);
  ctx.fillStyle = p.item ? 'rgba(255,224,102,.25)' : 'rgba(255,255,255,.08)';
  rr(30, H - 124, 74, 74, 14); ctx.fill();
  ctx.strokeStyle = p.item ? '#ffe066' : 'rgba(255,255,255,.35)'; ctx.lineWidth = 3;
  rr(30, H - 124, 74, 74, 14); ctx.stroke();
  text(p.item ? p.item.icon : '·', 67, H - 88, 42, '#fff', 'center');
  text(p.item ? p.item.name : 'no item', 118, H - 110, 19, '#ffe9a8');
  text(p.item ? p.item.desc : 'drive through a 🌱 crate', 118, H - 86, 14.5, '#c8f7a8');
  text('[Space] use item · [E] sow seed', 118, H - 62, 13.5, 'rgba(255,255,255,.8)');
  // Seed pouch pips.
  text('🌱 seeds × ' + p.seeds + (p.seeds === 0 ? '  — grab a crate!' : p.seeds <= 2 ? '  — low!' : ''),
       30, H - 30, 17, p.seeds === 0 ? '#ffb0b0' : p.seeds <= 2 ? '#ffe066' : '#a8ffb0');
  for (let i = 0; i < Math.min(p.seeds, 10); i++) {
    ctx.fillStyle = '#57d977';
    ctx.beginPath(); ctx.ellipse(148 + i * 13, H - 30, 5, 3.4, -0.6, 0, 7); ctx.fill();
  }

  // Bottom-right: speedometer.
  panel(W - 216, H - 122, 200, 106);
  const kmh = Math.round(Math.abs(p.speed) * 0.36);
  shadowText(String(kmh), W - 140, H - 76, 52, p.boost > 0 ? '#7dff8a' : '#fff');
  text('km/h', W - 140, H - 38, 16, '#c8f7a8', 'center');
  if (p.boost > 0) text('🌿 BOOST!', W - 140, H - 108, 17, '#7dff8a', 'center');
  else if (p.offroad) text('🌾 off-road!', W - 140, H - 108, 16, '#ffb0b0', 'center');
  else if (p.shield > 0) text('🛡 shielded', W - 140, H - 108, 16, '#bfe8ff', 'center');

  if (S.bannerT > 0) shadowText(S.banner, W / 2, 168, 54, '#ffe066');
  if (S.messageT > 0) {
    ctx.font = '700 19px system-ui, sans-serif';
    const w = ctx.measureText(S.message).width + 44;
    panel(W / 2 - w / 2, H - 196, w, 42, 0.8);
    text(S.message, W / 2, H - 175, 19, '#fff', 'center');
  }
  if (S.screen === 'countdown') {
    const n = Math.ceil(S.countdown);
    shadowText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 - 90, 130, n > 0 ? '#fff' : '#7dff8a');
    panel(W / 2 - 330, H - 196, 660, 118, 0.82);
    text('🌱 SOW SEEDS BEHIND YOU — THEY SPROUT INTO VINE BOOST PADS', W / 2, H - 168, 19, '#a8ffb0', 'center');
    text('Anyone can ride a vine, so grow your line where rivals cannot steal it.', W / 2, H - 140, 16, '#fff', 'center');
    text('WASD / arrows drive · E sow · Space item · Shift drift · mouse hold steers', W / 2, H - 112, 15.5, '#ffe9a8', 'center');
  }
  if (S.paused) {
    ctx.fillStyle = 'rgba(10,26,14,.62)'; ctx.fillRect(0, 0, W, H);
    shadowText('⏸ PAUSED', W / 2, H / 2 - 30, 64, '#fff');
    text('P resume · R restart · M sound ' + (muted ? 'off' : 'on'), W / 2, H / 2 + 26, 20, '#c8f7a8', 'center');
  }
}

// ---------- menu & results ---------------------------------------------------
function drawMenu(now) {
  S.buttons = [];
  // Living backdrop: the selected track, slowly panning.
  if (!track || track.def !== TRACKS[S.trackIx] || track.modeId !== mode().id) {
    track = buildTrack(TRACKS[S.trackIx], mode());
    track.modeId = mode().id;
    S.night = !!(TRACKS[S.trackIx].night || mode().id === 'night');
    S.rain = mode().id === 'rainy';
    if (!S.karts.length) { S.karts = RACERS.map((d, i) => makeKart(d, i)); }
    S.standings = S.karts;
  }
  const t = now * 0.045;
  const focus = track.pts[Math.floor(t * 60) % track.N];
  S.cam.x = lerp(S.cam.x || focus.x, focus.x, 0.02);
  S.cam.y = lerp(S.cam.y || focus.y, focus.y, 0.02);
  S.cam.zoom = 0.62;
  drawWorld(now);
  ctx.fillStyle = 'rgba(12,34,18,.58)'; ctx.fillRect(0, 0, W, H);

  shadowText('🌱 SPROUT CIRCUIT GP', W / 2, 62, 62, '#ffe066');
  text('Sow seeds behind your kart — they sprout into vine boost pads anyone can ride.', W / 2, 104, 20, '#eaffea', 'center');
  text(CONTENT_UNITS + ' content units: 8 tracks · 12 racers · 10 items · 8 modes · 12 scenery kinds · 16 named bends', W / 2, 130, 15.5, '#c8f7a8', 'center');

  // Track cards with real mini-maps of each circuit's silhouette.
  text('1 · PICK A TRACK  (← → or click)', 52, 162, 17, '#ffe9a8');
  TRACKS.forEach((def, i) => {
    const x = 48 + (i % 4) * 202, y = 178 + Math.floor(i / 4) * 138, w = 190, h = 126;
    const sel = i === S.trackIx;
    ctx.fillStyle = sel ? 'rgba(255,224,102,.92)' : 'rgba(16,38,22,.85)';
    rr(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = sel ? '#fff' : 'rgba(168,255,176,.4)'; ctx.lineWidth = sel ? 4 : 2;
    rr(x, y, w, h, 14); ctx.stroke();
    const mini = (drawMenu._minis ||= TRACKS.map(d => buildTrack(d, MODES[0])))[i];
    ctx.beginPath();
    mini.pts.forEach((p, j) => j === 0 ? ctx.moveTo(x + w / 2 + p.x * 0.046, y + 40 + p.y * 0.046)
                                       : ctx.lineTo(x + w / 2 + p.x * 0.046, y + 40 + p.y * 0.046));
    ctx.closePath();
    ctx.strokeStyle = sel ? '#7a4a12' : def.edge; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.strokeStyle = sel ? '#a34d12' : def.road; ctx.lineWidth = 3; ctx.stroke();
    text(def.name, x + w / 2, y + 92, 16.5, sel ? '#4a2c08' : '#fff', 'center');
    text(def.place, x + w / 2, y + 111, 13, sel ? '#7a4a12' : '#c8f7a8', 'center');
    S.buttons.push({ x, y, w, h, fn: () => { S.trackIx = i; track = null; } });
  });

  // Mode list.
  const mx = 884, my = 178;
  text('2 · PICK A MODE  (↑ ↓)', mx, 162, 17, '#ffe9a8');
  MODES.forEach((m, i) => {
    const y = my + i * 34.5, sel = i === S.modeIx;
    ctx.fillStyle = sel ? 'rgba(255,224,102,.92)' : 'rgba(16,38,22,.85)';
    rr(mx, y, 348, 30, 9); ctx.fill();
    text(m.name, mx + 14, y + 15, 16.5, sel ? '#4a2c08' : '#fff');
    text(m.desc, mx + 334, y + 15, 13, sel ? '#7a4a12' : '#c8f7a8', 'right');
    S.buttons.push({ x: mx, y, w: 348, h: 30, fn: () => { S.modeIx = i; track = null; } });
  });

  // Racer roster strip.
  panel(48, 462, 784, 92, 0.85);
  text('🏁 THE GRID — 12 garden racers', 66, 482, 16, '#ffe9a8');
  RACERS.forEach((r, i) => {
    const x = 84 + i * 63, y = 518;
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
    ctx.strokeStyle = r.trim; ctx.lineWidth = 3.5; ctx.stroke();
    text('🌱', x, y + 1, 17, '#fff', 'center');
    text(r.name.replace(' (You)', ''), x, y + 30, 11.5, r === RACERS[0] ? '#ffe066' : '#eaffea', 'center');
  });
  panel(884, 462, 348, 92, 0.85);
  text('🎁 ITEM CRATES HOLD', 902, 482, 16, '#ffe9a8');
  text(ITEMS.map(i => i.icon).join('  '), 902, 514, 25, '#fff');
  text('Rain Cloud grows every seed at once!', 902, 540, 13.5, '#c8f7a8');

  // Start button + controls.
  const bx = W / 2 - 230, by = 574, bw = 460, bh = 66;
  const hover = mouse.x >= bx && mouse.x <= bx + bw && mouse.y >= by && mouse.y <= by + bh;
  const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
  grad.addColorStop(0, hover ? '#8dff9a' : '#57d977'); grad.addColorStop(1, '#2f9e4f');
  ctx.fillStyle = grad; rr(bx, by, bw, bh, 18); ctx.fill();
  ctx.strokeStyle = '#eaffea'; ctx.lineWidth = 3; rr(bx, by, bw, bh, 18); ctx.stroke();
  shadowText('🏁 START RACE  [Enter]', W / 2, by + bh / 2 + 1, 32, '#10351a');
  S.buttons.push({ x: bx, y: by, w: bw, h: bh, fn: startRace });
  text('WASD / arrows drive · E or right-click sow seed · Space item · Shift drift · hold mouse to steer · P pause · M mute',
    W / 2, 672, 16, '#eaffea', 'center');
  text(TRACKS[S.trackIx].blurb + ' · ' + mode().name + ': ' + mode().desc, W / 2, 698, 15, '#ffe9a8', 'center');
}

function drawResults(now) {
  ctx.fillStyle = 'rgba(12,34,18,.66)'; ctx.fillRect(0, 0, W, H);
  const place = S.results.findIndex(r => r.isPlayer) + 1;
  shadowText(place === 1 ? '🏆 YOU WIN THE ' + track.def.name.toUpperCase() + '!' :
    '🏁 FINISHED ' + ordinal(place).toUpperCase() + ' — ' + track.def.name, W / 2, 74, 46, place === 1 ? '#ffe066' : '#fff');
  const gapLine = place === 1 && S.results[1]
    ? ' · won by ' + (S.results[1].time - S.finishedAt).toFixed(1) + 's'
    : place > 1 && S.results[0]
      ? ' · ' + (S.finishedAt - S.results[0].time).toFixed(1) + 's behind ' + S.results[0].name : '';
  text(mode().name + ' · ' + mode().laps + ' laps · your time ' + fmtTime(S.finishedAt) + gapLine +
    ' · best lap ' + fmtTime(S.bestLap) + ' · vines still standing: ' + S.pads.length,
    W / 2, 112, 18, '#c8f7a8', 'center');
  panel(W / 2 - 360, 130, 720, 44 + S.results.length * 33, 0.88);
  text('POS', W / 2 - 322, 152, 15, '#ffe9a8');
  text('RACER', W / 2 - 252, 152, 15, '#ffe9a8');
  text('TIME', W / 2 + 120, 152, 15, '#ffe9a8', 'right');
  text('BEST LAP', W / 2 + 322, 152, 15, '#ffe9a8', 'right');
  S.results.forEach((r, i) => {
    const y = 182 + i * 33;
    if (r.isPlayer) { ctx.fillStyle = 'rgba(255,224,102,.25)'; rr(W / 2 - 344, y - 16, 688, 32, 9); ctx.fill(); }
    text(['🥇', '🥈', '🥉'][i] || String(i + 1), W / 2 - 316, y, 19, '#fff', 'center');
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(W / 2 - 272, y, 10, 0, 7); ctx.fill();
    text(r.name, W / 2 - 252, y, 19, r.isPlayer ? '#ffe066' : '#fff');
    text(fmtTime(r.time) + (r.projected ? ' *' : ''), W / 2 + 120, y, 18, '#eaffea', 'right');
    text(fmtTime(r.best), W / 2 + 322, y, 18, '#c8f7a8', 'right');
  });
  text('* projected from remaining distance when you crossed the line', W / 2, 182 + S.results.length * 33 + 2, 13.5, 'rgba(255,255,255,.75)', 'center');
  S.buttons = [];
  const bx = W / 2 - 330, by = H - 86;
  for (const [label, fn, dx] of [['↻ RACE AGAIN', startRace, 0], ['🌱 CHANGE TRACK / MODE', () => { S.screen = 'menu'; track = null; }, 350]]) {
    ctx.fillStyle = 'rgba(87,217,119,.92)'; rr(bx + dx, by, 310, 56, 15); ctx.fill();
    ctx.strokeStyle = '#eaffea'; ctx.lineWidth = 2.5; rr(bx + dx, by, 310, 56, 15); ctx.stroke();
    shadowText(label, bx + dx + 155, by + 29, 21, '#10351a');
    S.buttons.push({ x: bx + dx, y: by, w: 310, h: 56, fn });
  }
}

// ---------- main loop + screenshot/demo scenes -------------------------------
function render(now) {
  if (S.screen === 'menu') { drawMenu(now); return; }
  drawWorld(now);
  if (S.screen === 'results') drawResults(now);
  else drawHUD(now);
}
let last = performance.now();
function frame(tms) {
  const now = tms / 1000;
  let dt = Math.min(0.05, (tms - last) / 1000);
  last = tms;
  if (!SHOT) update(dt);
  render(now);
  requestAnimationFrame(frame);
}

// Screenshot scenes are real game states: grid = the countdown grid,
// race = 16 simulated seconds of autopilot racing (seeds sown, items used),
// finish = a full simulated race to the results board, menu = the menu.
function setupShot() {
  if (SHOT === 'menu') { S.screen = 'menu'; return; }
  startRace();
  if (SHOT === 'grid') { S.countdown = 2.4; update(0.001); return; }
  S.screen = 'race'; S.countdown = 0;
  const step = 1 / 60;
  if (SHOT === 'race') {
    for (let i = 0; i < 60 * 10.5 && S.screen === 'race'; i++) {
      if (i % 105 === 60) sowSeed(player());
      if (i % 420 === 300 && player().item) useItem(player());
      update(step);
    }
    banner('🌿 VINE BOOST LINE GROWN!', 99);
    message('E sow seed → sprouts into a boost vine anyone can ride · Space item · Shift drift', 99);
  } else if (SHOT === 'finish') {
    let guard = 0;
    while (S.screen === 'race' && guard++ < 60 * 240) {
      if (guard % 170 === 80) sowSeed(player());
      if (guard % 400 === 260 && player().item) useItem(player());
      update(step);
    }
  }
  updateFx(0.001);
}
if (SHOT) setupShot();
else if (DEMO) { startRace(); S.screen = 'race'; S.countdown = 0; }
window.__sprout = { S, startRace, sowSeed, useItem, update, get track() { return track; }, CONTENT_UNITS };
requestAnimationFrame(frame);
