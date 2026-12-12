// Blox Mayhem — game core. No dependencies. Runs in any browser and inside Capacitor.
// Native features (AdMob, in-app purchase, haptics) come from window.NativeBridge (see native.js).
'use strict';
(function () {
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const app = $('#app');
const cv = $('#cv');
const ctx = cv.getContext('2d', { alpha: false, desynchronized: true });
const bridge = () => window.NativeBridge || null;
const FONT = getComputedStyle(document.documentElement).getPropertyValue('--font') || 'system-ui, sans-serif';

/* ---------------- config ---------------- */
const CFG = {
  interstitialEveryGames: 2,     // show an interstitial every N finished games
  interstitialMinGapMs: 60000,   // never closer than 60s
  continueLimit: 1,
  removeAdsFallbackPrice: '€2.99',
};
const LINE_PTS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500];
const POWER_COST = { bomb: 150, rocket: 120, undo: 80, shuffle: 60 };
const POWER_NAME = { bomb: 'BOMB', rocket: 'ROCKET', undo: 'UNDO', shuffle: 'SHUFFLE' };

/* ---------------- storage ---------------- */
const KEY = 'bloxmayhem_v1';
function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
const save = Object.assign({
  best: 0, coins: 150, skin: 'jelly', owned: ['jelly'],
  power: { bomb: 1, rocket: 1, undo: 2, shuffle: 1 },
  level: 1, sound: true, music: true, musicVol: 0.6, sfxVol: 0.8, haptics: true, fps: false, noAds: false,
  games: 0, daily: {}, streak: { last: '', n: 0 }, tutorial: false, run: null,
}, load());
save.power = Object.assign({ bomb: 0, rocket: 0, undo: 0, shuffle: 0 }, save.power);
function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} cloudSchedule(); }

/* ---------------- cloud save (Google / Apple sign-in via NativeBridge.account) ---------------- */
const PROGRESS_KEYS = ['best', 'coins', 'owned', 'skin', 'power', 'level', 'games', 'daily', 'streak', 'noAds', 'tutorial'];
const progressOf = (o) => { const p = {}; for (const k of PROGRESS_KEYS) if (o[k] !== undefined) p[k] = o[k]; return p; };
let cloudTimer = 0, lastPushed = '';
const acct = () => { const b = window.NativeBridge; return b && b.account ? b.account : null; };
function cloudSchedule() {
  const a = acct(); if (!a || !a.user) return;
  const json = JSON.stringify(progressOf(save)); if (json === lastPushed) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => { a.save({ save: json, updatedAt: Date.now() }).then(() => { lastPushed = json; }).catch((e) => console.warn('cloud save', e)); }, 2500);
}
function mergeSaves(a, b) {
  const m = Object.assign({}, a);
  m.best = Math.max(a.best || 0, b.best || 0);
  m.coins = Math.max(a.coins || 0, b.coins || 0);
  m.level = Math.max(a.level || 1, b.level || 1);
  m.games = Math.max(a.games || 0, b.games || 0);
  m.noAds = !!(a.noAds || b.noAds);
  m.tutorial = !!(a.tutorial || b.tutorial);
  m.owned = [...new Set([...(a.owned || []), ...(b.owned || [])])];
  m.power = {}; for (const k of ['bomb', 'rocket', 'undo', 'shuffle']) m.power[k] = Math.max((a.power || {})[k] || 0, (b.power || {})[k] || 0);
  m.daily = Object.assign({}, b.daily || {}); for (const k in a.daily || {}) m.daily[k] = Math.max(a.daily[k], m.daily[k] || 0);
  m.streak = (b.streak && b.streak.n > ((a.streak && a.streak.n) || 0)) ? b.streak : a.streak;
  m.skin = a.skin || b.skin; if (!m.owned.includes(m.skin)) m.skin = 'jelly';
  return m;
}
async function cloudPull() {
  const a = acct(); if (!a || !a.user) return;
  try {
    const doc = await a.load();
    if (doc && doc.save) Object.assign(save, mergeSaves(progressOf(save), JSON.parse(doc.save)));
    lastPushed = ''; persist();
    if (typeof layout === 'function' && W) { layout(); refreshDom(); }
  } catch (e) { console.warn('cloud load', e); }
}

/* ---------------- utils ---------------- */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  outElastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
};
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hexRgb(h) { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
function rgbHex(r, g, b) { return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function mix(h1, h2, t) { const a = hexRgb(h1), b = hexRgb(h2); return rgbHex(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)); }
const shade = (h, a) => (a >= 0 ? mix(h, '#ffffff', a) : mix(h, '#000000', -a));
const rgba = (h, al) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${al})`; };
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function poly(g, pts, fill) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); g.fillStyle = fill; g.fill(); }
const fmt = (n) => Math.round(n).toLocaleString('en-US');
function todayKey(d = new Date()) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

/* ---------------- skins ---------------- */
const SKINS = {
  jelly:  { name: 'Jelly',      cost: 0,    style: 'bevel',  colors: ['#ff4d6d', '#ffb703', '#3ddc97', '#4cc9f0', '#7b6cff', '#ff7a00', '#f72585'], bg: ['#3b33a8', '#141845'], board: '#121636', slot: '#1d2350' },
  candy:  { name: 'Candy Pop',  cost: 300,  style: 'candy',  colors: ['#ff8fab', '#ffd166', '#7ee8b0', '#7ccbf0', '#c3a6ff', '#ffa98f', '#ff9de2'], bg: ['#8a3fb0', '#2d1b66'], board: '#25164a', slot: '#36255f' },
  neon:   { name: 'Neon Night', cost: 600,  style: 'neon',   colors: ['#ff2a6d', '#05d9e8', '#39ff14', '#ffe600', '#b026ff', '#ff6b00', '#00ffd5'], bg: ['#190d3d', '#03030c'], board: '#08081a', slot: '#12122c' },
  ice:    { name: 'Frost',      cost: 900,  style: 'ice',    colors: ['#8fe3ff', '#c9f6ff', '#6fc3f0', '#b5d8ff', '#93c4ff', '#d6f4ff', '#7fd8ea'], bg: ['#1f5c9e', '#081a38'], board: '#0b2244', slot: '#15345e' },
  lava:   { name: 'Lava Core',  cost: 1200, style: 'lava',   colors: ['#ff3d00', '#ff6d00', '#ff9100', '#ff1744', '#ffab00', '#ff5722', '#ffc400'], bg: ['#5e160a', '#140402'], board: '#1e0904', slot: '#30120a' },
  gold:   { name: 'Royal Gold', cost: 2000, style: 'gold',   colors: ['#ffd700', '#f2bf3a', '#e6b422', '#ffe17a', '#d4a017', '#f7d774', '#cfa62f'], bg: ['#3d2c0b', '#0f0a02'], board: '#1a1306', slot: '#2b200c' },
  galaxy: { name: 'Galaxy',     cost: 3000, style: 'galaxy', colors: ['#7b2ff7', '#f107a3', '#3a86ff', '#8338ec', '#06d6a0', '#ff006e', '#4361ee'], bg: ['#2c0b62', '#04020d'], board: '#0d0724', slot: '#19113d' },
};
const SKIN_ORDER = Object.keys(SKINS);
if (!SKINS[save.skin]) save.skin = 'jelly';
const GREY = '#5a6180';

function paintBlock(g, x, y, s, col, style, seed) {
  if (style === 'bevel' || style === 'gold' || style === 'lava') {
    const r = s * 0.12, b = s * 0.15;
    const edge = style === 'lava' ? mix(col, '#1a0500', 0.62) : col;
    g.save(); rr(g, x, y, s, s, r); g.clip();
    g.fillStyle = edge; g.fillRect(x, y, s, s);
    poly(g, [[x, y], [x + s, y], [x + s - b, y + b], [x + b, y + b]], shade(edge, 0.4));
    poly(g, [[x, y], [x + b, y + b], [x + b, y + s - b], [x, y + s]], shade(edge, 0.2));
    poly(g, [[x + s, y], [x + s, y + s], [x + s - b, y + s - b], [x + s - b, y + b]], shade(edge, -0.22));
    poly(g, [[x, y + s], [x + b, y + s - b], [x + s - b, y + s - b], [x + s, y + s]], shade(edge, -0.4));
    let gr;
    if (style === 'gold') {
      gr = g.createLinearGradient(x + b, y + b, x + s - b, y + s - b);
      gr.addColorStop(0, shade(col, 0.55)); gr.addColorStop(0.42, col); gr.addColorStop(0.55, shade(col, -0.18)); gr.addColorStop(1, shade(col, 0.25));
    } else if (style === 'lava') {
      gr = g.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 0.45);
      gr.addColorStop(0, '#fff3a0'); gr.addColorStop(0.35, shade(col, 0.15)); gr.addColorStop(1, mix(col, '#2a0700', 0.45));
    } else {
      gr = g.createLinearGradient(x, y + b, x, y + s - b);
      gr.addColorStop(0, shade(col, 0.14)); gr.addColorStop(1, shade(col, -0.08));
    }
    g.fillStyle = gr; g.fillRect(x + b, y + b, s - 2 * b, s - 2 * b);
    g.fillStyle = 'rgba(255,255,255,0.28)'; rr(g, x + b * 1.15, y + b * 1.15, s * 0.36, s * 0.11, s * 0.055); g.fill();
    if (style === 'gold') { star4(g, x + s * 0.72, y + s * 0.3, s * 0.12, 'rgba(255,255,255,0.9)'); }
    g.restore();
  } else if (style === 'candy') {
    const i = s * 0.04, w = s - 2 * i;
    rr(g, x + i, y + i, w, w, s * 0.32);
    const gr = g.createRadialGradient(x + s * 0.36, y + s * 0.3, s * 0.05, x + s / 2, y + s / 2, s * 0.7);
    gr.addColorStop(0, shade(col, 0.55)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.25));
    g.fillStyle = gr; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath(); g.ellipse(x + s * 0.33, y + s * 0.28, s * 0.13, s * 0.08, -0.6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + s * 0.55, y + s * 0.22, s * 0.035, 0, Math.PI * 2); g.fill();
  } else if (style === 'neon') {
    const i = s * 0.12, w = s - 2 * i;
    rr(g, x + i, y + i, w, w, s * 0.18);
    g.fillStyle = rgba(col, 0.18); g.fill();
    g.shadowColor = col; g.shadowBlur = s * 0.4; g.strokeStyle = col; g.lineWidth = s * 0.09; g.stroke(); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = shade(col, 0.7); g.lineWidth = s * 0.03; g.stroke();
  } else if (style === 'ice') {
    const r = s * 0.14;
    rr(g, x + 1, y + 1, s - 2, s - 2, r);
    const gr = g.createLinearGradient(x, y, x + s, y + s);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, rgba(col, 0.9)); gr.addColorStop(1, rgba(shade(col, -0.35), 0.95));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = s * 0.05; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = s * 0.04;
    g.beginPath(); g.moveTo(x + s * 0.2, y + s * 0.55); g.lineTo(x + s * 0.55, y + s * 0.2); g.moveTo(x + s * 0.35, y + s * 0.75); g.lineTo(x + s * 0.75, y + s * 0.35); g.stroke();
    star4(g, x + s * 0.74, y + s * 0.26, s * 0.13, '#fff');
  } else if (style === 'galaxy') {
    const r = s * 0.14;
    rr(g, x + 1, y + 1, s - 2, s - 2, r);
    const gr = g.createRadialGradient(x + s * 0.4, y + s * 0.35, 0, x + s / 2, y + s / 2, s * 0.75);
    gr.addColorStop(0, shade(col, 0.45)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.6));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = s * 0.04; g.stroke();
    const rnd = mulberry32(seed * 131 + 7);
    for (let k = 0; k < 7; k++) { g.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.6})`; g.beginPath(); g.arc(x + s * (0.15 + rnd() * 0.7), y + s * (0.15 + rnd() * 0.7), s * (0.012 + rnd() * 0.03), 0, Math.PI * 2); g.fill(); }
    star4(g, x + s * 0.7, y + s * 0.3, s * 0.1, '#fff');
  }
}
function star4(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x, y, x + r, y); g.quadraticCurveTo(x, y, x, y + r); g.quadraticCurveTo(x, y, x - r, y); g.quadraticCurveTo(x, y, x, y - r); g.fill(); }

const spriteCache = new Map();
function sprite(ci, sizeCss, skinKey) {
  skinKey = skinKey || save.skin;
  const px = Math.max(4, Math.round(sizeCss * dpr));
  const key = skinKey + '|' + ci + '|' + px;
  let sp = spriteCache.get(key);
  if (sp) return sp;
  const sk = SKINS[skinKey];
  const grey = ci === 7;
  const style = grey ? 'bevel' : sk.style;
  const col = grey ? GREY : sk.colors[ci];
  const pad = style === 'neon' ? Math.ceil(px * 0.3) : 0;
  const c = document.createElement('canvas'); c.width = c.height = px + pad * 2;
  paintBlock(c.getContext('2d'), pad, pad, px, col, style, ci);
  sp = { c, pad: pad / dpr, s: sizeCss };
  if (spriteCache.size > 300) spriteCache.clear();
  spriteCache.set(key, sp);
  return sp;
}
// draws block with top-left (x,y), size s (css px), scaled around its center
function block(ci, x, y, s, scale = 1, alpha = 1, skinKey) {
  const sp = sprite(ci, s, skinKey);
  const full = (s + sp.pad * 2) * scale;
  const cx = x + s / 2, cy = y + s / 2;
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.drawImage(sp.c, cx - full / 2, cy - full / 2, full, full);
  if (alpha !== 1) ctx.globalAlpha = 1;
}
function drawGem(x, y, s, a = 1) {
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(x, y - s / 2, x, y + s / 2);
  g.addColorStop(0, '#e9fdff'); g.addColorStop(0.5, '#4be3ff'); g.addColorStop(1, '#1d7cff');
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.5); ctx.lineTo(x - s * 0.5, y - s * 0.1); ctx.lineTo(x - s * 0.28, y - s * 0.42); ctx.lineTo(x + s * 0.28, y - s * 0.42); ctx.lineTo(x + s * 0.5, y - s * 0.1); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.08); ctx.strokeStyle = '#06315e'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(x - s * 0.22, y - s * 0.3); ctx.lineTo(x - s * 0.05, y - s * 0.3); ctx.lineTo(x - s * 0.2, y - s * 0.08); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
}

/* ---------------- shapes ---------------- */
const BASE = [
  ['1', 1.4], ['11', 3], ['111', 3], ['1111', 2.2], ['11111', 1.4],
  ['11/11', 2.6], ['111/111/111', 1.0], ['111/111', 1.5],
  ['11/10', 3], ['100/111', 2.3], ['001/111', 2.3], ['111/100/100', 1.6],
  ['111/010', 2.2], ['110/011', 1.3], ['011/110', 1.3],
];
function parseShape(s) { const out = []; s.split('/').forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '1') out.push([r, c]); })); return out; }
function normShape(cells) { const mr = Math.min(...cells.map((x) => x[0])), mc = Math.min(...cells.map((x) => x[1])); return cells.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); }
const rotShape = (cells) => normShape(cells.map(([r, c]) => [c, -r]));
const SHAPES = [];
for (const [str, w] of BASE) {
  let cur = normShape(parseShape(str)); const seen = new Set(); const vars = [];
  for (let i = 0; i < 4; i++) { const k = JSON.stringify(cur); if (!seen.has(k)) { seen.add(k); vars.push(cur); } cur = rotShape(cur); }
  for (const v of vars) SHAPES.push({ id: SHAPES.length, cells: v, n: v.length, h: Math.max(...v.map((x) => x[0])) + 1, w: Math.max(...v.map((x) => x[1])) + 1, weight: w / vars.length });
}
const SHAPE_TOTAL = SHAPES.reduce((a, s) => a + s.weight, 0);

/* ---------------- audio (synthesized, no files) ---------------- */
const sfx = (() => {
  let ac = null, master = null, noiseBuf = null;
  function ensure() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0.7 * save.sfxVol; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(f, d, type = 'sine', v = 0.3, f2 = null, delay = 0) {
    if (!save.sound || !ensure()) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + d + 0.03);
  }
  function noise(d, v = 0.2, freq = 1200, delay = 0) {
    if (!save.sound || !ensure()) return;
    const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + d + 0.02);
  }
  // ---- background music (looped, seamless via Web Audio; <audio> fallback) ----
  const MUSIC_URL = 'music.mp3';
  let musicBuf = null, musicSrc = null, musicGain = null, musicLoading = false, musicEl = null, duckLevel = 1;
  const musicTarget = () => (save.music ? save.musicVol * 0.7 * duckLevel : 0);
  function applyMusic() {
    if (musicGain && ac) musicGain.gain.setTargetAtTime(musicTarget(), ac.currentTime, 0.12);
    if (musicEl) musicEl.volume = clamp(musicTarget(), 0, 1);
  }
  function trimPoints(buf) {
    const d = buf.getChannelData(0); let a = 0, b = d.length - 1;
    while (a < d.length && Math.abs(d[a]) < 0.0015) a++;
    while (b > a && Math.abs(d[b]) < 0.0015) b--;
    return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
  }
  function fallbackEl() {
    if (!musicEl) { musicEl = new Audio(MUSIC_URL); musicEl.loop = true; }
    musicEl.volume = clamp(musicTarget(), 0, 1); musicEl.play().catch(() => {});
  }
  async function musicStart() {
    if (!save.music || !ensure()) return;
    if (musicSrc || (musicEl && !musicEl.paused)) { applyMusic(); return; }
    if (musicLoading) return;
    if (!musicBuf) {
      musicLoading = true;
      try { const r = await fetch(MUSIC_URL); if (!r.ok) throw 0; musicBuf = await ac.decodeAudioData(await r.arrayBuffer()); }
      catch (e) { musicLoading = false; fallbackEl(); return; }
      musicLoading = false;
    }
    if (!save.music || musicSrc) return;
    if (!musicGain) { musicGain = ac.createGain(); musicGain.gain.value = 0; musicGain.connect(ac.destination); }
    const src = ac.createBufferSource(); const [a, b] = trimPoints(musicBuf);
    src.buffer = musicBuf; src.loop = true; src.loopStart = a; src.loopEnd = b; src.connect(musicGain); src.start(0, a);
    musicSrc = src; applyMusic();
  }
  function musicStop() {
    if (musicSrc) { const s2 = musicSrc; musicSrc = null; musicGain.gain.setTargetAtTime(0, ac.currentTime, 0.08); setTimeout(() => { try { s2.stop(); } catch (e) {} }, 400); }
    if (musicEl) musicEl.pause();
  }
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1568, 1760];
  return {
    unlock() { ensure(); musicStart(); },
    musicOn() { musicStart(); applyMusic(); },
    musicOff: musicStop,
    musicVolume() { applyMusic(); },
    sfxVolume() { if (master) master.gain.value = 0.7 * save.sfxVol; },
    duck(level) { duckLevel = level; applyMusic(); },
    suspend() { if (ac) ac.suspend(); if (musicEl) musicEl.pause(); },
    resume() { if (ac) ac.resume(); if (musicEl && save.music) musicEl.play().catch(() => {}); },
    pick() { tone(560, 0.07, 'sine', 0.14, 820); },
    place() { tone(190, 0.12, 'triangle', 0.38, 85); noise(0.05, 0.1, 2600); },
    bad() { tone(160, 0.12, 'square', 0.06, 120); },
    clear(L, combo) { const k = Math.min(combo, 5); for (let i = 0; i < Math.min(3 + L, 7); i++) tone(scale[Math.min(i + k, 9)], 0.24, 'triangle', 0.2, null, i * 0.045); noise(0.3, 0.12, 900); if (L >= 3) tone(98, 0.5, 'sine', 0.35, 50); },
    boom() { noise(0.55, 0.45, 220); tone(95, 0.45, 'sine', 0.45, 38); },
    zap() { tone(1400, 0.35, 'sawtooth', 0.08, 180); noise(0.3, 0.15, 3200); },
    over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.25, null, i * 0.14)); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.22, 'triangle', 0.25, null, i * 0.08)); },
    click() { tone(880, 0.045, 'square', 0.05); },
    coin() { tone(988, 0.08, 'square', 0.07); tone(1319, 0.14, 'square', 0.07, null, 0.07); },
    whoosh() { noise(0.3, 0.18, 3000); },
  };
})();
function haptic(kind) {
  if (!save.haptics) return;
  const b = bridge();
  if (b && b.haptic) { b.haptic(kind); return; }
  if (navigator.vibrate) { try { navigator.vibrate({ light: 8, medium: 18, heavy: 35, error: [30, 40, 60], success: [15, 30, 15] }[kind] || 10); } catch (e) {} }
}

/* ---------------- layout ---------------- */
let W = 0, H = 0, dpr = 1, cell = 40, bs = 320, bx = 0, by = 0, trayY = 0, trayH = 0, boardPad = 6;
let safeTop = 0, safeBot = 0, boardBg = null, bgGrad = null;
function bannerOn() { return !save.noAds; }
function layout() {
  W = window.innerWidth; H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const probe = getComputedStyle($('#safeProbe'));
  safeTop = parseFloat(probe.paddingTop) || 0; safeBot = parseFloat(probe.paddingBottom) || 0;
  app.classList.toggle('banner', bannerOn() && !(bridge() && bridge().isNative));
  const bannerH = bannerOn() ? 58 : 0;
  const top = safeTop + 128;
  const bottom = safeBot + bannerH + 76;
  const avail = H - top - bottom;
  cell = Math.floor(Math.min((W - 18) / 8, avail / 10.6, 64));
  bs = cell * 8; bx = Math.round((W - bs) / 2);
  const used = cell * 10.6;
  by = Math.round(top + Math.max(0, (avail - used) * 0.35));
  trayY = by + bs + cell * 0.3; trayH = cell * 2.3;
  $('#powerbar').style.top = Math.round(trayY + trayH + 4) + 'px';
  bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  const sk = SKINS[save.skin]; bgGrad.addColorStop(0, sk.bg[0]); bgGrad.addColorStop(1, sk.bg[1]);
  buildBoardBg(); spriteCache.clear();
}
function buildBoardBg() {
  const sk = SKINS[save.skin]; boardPad = Math.round(cell * 0.16);
  const w = bs + boardPad * 2; const c = document.createElement('canvas');
  c.width = c.height = Math.round(w * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr);
  rr(g, 0, 0, w, w, cell * 0.32); g.fillStyle = sk.board; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.09)'; g.lineWidth = 2; g.stroke();
  for (let r = 0; r < 8; r++) for (let c2 = 0; c2 < 8; c2++) {
    rr(g, boardPad + c2 * cell + cell * 0.05, boardPad + r * cell + cell * 0.05, cell * 0.9, cell * 0.9, cell * 0.14);
    g.fillStyle = sk.slot; g.fill();
  }
  boardBg = c;
}

/* ---------------- game state ---------------- */
let mode = 'menu';            // menu | play | dying | over | win | pause
let gameType = 'classic';     // classic | adventure | daily
let grid = new Int8Array(64).fill(-1), gems = new Uint8Array(64), popT = new Float64Array(64);
let tray = [null, null, null], trayFits = [true, true, true], traySpawnT = 0;
let score = 0, shownScore = 0, combo = 0, maxCombo = 0, movesSinceClear = 0;
let rng = Math.random, undoSnap = null, continuesUsed = 0, goal = null, armed = null, level = 1;
let drag = null, returning = [null, null, null];
let particles = [], floaters = [], banners = [], clearFx = [], ambient = [], rain = [];
let shake = 0, deathT = 0, lastInter = 0, dailyKey = 0, earned = 0, doubled = false;

const idx = (r, c) => r * 8 + c;
function canPlace(shape, r, c, g = grid) {
  for (const [dr, dc] of shape.cells) { const R = r + dr, C = c + dc; if (R < 0 || C < 0 || R > 7 || C > 7 || g[R * 8 + C] !== -1) return false; }
  return true;
}
function fitsAnywhere(shape, g = grid) { for (let r = 0; r <= 8 - shape.h; r++) for (let c = 0; c <= 8 - shape.w; c++) if (canPlace(shape, r, c, g)) return true; return false; }
function fullLines(g) {
  const rows = [], cols = [];
  for (let r = 0; r < 8; r++) { let f = true; for (let c = 0; c < 8; c++) if (g[r * 8 + c] < 0) { f = false; break; } if (f) rows.push(r); }
  for (let c = 0; c < 8; c++) { let f = true; for (let r = 0; r < 8; r++) if (g[r * 8 + c] < 0) { f = false; break; } if (f) cols.push(c); }
  return { rows, cols };
}
const tmp = new Int8Array(64);
function linesIf(shape, r, c) { tmp.set(grid); for (const [dr, dc] of shape.cells) tmp[(r + dr) * 8 + c + dc] = 1; return fullLines(tmp); }
function canClearSomewhere(shape) {
  for (let r = 0; r <= 8 - shape.h; r++) for (let c = 0; c <= 8 - shape.w; c++) if (canPlace(shape, r, c)) { const l = linesIf(shape, r, c); if (l.rows.length + l.cols.length) return true; }
  return false;
}
function randomShape() { let x = rng() * SHAPE_TOTAL; for (const s of SHAPES) { x -= s.weight; if (x <= 0) return s; } return SHAPES[0]; }
function genTray() {
  const fill = grid.reduce((a, v) => a + (v >= 0), 0) / 64;
  for (let attempt = 0; attempt < 40; attempt++) {
    const colors = [0, 1, 2, 3, 4, 5, 6].sort(() => rng() - 0.5);
    const set = [];
    for (let i = 0; i < 3; i++) {
      let s = randomShape();
      if (fill > 0.3 && rng() < 0.45) for (let k = 0; k < 14; k++) { const cand = randomShape(); if (canClearSomewhere(cand)) { s = cand; break; } }
      set.push({ shape: s, color: colors[i] });
    }
    if (set.some((p) => fitsAnywhere(p.shape)) || attempt === 39) { tray = set; break; }
  }
  traySpawnT = performance.now(); returning = [null, null, null];
  updateTrayFits();
}
function updateTrayFits() { trayFits = tray.map((p) => !p || fitsAnywhere(p.shape)); }
function filledCount() { let n = 0; for (let i = 0; i < 64; i++) if (grid[i] >= 0) n++; return n; }

function resetBoard() {
  grid.fill(-1); gems.fill(0); popT.fill(0);
  score = 0; shownScore = 0; combo = 0; maxCombo = 0; movesSinceClear = 0;
  undoSnap = null; continuesUsed = 0; armed = null; drag = null; earned = 0; doubled = false;
  particles = []; floaters = []; banners = []; clearFx = [];
}
function seedBlocks(r, count, gemCount) {
  let placed = 0, guard = 0;
  while (placed < count && guard++ < 2000) {
    const i = Math.floor(r() * 64); if (grid[i] >= 0) continue;
    grid[i] = Math.floor(r() * 7);
    const l = fullLines(grid); if (l.rows.length + l.cols.length) { grid[i] = -1; continue; }
    placed++;
  }
  const filled = []; for (let i = 0; i < 64; i++) if (grid[i] >= 0) filled.push(i);
  for (let k = 0; k < gemCount && filled.length; k++) { const j = Math.floor(r() * filled.length); gems[filled.splice(j, 1)[0]] = 1; }
}

function startGame(type, opts = {}) {
  gameType = type; resetBoard();
  if (type === 'classic') {
    rng = Math.random; goal = null;
    const run = save.run;
    if (opts.resume && run) {
      grid.set(run.grid); score = shownScore = run.score; combo = run.combo; movesSinceClear = run.ms; maxCombo = run.maxCombo || 0;
      tray = run.tray.map((t) => (t ? { shape: SHAPES[t.s], color: t.c } : null));
      if (tray.every((x) => !x)) genTray(); else { traySpawnT = performance.now(); updateTrayFits(); }
    } else genTray();
  } else if (type === 'adventure') {
    level = save.level; rng = mulberry32(level * 7919 + 13);
    const r = mulberry32(level * 9301 + 49297);
    const isGems = level % 2 === 1;
    const need = isGems ? Math.min(3 + Math.floor(level / 2), 16) : 800 + level * 350;
    seedBlocks(r, Math.min(8 + Math.floor(level * 1.6), 30), isGems ? need : 0);
    goal = isGems ? { type: 'gems', need, got: 0 } : { type: 'score', need };
    genTray();
  } else if (type === 'daily') {
    dailyKey = todayKey(); rng = mulberry32(dailyKey);
    seedBlocks(mulberry32(dailyKey * 3 + 1), 12, 0); goal = null; genTray();
  }
  const t = performance.now(); for (let i = 0; i < 64; i++) if (grid[i] >= 0) popT[i] = t + (i >> 3) * 25;
  mode = 'play'; showScreen(null); app.classList.remove('in-menu'); refreshDom(); saveRun(); sfx.duck(1);
  sfx.whoosh();
}

function snapshot() { return { grid: grid.slice(), gems: gems.slice(), tray: tray.slice(), score, combo, movesSinceClear, goalGot: goal && goal.got }; }
function restore(s) {
  grid.set(s.grid); gems.set(s.gems); tray = s.tray.slice(); score = s.score; combo = s.combo; movesSinceClear = s.movesSinceClear;
  if (goal && goal.type === 'gems') goal.got = s.goalGot; clearFx = []; returning = [null, null, null]; traySpawnT = performance.now() - 1000; updateTrayFits();
}
function saveRun() {
  if (gameType !== 'classic' || mode !== 'play') return;
  save.run = { grid: Array.from(grid), tray: tray.map((p) => (p ? { s: p.shape.id, c: p.color } : null)), score, combo, ms: movesSinceClear, maxCombo };
  persist();
}
function clearRun() { if (gameType === 'classic') { save.run = null; persist(); } }

/* ---------------- placing & clearing ---------------- */
const cellX = (c) => bx + c * cell, cellY = (r) => by + r * cell;
function placePiece(slot, r, c) {
  const p = tray[slot]; if (!p) return;
  undoSnap = snapshot();
  const t = performance.now(); let sr = 0, sc = 0;
  for (const [dr, dc] of p.shape.cells) { const i = idx(r + dr, c + dc); grid[i] = p.color; popT[i] = t; sr += r + dr; sc += c + dc; }
  tray[slot] = null; returning[slot] = null;
  const n = p.shape.n, cr = sr / n, cc = sc / n;
  score += n;
  sfx.place(); haptic('light');
  for (const [dr, dc] of p.shape.cells) burst(cellX(c + dc) + cell / 2, cellY(r + dr) + cell / 2, 3, p.color, 0.5);
  const { rows, cols } = fullLines(grid);
  const L = rows.length + cols.length;
  if (L > 0) {
    combo++; maxCombo = Math.max(maxCombo, combo); movesSinceClear = 0;
    const set = new Set();
    rows.forEach((R) => { for (let k = 0; k < 8; k++) set.add(R * 8 + k); });
    cols.forEach((C) => { for (let k = 0; k < 8; k++) set.add(k * 8 + C); });
    let gemGot = 0;
    for (const i of set) {
      const R = i >> 3, C = i & 7, d = Math.hypot(R - cr, C - cc);
      clearFx.push({ i, ci: grid[i], t0: t + d * 30, started: false, gem: gems[i] });
      if (gems[i]) gemGot++;
      grid[i] = -1; gems[i] = 0;
    }
    const mult = Math.min(combo, 12);
    const pts = Math.round(LINE_PTS[Math.min(L, 8)] * mult);
    score += pts;
    const px = cellX(cc) + cell / 2, py = cellY(cr) + cell / 2;
    floater('+' + fmt(pts), px, py, 34 + Math.min(L, 4) * 4, '#fff');
    const words = ['', 'GOOD!', 'GREAT!', 'AMAZING!', 'UNREAL!', 'MAYHEM!!!'];
    const word = words[Math.min(L, 5)];
    banner(L === 1 && combo < 2 ? '' : word, combo >= 2 ? 'COMBO x' + combo : '', L, combo);
    shake = Math.min(22, 3 + L * 3 + combo * 1.2);
    sfx.clear(L, combo); haptic(L >= 3 ? 'heavy' : 'medium');
    if (filledCount() === 0) { const bonus = 1500 * Math.max(1, combo); score += bonus; setTimeout(() => { banner('PERFECT!', 'BOARD CLEAR +' + fmt(bonus), 5, 0); confetti(80); sfx.win(); }, 380); }
    if (gemGot && goal && goal.type === 'gems') goal.got = Math.min(goal.need, goal.got + gemGot);
    if (combo > 0 && combo % 5 === 0) grantPower();
  } else {
    movesSinceClear++; if (movesSinceClear >= 3) combo = 0;
  }
  if (tray.every((x) => !x)) genTray(); else updateTrayFits();
  if (!save.tutorial) { save.tutorial = true; persist(); }
  afterMove();
}
function afterMove() {
  if (goal) {
    const done = goal.type === 'gems' ? goal.got >= goal.need : score >= goal.need;
    if (done) { levelComplete(); return; }
  }
  checkGameOver();
  saveRun(); refreshDom();
}
function checkGameOver() {
  const rem = tray.filter(Boolean);
  if (rem.length && !rem.some((p) => fitsAnywhere(p.shape))) {
    mode = 'dying'; deathT = performance.now(); drag = null; armed = null; refreshDom();
    sfx.over(); sfx.duck(0.35); haptic('error'); banner('NO SPACE!', '', 2, 0);
    clearRun();
    setTimeout(showGameOver, 1300);
  }
}
function clearCells(list, ox, oy, perCell) {
  const t = performance.now(); let n = 0, gemGot = 0;
  for (const i of list) {
    if (grid[i] < 0) continue;
    const d = Math.hypot((i & 7) - ox, (i >> 3) - oy);
    clearFx.push({ i, ci: grid[i], t0: t + d * 40, started: false, gem: gems[i] });
    if (gems[i]) gemGot++;
    grid[i] = -1; gems[i] = 0; n++;
  }
  score += n * perCell;
  if (gemGot && goal && goal.type === 'gems') goal.got = Math.min(goal.need, goal.got + gemGot);
  return n;
}

/* ---------------- power-ups ---------------- */
function grantPower() {
  const keys = Object.keys(POWER_COST); const k = keys[Math.floor(Math.random() * keys.length)];
  save.power[k]++; persist(); refreshDom(); toast('ON FIRE! +1 ' + POWER_NAME[k]); sfx.coin();
}
function usePower(k) {
  if (mode !== 'play') return;
  sfx.click();
  if (save.power[k] <= 0) { askMorePower(k); return; }
  if (k === 'bomb' || k === 'rocket') { armed = armed === k ? null : k; refreshDom(); return; }
  if (k === 'undo') {
    if (!undoSnap) { toast('Nothing to undo'); return; }
    restore(undoSnap); undoSnap = null; save.power.undo--; persist(); sfx.whoosh(); haptic('medium'); saveRun(); refreshDom(); return;
  }
  if (k === 'shuffle') {
    genTray(); save.power.shuffle--; persist(); sfx.whoosh(); haptic('medium'); undoSnap = null; refreshDom(); saveRun(); return;
  }
}
function applyArmed(r, c) {
  const k = armed; armed = null;
  const list = [];
  if (k === 'bomb') { for (let R = r - 1; R <= r + 1; R++) for (let C = c - 1; C <= c + 1; C++) if (R >= 0 && C >= 0 && R < 8 && C < 8) list.push(idx(R, C)); }
  else { for (let k2 = 0; k2 < 8; k2++) { list.push(idx(r, k2)); if (k2 !== r) list.push(idx(k2, c)); } }
  const n = clearCells(list, c, r, 10);
  const x = cellX(c) + cell / 2, y = cellY(r) + cell / 2;
  if (k === 'bomb') { sfx.boom(); shake = 20; ring(x, y, '#ffb03c'); burst(x, y, 40, 1, 2.2); }
  else { sfx.zap(); shake = 12; for (let k2 = 0; k2 < 8; k2++) { burst(cellX(k2) + cell / 2, y, 4, 3, 1.3); burst(x, cellY(k2) + cell / 2, 4, 3, 1.3); } }
  haptic('heavy');
  if (n) floater('+' + n * 10, x, y, 32, '#fff');
  save.power[k]--; persist(); undoSnap = null;
  updateTrayFits(); afterMove();
}
function askMorePower(k) {
  ask('OUT OF ' + POWER_NAME[k] + 'S', 'Get more to keep the mayhem going!', [
    { label: 'WATCH AD  +1', cls: 'green ad', fn: async () => { closeModal(); if (await rewardedAd()) { save.power[k]++; persist(); refreshDom(); toast('+1 ' + POWER_NAME[k]); sfx.coin(); } } },
    { label: 'BUY  ' + POWER_COST[k] + ' COINS', cls: 'gold', fn: () => { if (spend(POWER_COST[k])) { save.power[k]++; persist(); refreshDom(); closeModal(); toast('+1 ' + POWER_NAME[k]); } } },
  ]);
}
function spend(n) { if (save.coins < n) { toast('Not enough coins'); sfx.bad(); return false; } save.coins -= n; persist(); sfx.coin(); refreshDom(); return true; }

/* ---------------- effects ---------------- */
function burst(x, y, n, ci, power = 1) {
  const col = ci === 7 ? GREY : SKINS[save.skin].colors[ci];
  for (let k = 0; k < n && particles.length < 700; k++) {
    const a = Math.random() * Math.PI * 2, v = (80 + Math.random() * 260) * power;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * power, life: 0, max: 0.5 + Math.random() * 0.5, s: (3 + Math.random() * cell * 0.16) * (0.6 + power * 0.4), col, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, g: 900, k: Math.random() < 0.3 ? 'c' : 'r' });
  }
}
function ring(x, y, col) { particles.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.45, s: cell * 0.5, col, k: 'ring', g: 0, rot: 0, vr: 0 }); }
function confetti(n) {
  const cols = ['#ff4d6d', '#ffd23f', '#3ddc97', '#4cc9f0', '#b06cff', '#ff8a00'];
  for (let k = 0; k < n && particles.length < 900; k++) particles.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.3, vx: (Math.random() - 0.5) * 80, vy: 80 + Math.random() * 200, life: 0, max: 3 + Math.random() * 1.5, s: 6 + Math.random() * 6, col: cols[k % cols.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, g: 60, k: 'conf' });
}
function floater(text, x, y, size, col) { floaters.push({ text, x, y, size, col, t0: performance.now() }); }
function banner(text, sub, power, cmb) { if (!text && !sub) return; banners = [{ text, sub, power, t0: performance.now() }]; }
function initAmbient() { ambient = []; for (let k = 0; k < 18; k++) ambient.push({ x: Math.random(), y: Math.random(), s: 6 + Math.random() * 26, v: 0.006 + Math.random() * 0.02, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.6, a: 0.03 + Math.random() * 0.06 }); }
function initRain() { rain = []; for (let k = 0; k < 22; k++) rain.push(newDrop(true)); }
function newDrop(anyY) { const sizes = [26, 36, 48]; return { x: Math.random() * W, y: anyY ? Math.random() * H : -60, v: 40 + Math.random() * 90, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 1.5, ci: Math.floor(Math.random() * 7), s: sizes[Math.floor(Math.random() * 3)], a: 0.35 + Math.random() * 0.4 }; }

/* ---------------- input ---------------- */
function slotCenter(i) { return { x: bx + bs * (i * 2 + 1) / 6, y: trayY + trayH / 2 }; }
function trayScaleFor(p) { return Math.min(0.64, (bs / 3 * 0.94) / (p.shape.w * cell), (trayH * 0.9) / (p.shape.h * cell)); }
function liftFor(e) { return e.pointerType === 'mouse' ? cell * 0.6 : cell * 1.5; }
function pieceTopLeft(d) { const p = tray[d.slot]; return { x: d.x - (p.shape.w * cell) / 2, y: d.y - d.lift - p.shape.h * cell }; }
function computePreview() {
  const p = tray[drag.slot]; const tl = pieceTopLeft(drag);
  const gx = (tl.x - bx) / cell, gy = (tl.y - by) / cell;
  const cands = [[Math.round(gy), Math.round(gx)], [Math.floor(gy), Math.floor(gx)], [Math.floor(gy), Math.ceil(gx)], [Math.ceil(gy), Math.floor(gx)], [Math.ceil(gy), Math.ceil(gx)]];
  let best = null;
  for (const [r, c] of cands) { const d = Math.hypot(r - gy, c - gx); if (d < 0.75 && canPlace(p.shape, r, c) && (!best || d < best.d)) best = { r, c, d }; }
  if (!best) { drag.preview = null; return; }
  const l = linesIf(p.shape, best.r, best.c);
  const prev = drag.preview;
  drag.preview = { r: best.r, c: best.c, rows: l.rows, cols: l.cols };
  if (!prev || prev.r !== best.r || prev.c !== best.c) { if (l.rows.length + l.cols.length) haptic('light'); }
}
function boardCellAt(x, y) { const c = Math.floor((x - bx) / cell), r = Math.floor((y - by) / cell); return r >= 0 && c >= 0 && r < 8 && c < 8 ? { r, c } : null; }
cv.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (mode !== 'play' || drag) return;
  const x = e.clientX, y = e.clientY;
  if (armed) {
    const bc = boardCellAt(x, y);
    if (bc) applyArmed(bc.r, bc.c); else { armed = null; refreshDom(); }
    return;
  }
  if (y < trayY - cell * 0.4 || y > trayY + trayH + cell * 0.3) return;
  const slot = clamp(Math.floor((x - bx) / (bs / 3)), 0, 2);
  if (!tray[slot]) return;
  drag = { slot, x, y, t0: performance.now(), lift: liftFor(e), id: e.pointerId, preview: null, ts: trayScaleFor(tray[slot]) };
  returning[slot] = null;
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  computePreview(); sfx.pick(); haptic('light');
});
cv.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.x = e.clientX; drag.y = e.clientY; computePreview();
}, { passive: true });
function endDrag(e) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  const d = drag; drag = null;
  if (d.preview && mode === 'play') { placePiece(d.slot, d.preview.r, d.preview.c); return; }
  const tl = pieceTopLeft(d); const p = tray[d.slot];
  returning[d.slot] = { x: tl.x + (p.shape.w * cell) / 2, y: tl.y + (p.shape.h * cell) / 2, t0: performance.now(), ts: d.ts };
  sfx.bad();
}
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

/* ---------------- update & render ---------------- */
let last = performance.now(), fpsT = 0, fpsN = 0, fpsVal = 0;
function update(dt, t) {
  for (const a of ambient) { a.y -= a.v * dt; a.rot += a.vr * dt; if (a.y < -0.1) { a.y = 1.1; a.x = Math.random(); } }
  if (mode === 'menu') for (let k = 0; k < rain.length; k++) { const d = rain[k]; d.y += d.v * dt; d.rot += d.vr * dt; if (d.y > H + 60) rain[k] = newDrop(false); }
  for (let k = particles.length - 1; k >= 0; k--) {
    const p = particles[k]; p.life += dt;
    if (p.life >= p.max) { particles[k] = particles[particles.length - 1]; particles.pop(); continue; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    if (p.k === 'conf') p.vx += Math.sin(t / 300 + p.rot) * 30 * dt;
  }
  for (const f of clearFx) if (!f.started && t >= f.t0) {
    f.started = true; const x = cellX(f.i & 7) + cell / 2, y = cellY(f.i >> 3) + cell / 2;
    burst(x, y, 7, f.ci, 1);
    if (f.gem) floater('+1', x, y - cell * 0.6, 24, '#4be3ff');
  }
  clearFx = clearFx.filter((f) => t - f.t0 < 420);
  floaters = floaters.filter((f) => t - f.t0 < 1000);
  banners = banners.filter((b) => t - b.t0 < 1400);
  shownScore += (score - shownScore) * Math.min(1, dt * 10); if (Math.abs(score - shownScore) < 0.5) shownScore = score;
  shake = Math.max(0, shake - dt * 60);
}
function text(str, x, y, size, fill, stroke, align = 'center', weight = 900, sw = 0.22) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = size * sw; ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = fill; ctx.fillText(str, x, y);
}
function render(t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, W, H);
  for (const a of ambient) { ctx.save(); ctx.translate(a.x * W, a.y * H); ctx.rotate(a.rot); ctx.fillStyle = `rgba(255,255,255,${a.a})`; rr(ctx, -a.s / 2, -a.s / 2, a.s, a.s, a.s * 0.2); ctx.fill(); ctx.restore(); }
  if (mode === 'menu') {
    for (const d of rain) { ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot); ctx.globalAlpha = d.a; const sp = sprite(d.ci, d.s); ctx.drawImage(sp.c, -d.s / 2 - sp.pad, -d.s / 2 - sp.pad, d.s + sp.pad * 2, d.s + sp.pad * 2); ctx.restore(); }
    ctx.globalAlpha = 1; drawParticles(); drawFps(); return;
  }
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.save(); ctx.translate(sx, sy);
  // board
  ctx.drawImage(boardBg, bx - boardPad, by - boardPad, bs + boardPad * 2, bs + boardPad * 2);
  if (armed) { const pulse = 0.5 + 0.5 * Math.sin(t / 120); ctx.lineWidth = 4; ctx.strokeStyle = armed === 'bomb' ? `rgba(255,90,60,${0.4 + pulse * 0.6})` : `rgba(33,199,255,${0.4 + pulse * 0.6})`; rr(ctx, bx - boardPad, by - boardPad, bs + boardPad * 2, bs + boardPad * 2, cell * 0.32); ctx.stroke(); }
  const pv = drag && drag.preview; const dp = drag ? tray[drag.slot] : null;
  const hl = new Uint8Array(64);
  if (pv) { pv.rows.forEach((R) => { for (let k = 0; k < 8; k++) hl[R * 8 + k] = 1; }); pv.cols.forEach((C) => { for (let k = 0; k < 8; k++) hl[k * 8 + C] = 1; }); }
  const ins = cell * 0.03, bsz = cell - ins * 2;
  for (let i = 0; i < 64; i++) {
    const v = grid[i]; if (v < 0) continue;
    const r = i >> 3, c = i & 7; let ci = v, sc = 1;
    const pt = (t - popT[i]) / 220;
    if (pt < 0) continue;
    if (pt < 1) sc = 0.6 + 0.4 * E.outBack(pt);
    if (mode === 'dying' || mode === 'over') { if (t - deathT > r * 70) ci = 7; }
    if (hl[i]) { ci = dp.color; sc *= 1 + 0.04 * Math.sin(t / 90); }
    block(ci, cellX(c) + ins, cellY(r) + ins, bsz, sc);
    if (gems[i]) drawGem(cellX(c) + cell / 2, cellY(r) + cell / 2 + Math.sin(t / 300 + i) * 1.5, cell * 0.5);
  }
  if (pv) {
    for (const [dr, dc] of dp.shape.cells) block(dp.color, cellX(pv.c + dc) + ins, cellY(pv.r + dr) + ins, bsz, 1, hl[idx(pv.r + dr, pv.c + dc)] ? 0.9 : 0.4);
    if (pv.rows.length + pv.cols.length) {
      ctx.globalAlpha = 0.18 + 0.12 * Math.sin(t / 90); ctx.fillStyle = '#fff';
      for (let i = 0; i < 64; i++) if (hl[i]) { rr(ctx, cellX(i & 7) + ins, cellY(i >> 3) + ins, bsz, bsz, cell * 0.12); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }
  for (const f of clearFx) {
    const x = cellX(f.i & 7) + ins, y = cellY(f.i >> 3) + ins;
    if (t < f.t0) { block(f.ci, x, y, bsz); if (f.gem) drawGem(x + bsz / 2, y + bsz / 2, cell * 0.5); continue; }
    const p = (t - f.t0) / 380; if (p >= 1) continue;
    const sc = p < 0.25 ? 1 + 0.25 * (p / 0.25) : 1.25 * (1 - E.outCubic((p - 0.25) / 0.75));
    block(f.ci, x, y, bsz, sc, 1);
    ctx.globalAlpha = Math.max(0, 0.85 - p * 1.6); ctx.fillStyle = '#fff'; const s2 = bsz * sc; rr(ctx, x + bsz / 2 - s2 / 2, y + bsz / 2 - s2 / 2, s2, s2, cell * 0.12); ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.restore();
  // tray
  for (let i = 0; i < 3; i++) {
    const p = tray[i]; if (!p || (drag && drag.slot === i)) continue;
    const ctr = slotCenter(i); const ts = trayScaleFor(p); const ps = cell * ts;
    let cx = ctr.x, cy = ctr.y, scl = 1, alpha = trayFits[i] ? 1 : 0.35, sz = ps;
    const sp = clamp((t - traySpawnT - i * 70) / 380, 0, 1);
    cy += (1 - E.outBack(sp)) * cell * 2.2; if (sp < 1) alpha *= sp;
    const rt = returning[i];
    if (rt) { const q = E.outCubic(clamp((t - rt.t0) / 200, 0, 1)); cx = lerp(rt.x, ctr.x, q); cy = lerp(rt.y, ctr.y, q); sz = cell * lerp(1, ts, q); if (q >= 1) returning[i] = null; }
    drawPiece(p, cx, cy, sz, scl, alpha);
  }
  if (drag) {
    const p = tray[drag.slot]; const q = E.outCubic(clamp((t - drag.t0) / 110, 0, 1));
    const sz = cell * lerp(drag.ts, 1, q);
    const cx = drag.x, cy = drag.y - lerp(0, drag.lift, q) - (p.shape.h * sz) / 2;
    drawPiece(p, cx, cy, sz, 1, drag.preview ? 1 : 0.92);
  }
  if (mode === 'play' && !save.tutorial && !drag) drawTutorial(t);
  drawParticles();
  // floaters
  for (const f of floaters) {
    const p = (t - f.t0) / 1000; const sc = p < 0.15 ? E.outBack(p / 0.15) : 1;
    ctx.globalAlpha = p > 0.6 ? 1 - (p - 0.6) / 0.4 : 1;
    text(f.text, f.x, f.y - p * cell * 1.6, f.size * sc, f.col, 'rgba(0,0,0,0.55)');
    ctx.globalAlpha = 1;
  }
  // banners
  for (const b of banners) {
    const p = (t - b.t0) / 1400; const cx = bx + bs / 2, cy = by + bs * 0.42;
    const sc = p < 0.3 ? E.outElastic(p / 0.3) : 1; const a = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1;
    ctx.globalAlpha = a;
    if (b.text) {
      const size = Math.min(W * 0.14, 46 + b.power * 6) * sc;
      ctx.font = `900 ${size}px ${FONT}`;
      const g = ctx.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
      g.addColorStop(0, '#fff8c4'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#ff7a00');
      text(b.text, cx, cy - p * 20, size, g, '#4a1600');
    }
    if (b.sub) text(b.sub, cx, cy + (b.text ? 50 : 0) - p * 20, 26 * sc, '#7cf5ff', '#032a4a');
    ctx.globalAlpha = 1;
  }
  drawHud(t);
  drawFps();
}
function drawPiece(p, cx, cy, sz, scl, alpha) {
  const w = p.shape.w * sz, h = p.shape.h * sz; const x0 = cx - w / 2, y0 = cy - h / 2; const ins = sz * 0.03;
  for (const [r, c] of p.shape.cells) block(p.color, x0 + c * sz + ins, y0 + r * sz + ins, sz - ins * 2, scl, alpha);
}
function drawParticles() {
  for (const p of particles) {
    const a = 1 - p.life / p.max; ctx.globalAlpha = p.k === 'conf' ? Math.min(1, a * 3) : a;
    if (p.k === 'ring') { ctx.strokeStyle = p.col; ctx.lineWidth = 6 * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.s + (1 - a) * cell * 3, 0, Math.PI * 2); ctx.stroke(); continue; }
    ctx.fillStyle = p.col;
    if (p.k === 'c') { ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 0.4, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.s / 2, -p.s / (p.k === 'conf' ? 4 : 2), p.s, p.k === 'conf' ? p.s / 2 : p.s); ctx.restore(); }
  }
  ctx.globalAlpha = 1;
}
function drawHud(t) {
  const top = safeTop;
  // best
  ctx.fillStyle = '#ffd23f'; const cwx = W / 2 - 46, cwy = top + 26;
  ctx.beginPath(); ctx.moveTo(cwx - 9, cwy + 6); ctx.lineTo(cwx - 9, cwy - 5); ctx.lineTo(cwx - 4, cwy); ctx.lineTo(cwx, cwy - 8); ctx.lineTo(cwx + 4, cwy); ctx.lineTo(cwx + 9, cwy - 5); ctx.lineTo(cwx + 9, cwy + 6); ctx.closePath(); ctx.fill();
  const bestNow = gameType === 'daily' ? (save.daily[dailyKey] || 0) : save.best;
  text(fmt(Math.max(bestNow, gameType === 'adventure' ? 0 : score)), cwx + 16, cwy + 1, 18, '#ffd23f', null, 'left');
  // score
  const pulse = Math.abs(score - shownScore) > 1 ? 1.06 : 1;
  text(fmt(shownScore), W / 2, top + 70, 48 * pulse, '#fff', 'rgba(0,0,0,0.25)', 'center', 900, 0.1);
  // sub line
  const yL = by - boardPad - 18;
  if (combo >= 1 && mode === 'play') {
    const fl = 0.85 + 0.15 * Math.sin(t / 110);
    text('COMBO x' + combo, bx, yL, 17 * fl, '#ff9a3c', 'rgba(0,0,0,0.4)', 'left');
    for (let k = 0; k < 3; k++) { ctx.fillStyle = k < 3 - movesSinceClear ? '#ff9a3c' : 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.arc(bx + 118 + k * 12, yL, 4, 0, Math.PI * 2); ctx.fill(); }
  }
  if (gameType === 'adventure' && goal) {
    const right = bx + bs; const label = goal.type === 'gems' ? goal.got + '/' + goal.need : fmt(Math.min(score, goal.need)) + '/' + fmt(goal.need);
    const prog = goal.type === 'gems' ? goal.got / goal.need : Math.min(1, score / goal.need);
    text('LV ' + level, W / 2, top + 108, 15, 'rgba(255,255,255,0.75)');
    ctx.font = `900 17px ${FONT}`; if (goal.type === 'gems') drawGem(right - ctx.measureText(label).width - 16, yL, 18);
    text(label, right, yL, 17, '#7cf5ff', 'rgba(0,0,0,0.4)', 'right');
    const bw = 120; ctx.fillStyle = 'rgba(255,255,255,0.15)'; rr(ctx, W / 2 - bw / 2, top + 96, bw, 5, 3); ctx.fill();
    ctx.fillStyle = '#3ddc97'; rr(ctx, W / 2 - bw / 2, top + 96, Math.max(5, bw * prog), 5, 3); ctx.fill();
  } else if (gameType === 'daily') {
    text('DAILY · ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase(), W / 2, top + 104, 14, 'rgba(255,255,255,0.7)');
  }
  if (armed) text('TAP A CELL', W / 2, yL, 18, armed === 'bomb' ? '#ff7a5c' : '#21c7ff', 'rgba(0,0,0,0.5)');
}
function drawTutorial(t) {
  const i = tray.findIndex((p, k) => p && trayFits[k]); if (i < 0) return;
  const from = slotCenter(i), to = { x: bx + bs / 2, y: by + bs / 2 };
  const p = (t % 1800) / 1800; const q = E.outCubic(clamp(p / 0.7, 0, 1));
  const x = lerp(from.x, to.x, q), y = lerp(from.y, to.y, q);
  ctx.globalAlpha = p > 0.85 ? (1 - p) / 0.15 : 1;
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(x, y + 14, 16, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y + 14, 24 + 6 * Math.sin(t / 150), 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  text('DRAG A BLOCK ONTO THE BOARD', W / 2, by - boardPad - 18, 14, 'rgba(255,255,255,0.8)');
}
function drawFps() { if (save.fps) text(fpsVal + ' FPS', 10, H - safeBot - 12 - (bannerOn() ? 58 : 0), 13, fpsVal >= 100 ? '#3ddc97' : fpsVal >= 55 ? '#ffd23f' : '#ff4d6d', 'rgba(0,0,0,0.6)', 'left'); }
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  fpsN++; if (t - fpsT >= 500) { fpsVal = Math.round(fpsN * 1000 / (t - fpsT)); fpsN = 0; fpsT = t; }
  update(dt, t); render(t);
  requestAnimationFrame(frame);
}

/* ---------------- DOM / screens ---------------- */
function showScreen(id) {
  $$('.screen').forEach((s) => { if (s.id !== 'adOverlay') s.classList.toggle('show', s.id === id); });
}
let modalReturn = null;
function openModal(id) { modalReturn = $$('.screen.show').map((s) => s.id).filter((x) => x !== 'adOverlay' && x !== id); $$('.screen.show').forEach((s) => { if (s.id !== 'adOverlay' && s.id !== 'menu') s.classList.remove('show'); }); $('#' + id).classList.add('show'); }
function closeModal() { $$('.modal.show').forEach((s) => s.classList.remove('show')); if (modalReturn) modalReturn.forEach((id) => $('#' + id).classList.add('show')); modalReturn = null; }
let toastTimer = 0;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1700); }
function ask(title, body, buttons) {
  $('#askTitle').textContent = title; $('#askText').textContent = body; const box = $('#askBtns'); box.innerHTML = '';
  for (const b of buttons) { const el = document.createElement('button'); el.className = 'btn mid ' + b.cls; el.textContent = b.label; el.onclick = () => { sfx.click(); b.fn(); }; box.appendChild(el); }
  openModal('ask');
}
function refreshDom() {
  $('#coinTxt').textContent = fmt(save.coins);
  for (const el of $$('.pw')) { const k = el.dataset.pw; const n = save.power[k]; const b = el.querySelector('b'); b.textContent = n > 0 ? n : '+'; b.classList.toggle('zero', n <= 0); el.classList.toggle('armed', armed === k); }
  $('#menuBest').textContent = fmt(save.best);
  $('#lvlTxt').textContent = 'LEVEL ' + save.level;
  const dk = todayKey(); $('#dailyTxt').textContent = (save.daily[dk] ? 'BEST ' + fmt(save.daily[dk]) : 'NEW TODAY') + (save.streak.n > 1 ? ' · ' + save.streak.n + ' DAY STREAK' : '');
  $('#playLbl').textContent = save.run ? 'CONTINUE' : 'PLAY';
  $('#btnNoAds').hidden = save.noAds;
  const a = acct(); const user = a && a.user; const isIos = window.NativeBridge && window.NativeBridge.platform === 'ios';
  $('#btnApple').hidden = !!user || !(isIos || !window.NativeBridge);
  $('#btnGoogle').hidden = !!user;
  $('#btnSignOut').hidden = !user; $('#btnDelete').hidden = !user;
  $('#acctInfo').textContent = user ? 'Signed in' + (user.displayName ? ' as ' + user.displayName : user.email ? ' as ' + user.email : '') + '. Your progress is saved to the cloud.' : 'Sign in to keep your progress if you change phone or reinstall the game.';
  $('#setSound').checked = save.sound; $('#setMusic').checked = save.music; $('#volMusic').value = Math.round(save.musicVol * 100); $('#volSfx').value = Math.round(save.sfxVol * 100); $('#setHaptics').checked = save.haptics; $('#setFps').checked = save.fps;
}
function goMenu() {
  mode = 'menu'; sfx.duck(1); app.classList.add('in-menu'); showScreen('menu'); initRain(); refreshDom(); particles = [];
}
function showGameOver() {
  if (mode !== 'dying') return;
  mode = 'over';
  save.games++;
  let title = 'NO SPACE!', bestLine = '', isBest = false;
  if (gameType === 'classic') { if (score > save.best) { save.best = score; isBest = true; } bestLine = isBest ? 'NEW BEST!' : 'BEST ' + fmt(save.best); earned = Math.floor(score / 40); }
  else if (gameType === 'daily') {
    const prev = save.daily[dailyKey] || 0; if (score > prev) { save.daily[dailyKey] = score; isBest = true; }
    const y = todayKey(new Date(Date.now() - 864e5));
    if (save.streak.last !== dailyKey) { save.streak.n = save.streak.last === y ? save.streak.n + 1 : 1; save.streak.last = dailyKey; }
    bestLine = isBest ? 'NEW DAILY BEST!' : 'TODAY BEST ' + fmt(save.daily[dailyKey]); earned = Math.floor(score / 30);
    const keys = Object.keys(save.daily).sort(); while (keys.length > 30) delete save.daily[keys.shift()];
  } else { title = 'LEVEL FAILED'; bestLine = 'LEVEL ' + level; earned = 10; }
  save.coins += earned; persist();
  $('#overTitle').textContent = title; $('#overScore').textContent = fmt(score);
  const ob = $('#overBest'); ob.textContent = bestLine; ob.classList.toggle('newbest', isBest);
  $('#overCoins').textContent = fmt(earned);
  $('#btnContinue').hidden = continuesUsed >= CFG.continueLimit;
  $('#btnDouble').hidden = earned <= 0;
  showScreen('over'); refreshDom();
  if (isBest) { confetti(70); sfx.win(); }
}
function levelComplete() {
  mode = 'win'; drag = null; armed = null; confetti(120); sfx.win(); haptic('success');
  banner('LEVEL CLEAR!', '', 4, 0);
  const reward = 40 + level * 6; save.coins += reward; save.level = level + 1; persist();
  const stars = maxCombo >= 4 ? 3 : maxCombo >= 2 ? 2 : 1;
  setTimeout(() => {
    $('#winTitle').textContent = 'LEVEL ' + level + ' CLEAR!'; $('#winCoins').textContent = reward;
    $$('.stars i').forEach((s, k) => s.classList.toggle('on', k < stars));
    showScreen('win'); refreshDom();
  }, 1200);
}
async function continueGame() {
  if (!(await rewardedAd())) return;
  continuesUsed++;
  const list = []; for (let k = 0; k < 8; k++) { list.push(idx(3, k), idx(4, k)); if (k !== 3 && k !== 4) list.push(idx(k, 3), idx(k, 4)); }
  mode = 'play'; showScreen(null); sfx.duck(1);
  clearCells(list, 3.5, 3.5, 0);
  for (const i of popT.keys()) if (grid[i] >= 0) popT[i] = 0;
  sfx.boom(); shake = 16; genTray(); refreshDom(); saveRun();
}
async function maybeInterstitial() {
  if (save.noAds) return;
  const now = Date.now();
  if (save.games >= 2 && save.games % CFG.interstitialEveryGames === 0 && now - lastInter > CFG.interstitialMinGapMs) { lastInter = now; await interstitialAd(); }
}

/* ---------------- ads & purchases ---------------- */
function demoAd(kind) {
  return new Promise((res) => {
    const el = $('#adOverlay'); const cnt = $('#adCount'); const btn = $('#adClose');
    $('#adTitle').textContent = kind === 'rewarded' ? 'Rewarded ad' : 'Interstitial ad';
    let n = kind === 'rewarded' ? 5 : 3; cnt.textContent = n; btn.hidden = true; el.classList.add('show');
    const iv = setInterval(() => { n--; cnt.textContent = n > 0 ? n : '✓'; if (n <= 0) { clearInterval(iv); btn.hidden = false; } }, 1000);
    btn.onclick = () => { el.classList.remove('show'); res(true); };
  });
}
async function rewardedAd() { sfx.duck(0); try { return await rewardedAdRaw(); } finally { sfx.duck(mode === 'play' ? 1 : 0.35); } }
async function interstitialAd() { sfx.duck(0); try { return await interstitialAdRaw(); } finally { sfx.duck(1); } }
async function rewardedAdRaw() {
  const b = bridge();
  if (b && b.isNative) { const ok = await b.showRewarded(); if (!ok) toast('Ad not available, try again'); return ok; }
  return demoAd('rewarded');
}
async function interstitialAdRaw() { const b = bridge(); if (b && b.isNative) return b.showInterstitial(); return demoAd('inter'); }
function setNoAds() {
  if (save.noAds) return;
  save.noAds = true; persist(); const b = bridge(); if (b && b.hideBanner) b.hideBanner();
  layout(); refreshDom(); toast('ADS REMOVED. THANK YOU!'); confetti(80); sfx.win();
}
function buyNoAds() {
  const b = bridge(); const price = (b && b.getPrice && b.getPrice()) || CFG.removeAdsFallbackPrice;
  ask('REMOVE ADS', 'No more banners or ads between games. Rewarded ads stay optional for bonuses.', [
    { label: 'BUY  ' + price, cls: 'gold', fn: async () => {
      closeModal();
      if (b && b.isNative) { const ok = await b.buyRemoveAds(); if (ok) setNoAds(); }
      else setNoAds(); // demo
    } },
    { label: 'RESTORE PURCHASES', cls: 'grey', fn: () => { closeModal(); restorePurchases(); } },
  ]);
}
async function restorePurchases() {
  const b = bridge();
  if (b && b.isNative) { const ok = await b.restore(); if (ok) setNoAds(); else toast('No purchases found'); }
  else toast('Restore works in the app');
}

async function signIn(provider) {
  const a = acct();
  if (!a) { toast('Sign-in works in the app'); return; }
  try { await a.signIn(provider); await cloudPull(); refreshDom(); toast('Signed in! Progress is safe'); sfx.coin(); }
  catch (e) { console.warn('sign in', e); toast('Sign-in cancelled'); }
}

/* ---------------- shop ---------------- */
let shopTab = 'skins';
function renderShop() {
  const box = $('#shopList'); box.innerHTML = '';
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === shopTab));
  if (shopTab === 'skins') {
    for (const k of SKIN_ORDER) {
      const sk = SKINS[k]; const owned = save.owned.includes(k); const eq = save.skin === k;
      const it = document.createElement('div'); it.className = 'item' + (eq ? ' eq' : '');
      const c = document.createElement('canvas'); c.width = 240; c.height = 120; const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 120); gr.addColorStop(0, sk.bg[0]); gr.addColorStop(1, sk.bg[1]); g.fillStyle = gr; g.fillRect(0, 0, 240, 120);
      const pad = sk.style === 'neon' ? 10 : 0;
      [[0, 0, 0], [1, 0, 1], [2, 1, 1], [3, 1, 2], [4, 0, 3], [5, 1, 3]].forEach(([ci, r, cc]) => paintBlock(g, 30 + cc * 46 + pad / 2, 14 + r * 46 + pad / 2, 44 - pad, sk.colors[ci], sk.style, ci));
      it.appendChild(c);
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = sk.name; it.appendChild(nm);
      const btn = document.createElement('button'); btn.className = 'btn ' + (eq ? 'grey' : owned ? 'green' : 'gold');
      btn.textContent = eq ? 'EQUIPPED' : owned ? 'EQUIP' : fmt(sk.cost);
      if (!owned) { const co = document.createElement('span'); co.className = 'coin'; btn.prepend(co); }
      btn.onclick = () => {
        if (eq) return;
        if (!owned) { if (!spend(sk.cost)) return; save.owned.push(k); }
        save.skin = k; persist(); layout(); renderShop(); sfx.coin(); toast(sk.name + ' equipped!');
      };
      it.appendChild(btn); box.appendChild(it);
    }
  } else {
    for (const k of Object.keys(POWER_COST)) {
      const it = document.createElement('div'); it.className = 'item';
      const icon = $(`.pw[data-pw="${k}"] svg`).cloneNode(true); icon.style.color = $(`.pw[data-pw="${k}"]`).style.getPropertyValue('--c'); it.appendChild(icon);
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = POWER_NAME[k]; it.appendChild(nm);
      const own = document.createElement('div'); own.className = 'own'; own.textContent = 'YOU HAVE ' + save.power[k]; it.appendChild(own);
      const btn = document.createElement('button'); btn.className = 'btn gold'; btn.textContent = fmt(POWER_COST[k]);
      const co = document.createElement('span'); co.className = 'coin'; btn.prepend(co);
      btn.onclick = () => { if (spend(POWER_COST[k])) { save.power[k]++; persist(); renderShop(); refreshDom(); } };
      it.appendChild(btn); box.appendChild(it);
    }
  }
}

/* ---------------- actions ---------------- */
const actions = {
  classic: () => startGame('classic', { resume: !!save.run }),
  adventure: () => startGame('adventure'),
  daily: () => startGame('daily'),
  pause: () => { if (mode === 'play') { mode = 'pause'; drag = null; showScreen('pause'); } },
  resume: () => { mode = 'play'; showScreen(null); },
  restart: async () => { if (mode === 'pause' && gameType === 'classic') clearRun(); showScreen(null); await maybeInterstitial(); if (gameType === 'classic') save.run = null; startGame(gameType); },
  home: async () => { const wasOver = mode === 'over'; if (mode === 'pause') saveRun(); showScreen(null); if (wasOver) await maybeInterstitial(); goMenu(); },
  nextLevel: async () => { showScreen(null); save.games++; await maybeInterstitial(); startGame('adventure'); },
  continue: () => continueGame(),
  double: async () => { if (doubled) return; if (await rewardedAd()) { doubled = true; save.coins += earned; persist(); $('#overCoins').textContent = fmt(earned * 2); $('#btnDouble').hidden = true; refreshDom(); sfx.coin(); } },
  shop: () => { if (mode === 'play') { mode = 'pause'; } renderShop(); openModal('shop'); },
  settings: () => { refreshDom(); openModal('settings'); },
  noads: () => buyNoAds(),
  restore: () => restorePurchases(),
  freeCoins: async () => { if (await rewardedAd()) { save.coins += 100; persist(); refreshDom(); renderShop(); toast('+100 COINS'); sfx.coin(); } },
  signApple: () => signIn('apple'),
  signGoogle: () => signIn('google'),
  signOut: async () => { const a = acct(); if (!a) return; try { await a.signOut(); } catch (e) {} refreshDom(); toast('Signed out. Progress stays on this phone.'); },
  deleteAcct: () => ask('DELETE ACCOUNT?', 'Your account and cloud save will be deleted. Progress on this phone stays.', [
    { label: 'DELETE', cls: 'red', fn: async () => { closeModal(); const a = acct(); if (!a) return;
      try { await a.deleteAccount(); toast('Account deleted'); } catch (e) { toast('Please sign in again, then delete'); }
      refreshDom(); } },
    { label: 'CANCEL', cls: 'grey', fn: () => closeModal() },
  ]),
  closeModal: () => { closeModal(); if (mode === 'pause' && !$('#pause').classList.contains('show')) mode = 'play'; },
};
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]'); if (a && actions[a.dataset.act]) { sfx.unlock(); sfx.click(); actions[a.dataset.act](); return; }
  const pw = e.target.closest('.pw'); if (pw) { usePower(pw.dataset.pw); return; }
  const tab = e.target.closest('[data-tab]'); if (tab) { shopTab = tab.dataset.tab; renderShop(); sfx.click(); }
});
$('#setSound').onchange = (e) => { save.sound = e.target.checked; persist(); if (save.sound) sfx.click(); };
$('#setMusic').onchange = (e) => { save.music = e.target.checked; persist(); if (save.music) sfx.musicOn(); else sfx.musicOff(); };
$('#volMusic').oninput = (e) => { save.musicVol = e.target.value / 100; if (!save.music && save.musicVol > 0) { save.music = true; $('#setMusic').checked = true; sfx.musicOn(); } sfx.musicVolume(); };
$('#volMusic').onchange = () => persist();
$('#volSfx').oninput = (e) => { save.sfxVol = e.target.value / 100; sfx.sfxVolume(); };
$('#volSfx').onchange = () => { persist(); sfx.coin(); };
$('#setHaptics').onchange = (e) => { save.haptics = e.target.checked; persist(); if (save.haptics) haptic('medium'); };
$('#setFps').onchange = (e) => { save.fps = e.target.checked; persist(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'play') { saveRun(); actions.pause(); } sfx.suspend(); } else sfx.resume(); });
window.addEventListener('resize', () => { layout(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------------- boot ---------------- */
function boot() {
  layout(); initAmbient(); initRain(); refreshDom(); goMenu();
  // splash: "BLOX MAYHEM by v-nexus", hides after ~2s or on tap
  const sp = document.getElementById('splash');
  if (sp) { const hide = () => sp.classList.add('hide'); setTimeout(hide, 2100); sp.addEventListener('pointerdown', () => { sfx.unlock(); hide(); }); }
  const b = bridge();
  if (b && b.ready) b.ready.then(() => {
    if (b.onOwned) b.onOwned(() => setNoAds());
    if (b.isOwned && b.isOwned()) setNoAds();
    if (!save.noAds && b.showBanner) b.showBanner();
    if (b.account) b.account.current().then((u) => { if (u) cloudPull(); refreshDom(); }).catch(() => {});
    layout();
  }).catch(() => {});
  requestAnimationFrame((t) => { last = t; fpsT = t; frame(t); });
}
// test hooks (harmless in production)
window.__bm = { get state() { return { mode, score, combo, tray: tray.map((p) => p && p.shape.id), dims: tray.map((p) => p && [p.shape.w, p.shape.h]), grid: Array.from(grid), cell, bx, by, trayY, trayH, bs, fps: fpsVal }; }, slotCenter, startGame, placePiece, canPlace: (s, r, c) => canPlace(tray[s].shape, r, c) };
boot();
})();
