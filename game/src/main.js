// Sunnypatch Garden — a year in the garden.
// A complete gardening game, written fresh for make.fun. Plain canvas 2D, no libraries,
// no network requests, no external assets. Keyboard (WASD/arrows + tool keys) and mouse.
// Goal: tend 24 beds through four 28-day seasons, fill the harvest basket, and bank
// 1,000 coins by the end of Winter to become Master Gardener.

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ---------------------------------------------------------------- crops
const CROPS = [
  { id: 'tomato',     name: 'Tomato',    seed: 4,  grow: 3, yield: 3, sell: 6,  seasons: [0, 1],       leaf: '#2f9e44', fruit: '#e03131', fruitR: 7 },
  { id: 'carrot',     name: 'Carrot',    seed: 3,  grow: 2, yield: 2, sell: 4,  seasons: [0, 1, 2, 3], leaf: '#40a34a', fruit: '#f08c00', fruitR: 5 },
  { id: 'sunflower',  name: 'Sunflower', seed: 5,  grow: 4, yield: 2, sell: 8,  seasons: [0, 1],       leaf: '#2f9e44', fruit: '#ffd43b', fruitR: 9 },
  { id: 'strawberry', name: 'Strawberry',seed: 6,  grow: 3, yield: 4, sell: 5,  seasons: [0, 1, 2],    leaf: '#37b24d', fruit: '#d6336c', fruitR: 5 },
  { id: 'pumpkin',    name: 'Pumpkin',   seed: 8,  grow: 5, yield: 1, sell: 18, seasons: [1, 2],       leaf: '#2b8a3e', fruit: '#e8590c', fruitR: 13 },
  { id: 'cabbage',    name: 'Cabbage',   seed: 6,  grow: 4, yield: 2, sell: 9,  seasons: [2, 3],       leaf: '#69b34c', fruit: '#94d82d', fruitR: 11 },
];
const cropById = (id) => CROPS.find((c) => c.id === id);

// ---------------------------------------------------------------- seasons
const SEASONS = [
  { name: 'Spring', color: '#8ce99a', sky: ['#a5d8ff', '#d0ebff'], ground: '#69b34c', accent: '#ff8fab' },
  { name: 'Summer', color: '#ffd43b', sky: ['#74c0fc', '#e7f5ff'], ground: '#51a832', accent: '#ffa94d' },
  { name: 'Autumn', color: '#ffa94d', sky: ['#ffd8a8', '#fff4e6'], ground: '#a97e2f', accent: '#e8590c' },
  { name: 'Winter', color: '#a5d8ff', sky: ['#dbe4ff', '#f1f3f5'], ground: '#e9ecef', accent: '#748ffc' },
];
const DAYS_PER_SEASON = 28;
const DAY_LENGTH = 45; // seconds of real time per garden day
const GOALS = [ // harvest quota per season -> bonus coins
  { quota: 12, bonus: 25 }, { quota: 18, bonus: 35 }, { quota: 20, bonus: 45 }, { quota: 8, bonus: 20 },
];
const WIN_COINS = 1000;

// ---------------------------------------------------------------- layout
const GARDEN = { x: 16, y: 76, w: 784, h: 584 };
const PLOT = { cols: 6, rows: 4, size: 108, gap: 12, ox: 44, oy: 96 };
const PANEL = { x: 816, y: 76, w: 448, h: 584 };
const WELL = { x: 668, y: 600, r: 34 };
const TOOLS = [
  { id: 'water',   key: '6', label: 'Watering can', hint: '6 / click' },
  { id: 'harvest', key: '7', label: 'Harvest hands', hint: '7 / click' },
  { id: 'shovel',  key: '8', label: 'Shovel', hint: '8 / click' },
];

// ---------------------------------------------------------------- state
function freshState() {
  return {
    screen: 'title', // title | play | shop | help | won | lost
    day: 1, season: 0, year: 1,
    dayT: 0, // seconds into the current day
    weather: 'sunny', // sunny | cloudy | rainy
    coins: 40,
    water: 100,
    seeds: { tomato: 4, carrot: 4, sunflower: 2, strawberry: 2, pumpkin: 1, cabbage: 0 },
    harvest: { tomato: 0, carrot: 0, sunflower: 0, strawberry: 0, pumpkin: 0, cabbage: 0 },
    harvestedThisSeason: 0,
    seasonBonusPaid: [false, false, false, false],
    plots: Array.from({ length: 24 }, () => ({ crop: null, growth: 0, watered: false, dryDays: 0 })),
    player: { x: 400, y: 330, dir: 1, moving: false, tool: 'water', seedSel: 'tomato', watering: 0, harvesting: 0 },
    particles: [],
    floaters: [], // floating +coins / +harvest texts
    message: 'Welcome to Sunnypatch! Plant seeds, water them, harvest at dawn.',
    messageT: 0,
    muted: false,
    paused: false,
    totalHarvested: 0,
    totalEarned: 0,
    stats: { planted: 0, watered: 0, harvested: 0 },
    rainDrops: [],
    snow: [],
  };
}
let S = freshState();

// ---------------------------------------------------------------- audio (synthesised, no files)
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  if (S.muted) return;
  const ac = audio(); if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ac.currentTime + when);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + when + dur);
  o.connect(g).connect(ac.destination);
  o.start(ac.currentTime + when); o.stop(ac.currentTime + when + dur + 0.02);
}
const sfx = {
  plant() { tone(420, 0.09, 'triangle', 0.14); tone(640, 0.1, 'triangle', 0.1, 0.07); },
  water() { tone(900, 0.16, 'sine', 0.05); tone(700, 0.18, 'sine', 0.05, 0.08); tone(520, 0.2, 'sine', 0.05, 0.16); },
  harvest() { [523, 659, 784].forEach((f, i) => tone(f, 0.14, 'triangle', 0.12, i * 0.06)); },
  coin() { tone(988, 0.1, 'square', 0.06); tone(1319, 0.16, 'square', 0.06, 0.08); },
  error() { tone(160, 0.18, 'sawtooth', 0.07); },
  buy() { tone(784, 0.1, 'triangle', 0.1); tone(1047, 0.14, 'triangle', 0.1, 0.07); },
  dawn() { [392, 494, 587].forEach((f, i) => tone(f, 0.22, 'sine', 0.07, i * 0.09)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, i * 0.11)); },
};

function say(msg) { S.message = msg; S.messageT = 5; }
function floater(x, y, text, color = '#fff') {
  S.floaters.push({ x, y, text, color, t: 0 });
}
function burst(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 90;
    S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, t: 0, life: 0.7 + Math.random() * 0.4, color, r: 2 + Math.random() * 3 });
  }
}

// ---------------------------------------------------------------- helpers
function plotRect(i) {
  const col = i % PLOT.cols, row = Math.floor(i / PLOT.cols);
  return { x: PLOT.ox + col * (PLOT.size + PLOT.gap), y: PLOT.oy + row * (PLOT.size + PLOT.gap), w: PLOT.size, h: PLOT.size };
}
function plotAt(px, py) {
  for (let i = 0; i < 24; i++) {
    const r = plotRect(i);
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return i;
  }
  return -1;
}
function plotCenter(i) { const r = plotRect(i); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
function seasonOf() { return SEASONS[S.season]; }
function cropStage(plot) {
  if (!plot.crop) return -1;
  return Math.min(4, Math.floor(plot.growth * 5));
}
function inSeason(crop) { return crop.seasons.includes(S.season); }
function dayName() { return `Day ${S.day} / ${DAYS_PER_SEASON}`; }
function harvestValue() {
  return CROPS.reduce((sum, c) => sum + S.harvest[c.id] * c.sell, 0);
}
function totalSeeds() { return CROPS.reduce((n, c) => n + S.seeds[c.id], 0); }
function totalHarvest() { return CROPS.reduce((n, c) => n + S.harvest[c.id], 0); }

// ---------------------------------------------------------------- actions
function plant(i) {
  const p = S.plots[i];
  if (p.crop) { say('That bed is already planted.'); sfx.error(); return false; }
  const crop = cropById(S.player.seedSel);
  if (S.seeds[crop.id] <= 0) { say(`No ${crop.name} seeds left — buy more in the shop (B).`); sfx.error(); return false; }
  if (!inSeason(crop)) { say(`${crop.name} is out of season — it will not grow in ${seasonOf().name}.`); }
  S.seeds[crop.id]--;
  p.crop = crop.id; p.growth = 0; p.watered = false; p.dryDays = 0;
  S.stats.planted++;
  const c = plotCenter(i);
  burst(c.x, c.y, '#8ce99a', 8);
  sfx.plant();
  say(`Planted ${crop.name}. Water it so it can grow!`);
  return true;
}
function water(i) {
  const p = S.plots[i];
  if (!p.crop) { say('Nothing planted here to water.'); sfx.error(); return false; }
  if (p.watered) { say('This bed is already watered today.'); return false; }
  if (S.water <= 0) { say('The watering can is empty — refill at the well (bottom right).'); sfx.error(); return false; }
  S.water = Math.max(0, S.water - 8);
  p.watered = true; p.dryDays = 0;
  S.stats.watered++;
  const c = plotCenter(i);
  for (let k = 0; k < 10; k++) S.particles.push({ x: c.x - 20 + Math.random() * 40, y: c.y - 30, vx: (Math.random() - 0.5) * 30, vy: 90 + Math.random() * 60, t: 0, life: 0.5, color: '#4dabf7', r: 2.5 });
  S.player.watering = 0.35;
  sfx.water();
  return true;
}
function harvest(i) {
  const p = S.plots[i];
  if (!p.crop) { say('Nothing to harvest here.'); sfx.error(); return false; }
  if (cropStage(p) < 4) { say('Not ripe yet — wait for the fruit to show (stage 5).'); sfx.error(); return false; }
  const crop = cropById(p.crop);
  S.harvest[crop.id] += crop.yield;
  S.harvestedThisSeason++;
  S.totalHarvested += crop.yield;
  S.stats.harvested++;
  const c = plotCenter(i);
  burst(c.x, c.y, crop.fruit, 14);
  floater(c.x, c.y - 20, `+${crop.yield} ${crop.name}`, '#fff');
  p.crop = null; p.growth = 0; p.watered = false; p.dryDays = 0;
  S.player.harvesting = 0.3;
  sfx.harvest();
  say(`Harvested ${crop.yield} ${crop.name}! Sell them from the basket (click Sell).`);
  return true;
}
function shovel(i) {
  const p = S.plots[i];
  if (!p.crop) { say('This bed is already empty.'); return false; }
  p.crop = null; p.growth = 0; p.watered = false; p.dryDays = 0;
  burst(plotCenter(i).x, plotCenter(i).y, '#97704a', 10);
  say('Cleared the bed.');
  return true;
}
function applyTool(i) {
  if (i < 0) return;
  const tool = S.player.tool;
  if (tool === 'water') return water(i);
  if (tool === 'harvest') return harvest(i);
  if (tool === 'shovel') return shovel(i);
  return plant(i); // tool is a seed id
}
function refill() {
  if (S.water >= 100) { say('The can is already full.'); return; }
  S.water = 100;
  burst(WELL.x, WELL.y - 10, '#4dabf7', 12);
  sfx.water();
  say('Watering can refilled at the well.');
}
function sellHarvest() {
  const v = harvestValue();
  if (v <= 0) { say('Your basket is empty — harvest ripe crops first.'); sfx.error(); return; }
  CROPS.forEach((c) => { S.harvest[c.id] = 0; });
  S.coins += v; S.totalEarned += v;
  floater(PANEL.x + 220, 300, `+${v} coins`, '#ffd43b');
  sfx.coin();
  say(`Sold the harvest for ${v} coins!`);
}
function buySeed(id) {
  const crop = cropById(id);
  if (S.coins < crop.seed) { say(`Not enough coins for ${crop.name} seeds (${crop.seed}c).`); sfx.error(); return false; }
  S.coins -= crop.seed;
  S.seeds[id]++;
  sfx.buy();
  say(`Bought 1 ${crop.name} seed for ${crop.seed} coins.`);
  return true;
}

// ---------------------------------------------------------------- day / season advance
function rollWeather() {
  const r = Math.random();
  S.weather = r < 0.6 ? 'sunny' : r < 0.85 ? 'cloudy' : 'rainy';
  if (S.weather === 'rainy') {
    S.plots.forEach((p) => { if (p.crop) { p.watered = true; p.dryDays = 0; } });
    S.water = Math.min(100, S.water + 30);
  }
}
function dawn() {
  // Growth step at the start of a new day.
  S.plots.forEach((p) => {
    if (!p.crop) return;
    const crop = cropById(p.crop);
    if (p.watered) {
      let rate = inSeason(crop) ? 1 / crop.grow : 0;
      if (S.season === 3 && crop.seasons.includes(3)) rate *= 0.5; // winter is slow
      p.growth = Math.min(1, p.growth + rate);
      p.watered = false;
    } else {
      p.dryDays++;
      if (p.dryDays >= 3) { p.crop = null; p.growth = 0; p.dryDays = 0; say('A thirsty plant withered away. Water daily!'); }
    }
  });
  rollWeather();
  sfx.dawn();
  if (S.weather === 'rainy') say('Rain overnight! Every bed is watered for free.');
}
function advanceDay() {
  S.day++;
  S.dayT = 0;
  if (S.day > DAYS_PER_SEASON) {
    S.day = 1;
    // season goal payout
    const g = GOALS[S.season];
    if (S.harvestedThisSeason >= g.quota && !S.seasonBonusPaid[S.season]) {
      S.coins += g.bonus; S.totalEarned += g.bonus;
      say(`Season goal met! ${S.harvestedThisSeason}/${g.quota} harvested — bonus +${g.bonus} coins.`);
      sfx.coin();
    } else if (!S.seasonBonusPaid[S.season]) {
      say(`Season goal missed (${S.harvestedThisSeason}/${g.quota} harvested). New season, new goal!`);
    }
    S.seasonBonusPaid[S.season] = true;
    S.harvestedThisSeason = 0;
    S.season++;
    if (S.season > 3) {
      S.season = 0; S.year++;
      endYear();
      return;
    }
    say(`${seasonOf().name} has arrived! New goal: harvest ${GOALS[S.season].quota} crops.`);
  }
  dawn();
}
function endYear() {
  if (S.coins >= WIN_COINS) { S.screen = 'won'; sfx.win(); }
  else { S.screen = 'lost'; }
}
function sleepToDawn() {
  if (S.screen !== 'play') return;
  advanceDay();
}

// ---------------------------------------------------------------- input
const keys = {};
let mouse = { x: 0, y: 0, inside: false };
let hoverPlot = -1;

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
}
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  const k = e.key.toLowerCase();
  if (S.screen === 'title' && (k === 'enter' || k === ' ')) { startGame(); return; }
  if ((S.screen === 'won' || S.screen === 'lost') && k === 'r') { S = freshState(); startGame(); return; }
  if (k === 'm') { S.muted = !S.muted; say(S.muted ? 'Sound off.' : 'Sound on.'); return; }
  if (S.screen === 'help' && (k === 'escape' || k === 'h')) { S.screen = 'play'; return; }
  if (S.screen === 'shop' && (k === 'escape' || k === 'b')) { S.screen = 'play'; return; }
  if (S.screen !== 'play') return;
  if (k === 'p') { S.paused = !S.paused; say(S.paused ? 'Paused. Press P to resume.' : 'Back to the garden!'); return; }
  if (k === 'h') { S.screen = 'help'; return; }
  if (k === 'b') { S.screen = 'shop'; return; }
  if (k === 'n') { sleepToDawn(); return; }
  if (k === ' ') {
    const d = Math.hypot(S.player.x - WELL.x, S.player.y - WELL.y);
    if (d < 90) refill();
    else {
      const i = nearestPlot();
      if (i >= 0) applyTool(i);
    }
    return;
  }
  if (k >= '1' && k <= '6') { S.player.seedSel = CROPS[Number(k) - 1].id; S.player.tool = CROPS[Number(k) - 1].id; return; }
  if (k === '7') { S.player.tool = 'water'; return; }
  if (k === '8') { S.player.tool = 'harvest'; return; }
  if (k === '9') { S.player.tool = 'shovel'; return; }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  mouse = { x: p.x, y: p.y, inside: true };
  hoverPlot = S.screen === 'play' ? plotAt(p.x, p.y) : -1;
});
canvas.addEventListener('mouseleave', () => { mouse.inside = false; hoverPlot = -1; });
canvas.addEventListener('click', (e) => {
  audio();
  const p = canvasPos(e);
  if (S.screen === 'title') { startGame(); return; }
  if (S.screen === 'won' || S.screen === 'lost') return;
  if (S.screen === 'help') { S.screen = 'play'; return; }
  if (S.screen === 'shop') { clickShop(p.x, p.y); return; }
  if (S.screen !== 'play') return;
  // toolbar / panel clicks first
  if (clickPanel(p.x, p.y)) return;
  // well
  if (Math.hypot(p.x - WELL.x, p.y - WELL.y) < WELL.r + 8) { refill(); return; }
  const i = plotAt(p.x, p.y);
  if (i >= 0) { applyTool(i); return; }
});
function nearestPlot() {
  let best = -1, bd = 1e9;
  for (let i = 0; i < 24; i++) {
    const c = plotCenter(i);
    const d = Math.hypot(S.player.x - c.x, S.player.y - c.y);
    if (d < bd) { bd = d; best = i; }
  }
  return bd < 130 ? best : -1;
}
function startGame() {
  if (S.screen === 'title') { S.screen = 'play'; sfx.dawn(); }
}

// panel click zones are recomputed in render and stored here for clicks
let ui = { toolRects: [], seedRects: [], sellRect: null, shopRect: null, helpRect: null, muteRect: null, shopBuyRects: [] };
function clickPanel(x, y) {
  for (const r of ui.toolRects) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { S.player.tool = r.tool; if (r.seed) S.player.seedSel = r.seed; sfx.plant(); return true; }
  if (ui.sellRect && x >= ui.sellRect.x && x <= ui.sellRect.x + ui.sellRect.w && y >= ui.sellRect.y && y <= ui.sellRect.y + ui.sellRect.h) { sellHarvest(); return true; }
  if (ui.shopRect && x >= ui.shopRect.x && x <= ui.shopRect.x + ui.shopRect.w && y >= ui.shopRect.y && y <= ui.shopRect.y + ui.shopRect.h) { S.screen = 'shop'; return true; }
  if (ui.helpRect && x >= ui.helpRect.x && x <= ui.helpRect.x + ui.helpRect.w && y >= ui.helpRect.y && y <= ui.helpRect.y + ui.helpRect.h) { S.screen = 'help'; return true; }
  if (ui.muteRect && x >= ui.muteRect.x && x <= ui.muteRect.x + ui.muteRect.w && y >= ui.muteRect.y && y <= ui.muteRect.y + ui.muteRect.h) { S.muted = !S.muted; return true; }
  return false;
}
function clickShop(x, y) {
  if (x >= 1080 && x <= 1216 && y >= 96 && y <= 132) { S.screen = 'play'; return; } // close
  for (const r of ui.shopBuyRects) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) { buySeed(r.id); return; }
  }
}

// ---------------------------------------------------------------- update
let lastT = 0;
function update(dt) {
  if (S.screen !== 'play' || S.paused) { updateFx(dt); return; }
  // movement
  const sp = 260;
  let mx = 0, my = 0;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (mx || my) {
    const len = Math.hypot(mx, my);
    S.player.x = Math.max(GARDEN.x + 14, Math.min(GARDEN.x + GARDEN.w - 14, S.player.x + (mx / len) * sp * dt));
    S.player.y = Math.max(GARDEN.y + 14, Math.min(GARDEN.y + GARDEN.h - 14, S.player.y + (my / len) * sp * dt));
    S.player.dir = mx < 0 ? -1 : mx > 0 ? 1 : S.player.dir;
    S.player.moving = true;
  } else S.player.moving = false;
  // day clock
  S.dayT += dt;
  if (S.dayT >= DAY_LENGTH) advanceDay();
  if (S.messageT > 0) S.messageT -= dt;
  if (S.player.watering > 0) S.player.watering -= dt;
  if (S.player.harvesting > 0) S.player.harvesting -= dt;
  updateFx(dt);
  // weather particles
  if (S.weather === 'rainy' && S.rainDrops.length < 60) S.rainDrops.push({ x: Math.random() * W, y: -10, v: 420 + Math.random() * 160 });
  if (S.season === 3 && S.snow.length < 50) S.snow.push({ x: Math.random() * W, y: -10, v: 30 + Math.random() * 40, sway: Math.random() * Math.PI * 2 });
}
function updateFx(dt) {
  S.particles = S.particles.filter((p) => (p.t += dt) < p.life);
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; }
  S.floaters = S.floaters.filter((f) => (f.t += dt) < 1.4);
  for (const f of S.floaters) f.y -= 30 * dt;
  for (const d of S.rainDrops) d.y += d.v * dt;
  S.rainDrops = S.rainDrops.filter((d) => d.y < H + 10);
  for (const s of S.snow) { s.y += s.v * dt; s.sway += dt; s.x += Math.sin(s.sway) * 20 * dt; }
  S.snow = S.snow.filter((s) => s.y < H + 10);
}

// ---------------------------------------------------------------- drawing helpers
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function drawCrop(x, y, crop, stage, size) {
  // stage: 0 seed mound, 1 sprout, 2 young, 3 grown, 4 ripe
  const s = size / 108;
  ctx.save();
  ctx.translate(x, y);
  if (stage === 0) {
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath(); ctx.ellipse(0, 8 * s, 16 * s, 6 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9c39a';
    ctx.beginPath(); ctx.arc(-4 * s, 6 * s, 2.5 * s, 0, Math.PI * 2); ctx.arc(5 * s, 7 * s, 2.5 * s, 0, Math.PI * 2); ctx.fill();
  } else {
    const h = [0, 12, 24, 38, 46][stage] * s;
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 10 * s); ctx.lineTo(0, 10 * s - h); ctx.stroke();
    // leaves
    ctx.fillStyle = crop.leaf;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * 10 * s, 10 * s - h * 0.55, 11 * s, 5.5 * s, dir * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (stage >= 2) {
      ctx.beginPath();
      ctx.ellipse(0, 10 * s - h * 0.85, 12 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (stage === 3) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-6 * s, -h + 4 * s, 3.5 * s, 0, Math.PI * 2); ctx.arc(6 * s, -h + 2 * s, 3.5 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath(); ctx.arc(-6 * s, -h + 4 * s, 1.8 * s, 0, Math.PI * 2); ctx.arc(6 * s, -h + 2 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
    }
    if (stage === 4) {
      ctx.fillStyle = crop.fruit;
      const n = crop.id === 'pumpkin' ? 1 : crop.id === 'sunflower' ? 1 : 3;
      if (crop.id === 'sunflower') {
        ctx.fillStyle = '#ffd43b';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath(); ctx.ellipse(Math.cos(a) * 12 * s, -h + Math.sin(a) * 12 * s, 7 * s, 4 * s, a, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#7a4a12';
        ctx.beginPath(); ctx.arc(0, -h, 10 * s, 0, Math.PI * 2); ctx.fill();
      } else if (crop.id === 'pumpkin') {
        ctx.beginPath(); ctx.arc(0, 2 * s, crop.fruitR * s * 1.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#c94a0c'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.arc(0, 2 * s, crop.fruitR * s * 0.8, 0, Math.PI * 2); ctx.stroke();
      } else if (crop.id === 'cabbage') {
        ctx.beginPath(); ctx.arc(0, 0, crop.fruitR * s * 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#b2f2bb';
        ctx.beginPath(); ctx.arc(-3 * s, -3 * s, 5 * s, 0, Math.PI * 2); ctx.fill();
      } else {
        const spots = [[-9, -h * 0.7], [8, -h * 0.85], [0, -h * 0.45]];
        for (let i = 0; i < Math.min(n, 3); i++) {
          ctx.beginPath(); ctx.arc(spots[i][0] * s, spots[i][1] * s, crop.fruitR * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.45)';
          ctx.beginPath(); ctx.arc(spots[i][0] * s - 2 * s, spots[i][1] * s - 2 * s, 2 * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = crop.fruit;
        }
      }
    }
  }
  ctx.restore();
}
function drawGardener(x, y, dir) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  const bob = S.player.moving ? Math.sin(performance.now() / 90) * 2 : 0;
  // legs
  ctx.fillStyle = '#5c7cfa';
  ctx.fillRect(-9, 8 + bob * 0.3, 7, 14); ctx.fillRect(2, 8 - bob * 0.3, 7, 14);
  // body (overalls)
  ctx.fillStyle = '#4c6ef5';
  rr(-13, -8, 26, 20, 6); ctx.fill();
  ctx.fillStyle = '#fa5252';
  rr(-13, -8, 26, 9, 6); ctx.fill();
  // arms
  ctx.strokeStyle = '#fa5252'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-12, -2); ctx.lineTo(8, 6); ctx.stroke();
  // head
  ctx.fillStyle = '#ffd8a8';
  ctx.beginPath(); ctx.arc(0, -18, 10, 0, Math.PI * 2); ctx.fill();
  // straw hat
  ctx.fillStyle = '#e9c46a';
  ctx.beginPath(); ctx.ellipse(0, -24, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -26, 9, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#2f9e44';
  ctx.fillRect(-9, -27, 18, 3);
  // watering can in hand (always carried — the gardener's best friend)
  const canX = 16, canY = 4;
  ctx.fillStyle = '#adb5bd';
  rr(canX - 2, canY - 8, 16, 14, 3); ctx.fill();
  ctx.fillStyle = '#868e96';
  ctx.fillRect(canX + 12, canY - 2, 10, 4); // spout
  ctx.fillStyle = '#4dabf7';
  ctx.beginPath(); ctx.arc(canX + 24, canY + 2, 2.5, 0, Math.PI * 2); ctx.fill();
  if (S.player.tool === 'water' && S.player.watering > 0) {
    ctx.strokeStyle = '#4dabf7'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const dx = canX + 24 + i * 3, dy = canY + 8 + ((performance.now() / 12 + i * 9) % 26);
      ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(dx - 2, dy + 5); ctx.stroke();
    }
  }
  // tool badge: show the selected tool over the can
  if (S.player.tool === 'harvest') {
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath(); ctx.arc(canX + 6, canY - 14, 7, 0, Math.PI * 2); ctx.fill();
    text('✋', canX + 6, canY - 13, 10, '#7048e8', 'center');
  } else if (S.player.tool === 'shovel') {
    ctx.strokeStyle = '#868e96'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(canX + 6, canY - 20); ctx.lineTo(canX + 6, canY - 6); ctx.stroke();
    ctx.fillStyle = '#868e96';
    ctx.beginPath(); ctx.moveTo(canX + 1, canY - 6); ctx.lineTo(canX + 11, canY - 6); ctx.lineTo(canX + 6, canY + 2); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- render
function render() {
  const season = seasonOf();
  // sky / ground
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, season.sky[0]); sky.addColorStop(1, season.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // day progress is shown as a gold bar under the top bar (renderTopBar)
  // ground
  ctx.fillStyle = season.ground;
  rr(GARDEN.x, GARDEN.y, GARDEN.w, GARDEN.h, 14); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.08)';
  rr(GARDEN.x, GARDEN.y + GARDEN.h - 26, GARDEN.w, 26, 14); ctx.fill();
  // fence posts around garden
  ctx.fillStyle = '#8d6b3d';
  for (let x = GARDEN.x + 20; x < GARDEN.x + GARDEN.w; x += 90) {
    ctx.fillRect(x, GARDEN.y - 2, 6, 12); ctx.fillRect(x, GARDEN.y + GARDEN.h - 10, 6, 12);
  }
  renderTopBar();
  renderGarden();
  renderWell();
  drawGardener(S.player.x, S.player.y, S.player.dir);
  renderPanel();
  renderBottomBar();
  renderFx();
  if (S.screen === 'title') renderTitle();
  if (S.screen === 'shop') renderShop();
  if (S.screen === 'help') renderHelp();
  if (S.screen === 'won') renderEnd(true);
  if (S.screen === 'lost') renderEnd(false);
  if (S.paused && S.screen === 'play') {
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
    text('PAUSED', W / 2, H / 2, 44, '#fff', 'center');
    text('Press P to resume', W / 2, H / 2 + 40, 18, '#e7f5ff', 'center');
  }
}
function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath();
  ctx.arc(x, y, 16 * s, 0, Math.PI * 2);
  ctx.arc(x + 18 * s, y - 6 * s, 13 * s, 0, Math.PI * 2);
  ctx.arc(x + 36 * s, y, 15 * s, 0, Math.PI * 2);
  ctx.fill();
}
function renderTopBar() {
  ctx.fillStyle = 'rgba(33,37,41,.88)';
  rr(8, 8, W - 16, 56, 10); ctx.fill();
  const season = seasonOf();
  // title + coins
  text('🌻 Sunnypatch Garden', 24, 36, 20, '#fff');
  ctx.fillStyle = '#ffd43b';
  ctx.beginPath(); ctx.arc(262, 36, 11, 0, Math.PI * 2); ctx.fill();
  text('◉', 262, 37, 12, '#b8860b', 'center');
  text(`${S.coins} coins`, 280, 36, 20, '#ffd43b');
  // season + day
  text(`${season.name} · Year ${S.year}`, 420, 28, 17, season.color);
  text(dayName(), 420, 50, 14, '#ced4da');
  // weather
  const wIcon = S.weather === 'sunny' ? '☀ Sunny' : S.weather === 'cloudy' ? '☁ Cloudy' : '🌧 Rainy';
  text(wIcon, 560, 36, 16, '#e7f5ff');
  // season goal
  const g = GOALS[S.season];
  text(`Season goal: ${S.harvestedThisSeason}/${g.quota} harvested (+${g.bonus}c)`, 690, 36, 15, '#fff');
  // calendar strip: 28 day cells, season-coloured, current day highlighted
  const calX = 1020, calY = 20, cell = 8, gap = 1;
  text('Calendar', calX - 8, 50, 12, '#adb5bd', 'right');
  for (let d = 1; d <= DAYS_PER_SEASON; d++) {
    const cx = calX + (d - 1) * (cell + gap);
    ctx.fillStyle = d === S.day ? '#fff' : d < S.day ? season.color : 'rgba(255,255,255,.25)';
    ctx.fillRect(cx, calY, cell, cell);
    if (d === S.day) { ctx.strokeStyle = '#212529'; ctx.lineWidth = 1; ctx.strokeRect(cx - 0.5, calY - 0.5, cell + 1, cell + 1); }
  }
  // season progress dots (4 seasons)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i === S.season ? SEASONS[i].color : 'rgba(255,255,255,.3)';
    ctx.beginPath(); ctx.arc(calX + 10 + i * 18, 50, i === S.season ? 6 : 4, 0, Math.PI * 2); ctx.fill();
  }
  // day progress bar
  ctx.fillStyle = 'rgba(255,255,255,.2)';
  ctx.fillRect(24, 58, 240, 4);
  ctx.fillStyle = '#ffd43b';
  ctx.fillRect(24, 58, 240 * (S.dayT / DAY_LENGTH), 4);
}
function renderGarden() {
  // beds
  for (let i = 0; i < 24; i++) {
    const r = plotRect(i), p = S.plots[i];
    const wet = p.watered;
    ctx.fillStyle = wet ? '#5a3d26' : '#7a5230';
    rr(r.x, r.y, r.w, r.h, 10); ctx.fill();
    ctx.fillStyle = wet ? '#6b4a2f' : '#8a5f38';
    rr(r.x + 6, r.y + 6, r.w - 12, r.h - 12, 8); ctx.fill();
    // furrows
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 3;
    for (let f = 1; f <= 3; f++) {
      ctx.beginPath(); ctx.moveTo(r.x + 10, r.y + f * (r.h / 4)); ctx.lineTo(r.x + r.w - 10, r.y + f * (r.h / 4)); ctx.stroke();
    }
    if (p.crop) {
      const crop = cropById(p.crop);
      const stage = cropStage(p);
      drawCrop(r.x + r.w / 2, r.y + r.h - 16, crop, stage, r.w);
      if (!inSeason(crop) && stage < 4) {
        ctx.fillStyle = 'rgba(116,143,252,.25)';
        rr(r.x + 6, r.y + 6, r.w - 12, r.h - 12, 8); ctx.fill();
        text('❄ out of season', r.x + r.w / 2, r.y + 16, 10, '#dbe4ff', 'center');
      }
      if (stage === 4) {
        // ripe glow
        ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 3;
        rr(r.x + 2, r.y + 2, r.w - 4, r.h - 4, 10); ctx.stroke();
        text('RIPE!', r.x + r.w / 2, r.y + 16, 11, '#ffd43b', 'center');
      } else if (p.watered) {
        text('💧', r.x + r.w - 14, r.y + 14, 12, '#fff', 'center');
      }
      // stage pips
      for (let sIdx = 0; sIdx < 5; sIdx++) {
        ctx.fillStyle = sIdx <= stage ? '#94d82d' : 'rgba(255,255,255,.35)';
        ctx.beginPath(); ctx.arc(r.x + 18 + sIdx * 14, r.y + r.h - 10, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (hoverPlot === i && S.screen === 'play') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
      rr(r.x + 2, r.y + 2, r.w - 4, r.h - 4, 10); ctx.stroke();
    }
  }
  // hover tooltip
  if (hoverPlot >= 0 && S.screen === 'play') {
    const p = S.plots[hoverPlot];
    const tip = !p.crop ? 'Empty bed — plant a seed!' : `${cropById(p.crop).name} · stage ${cropStage(p) + 1}/5${p.watered ? ' · watered' : ' · thirsty'}${cropStage(p) === 4 ? ' · RIPE, harvest it!' : ''}`;
    ctx.fillStyle = 'rgba(33,37,41,.9)';
    const tw = ctx.measureText(tip).width + 200; // generous
    ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
    const wpx = ctx.measureText(tip).width + 20;
    rr(mouse.x + 12, mouse.y - 28, wpx, 24, 6); ctx.fill();
    text(tip, mouse.x + 22, mouse.y - 15, 13, '#fff');
  }
}
function renderWell() {
  ctx.fillStyle = '#495057';
  ctx.beginPath(); ctx.arc(WELL.x, WELL.y, WELL.r + 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4dabf7';
  ctx.beginPath(); ctx.arc(WELL.x, WELL.y, WELL.r - 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.ellipse(WELL.x - 8, WELL.y - 8, 10, 5, -0.5, 0, Math.PI * 2); ctx.fill();
  text('💧 WELL', WELL.x, WELL.y + WELL.r + 12, 12, '#fff', 'center');
  text('click / Space to refill →', WELL.x - WELL.r - 10, WELL.y, 11, '#e7f5ff', 'right');
}
function renderPanel() {
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  rr(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 14); ctx.fill();
  ctx.strokeStyle = '#ced4da'; ctx.lineWidth = 1;
  rr(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 14); ctx.stroke();
  let y = PANEL.y + 22;
  text('🧰 Tools', PANEL.x + 18, y, 18, '#212529'); y += 30;
  ui.toolRects = [];
  // seed tools (1-6)
  CROPS.forEach((c, idx) => {
    const r = { x: PANEL.x + 14 + idx * 70, y, w: 64, h: 56, tool: c.id, seed: c.id };
    ui.toolRects.push(r);
    const sel = S.player.tool === c.id;
    ctx.fillStyle = sel ? '#d3f9d8' : '#f1f3f5';
    rr(r.x, r.y, r.w, r.h, 8); ctx.fill();
    if (sel) { ctx.strokeStyle = '#2f9e44'; ctx.lineWidth = 3; rr(r.x, r.y, r.w, r.h, 8); ctx.stroke(); }
    drawCrop(r.x + r.w / 2, r.y + 34, c, 4, 52);
    text(`${idx + 1}`, r.x + 8, r.y + 10, 11, '#868e96');
    text(`${S.seeds[c.id]}`, r.x + r.w - 8, r.y + 10, 12, '#212529', 'right');
  });
  y += 66;
  // can / hands / shovel
  TOOLS.forEach((t, idx) => {
    const r = { x: PANEL.x + 14 + idx * 140, y, w: 132, h: 44, tool: t.id };
    ui.toolRects.push(r);
    const sel = S.player.tool === t.id;
    ctx.fillStyle = sel ? '#d0ebff' : '#f1f3f5';
    rr(r.x, r.y, r.w, r.h, 8); ctx.fill();
    if (sel) { ctx.strokeStyle = '#1971c2'; ctx.lineWidth = 3; rr(r.x, r.y, r.w, r.h, 8); ctx.stroke(); }
    const icon = t.id === 'water' ? '🚿' : t.id === 'harvest' ? '✋' : '⛏';
    text(`${icon} ${t.label}`, r.x + r.w / 2, r.y + 14, 13, '#212529', 'center');
    text(t.hint, r.x + r.w / 2, r.y + 31, 10, '#868e96', 'center');
  });
  y += 58;
  // watering can gauge
  text('🚿 Watering can', PANEL.x + 18, y, 16, '#212529');
  text(`${Math.round(S.water)}%`, PANEL.x + PANEL.w - 18, y, 14, '#1971c2', 'right');
  y += 10;
  ctx.fillStyle = '#e9ecef'; rr(PANEL.x + 18, y, PANEL.w - 36, 16, 8); ctx.fill();
  ctx.fillStyle = S.water > 25 ? '#4dabf7' : '#fa5252';
  rr(PANEL.x + 18, y, (PANEL.w - 36) * (S.water / 100), 16, 8); ctx.fill();
  y += 28;
  // seed inventory
  text('🌱 Seed inventory', PANEL.x + 18, y, 16, '#212529'); y += 24;
  CROPS.forEach((c) => {
    ctx.fillStyle = c.fruit;
    ctx.beginPath(); ctx.arc(PANEL.x + 26, y - 4, 6, 0, Math.PI * 2); ctx.fill();
    text(`${c.name}`, PANEL.x + 40, y, 14, '#212529');
    text(`× ${S.seeds[c.id]}`, PANEL.x + 170, y, 14, '#212529');
    text(`${c.seed}c each · ${c.grow}d · sells ${c.sell}c`, PANEL.x + 210, y, 12, '#868e96');
    y += 19;
  });
  y += 6;
  // harvest basket
  text('🧺 Harvest basket', PANEL.x + 18, y, 16, '#212529');
  text(`worth ${harvestValue()}c`, PANEL.x + PANEL.w - 18, y, 14, '#e8590c', 'right');
  y += 24;
  CROPS.forEach((c) => {
    ctx.fillStyle = c.fruit;
    ctx.beginPath(); ctx.arc(PANEL.x + 26, y - 4, 6, 0, Math.PI * 2); ctx.fill();
    text(`${c.name}`, PANEL.x + 40, y, 14, '#212529');
    text(`× ${S.harvest[c.id]}`, PANEL.x + 170, y, 14, '#212529');
    y += 17;
  });
  y += 4;
  // buttons
  ui.sellRect = { x: PANEL.x + 14, y, w: 200, h: 34 };
  ctx.fillStyle = harvestValue() > 0 ? '#e8590c' : '#ced4da';
  rr(ui.sellRect.x, ui.sellRect.y, ui.sellRect.w, ui.sellRect.h, 8); ctx.fill();
  text(`💰 Sell harvest (${harvestValue()}c)`, ui.sellRect.x + 100, ui.sellRect.y + 18, 14, '#fff', 'center');
  ui.shopRect = { x: PANEL.x + 226, y, w: 100, h: 34 };
  ctx.fillStyle = '#2f9e44'; rr(ui.shopRect.x, ui.shopRect.y, ui.shopRect.w, ui.shopRect.h, 8); ctx.fill();
  text('🛒 Shop (B)', ui.shopRect.x + 50, ui.shopRect.y + 18, 14, '#fff', 'center');
  ui.helpRect = { x: PANEL.x + 338, y, w: 96, h: 34 };
  ctx.fillStyle = '#1971c2'; rr(ui.helpRect.x, ui.helpRect.y, ui.helpRect.w, ui.helpRect.h, 8); ctx.fill();
  text('❓ Help (H)', ui.helpRect.x + 48, ui.helpRect.y + 18, 14, '#fff', 'center');
  y += 44;
  ui.muteRect = { x: PANEL.x + 14, y, w: 120, h: 26 };
  ctx.fillStyle = '#f1f3f5'; rr(ui.muteRect.x, ui.muteRect.y, ui.muteRect.w, ui.muteRect.h, 6); ctx.fill();
  text(S.muted ? '🔇 Sound: off (M)' : '🔊 Sound: on (M)', ui.muteRect.x + 60, ui.muteRect.y + 14, 12, '#495057', 'center');
  text('N: sleep to dawn · P: pause', PANEL.x + PANEL.w - 18, y + 13, 12, '#868e96', 'right');
}
function renderBottomBar() {
  ctx.fillStyle = 'rgba(33,37,41,.88)';
  rr(8, 664, W - 16, 48, 10); ctx.fill();
  const msg = S.messageT > 0 || S.message ? S.message : 'Move with WASD / arrows · click a bed to use your tool · N sleeps to dawn.';
  text(msg, 24, 688, 15, '#fff');
  const prog = `Goal: ${WIN_COINS} coins by end of Winter · ${S.coins}/${WIN_COINS}`;
  text(prog, W - 24, 688, 14, '#ffd43b', 'right');
}
function renderFx() {
  for (const p of S.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of S.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.4);
    text(f.text, f.x, f.y, 18, f.color, 'center');
  }
  ctx.globalAlpha = 1;
  if (S.weather === 'rainy') {
    ctx.strokeStyle = 'rgba(77,171,247,.6)'; ctx.lineWidth = 2;
    for (const d of S.rainDrops) { ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - 4, d.y + 14); ctx.stroke(); }
  }
  if (S.season === 3) {
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const s of S.snow) { ctx.beginPath(); ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
  }
}
function renderTitle() {
  ctx.fillStyle = 'rgba(20,40,20,.72)'; ctx.fillRect(0, 0, W, H);
  text('🌻 Sunnypatch Garden', W / 2, 190, 56, '#fff', 'center');
  text('A year in the garden — four seasons, six crops, one watering can.', W / 2, 250, 20, '#d3f9d8', 'center');
  text('Plant seeds · water them daily · harvest when ripe · sell · reach 1,000 coins by Winter\'s end.', W / 2, 286, 18, '#fff', 'center');
  text('Move: WASD / arrows    ·    Use tool: click a bed or Space    ·    Tools: 1–6 seeds, 7 can, 8 hands, 9 shovel', W / 2, 340, 16, '#e7f5ff', 'center');
  text('N sleeps to dawn · B opens the seed shop · M mutes · P pauses', W / 2, 368, 16, '#e7f5ff', 'center');
  ctx.fillStyle = '#2f9e44'; rr(W / 2 - 130, 410, 260, 56, 12); ctx.fill();
  text('▶  Start gardening', W / 2, 439, 22, '#fff', 'center');
  text('Click or press Enter', W / 2, 500, 14, '#adb5bd', 'center');
}
function renderShop() {
  ctx.fillStyle = 'rgba(20,40,20,.6)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff8e1'; rr(280, 90, 720, 520, 16); ctx.fill();
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = 3; rr(280, 90, 720, 520, 16); ctx.stroke();
  text('🛒 Seed Shop', 640, 130, 30, '#212529', 'center');
  text(`Your coins: ${S.coins}`, 640, 162, 18, '#e8590c', 'center');
  ui.shopBuyRects = [];
  let y = 200;
  CROPS.forEach((c) => {
    text(`${c.name}`, 330, y, 18, '#212529');
    text(`${c.grow} days · sells for ${c.sell}c · grows in ${c.seasons.map((i) => SEASONS[i].name).join(', ')}`, 330, y + 22, 13, '#868e96');
    const r = { x: 830, y: y - 16, w: 130, h: 36, id: c.id };
    ui.shopBuyRects.push(r);
    ctx.fillStyle = S.coins >= c.seed ? '#2f9e44' : '#ced4da';
    rr(r.x, r.y, r.w, r.h, 8); ctx.fill();
    text(`Buy ${c.seed}c (own ${S.seeds[c.id]})`, r.x + 65, r.y + 19, 13, '#fff', 'center');
    y += 56;
  });
  text('Press B or Esc to close · click a Buy button to purchase', 640, 570, 14, '#868e96', 'center');
}
function renderHelp() {
  ctx.fillStyle = 'rgba(20,40,20,.72)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; rr(300, 110, 680, 480, 16); ctx.fill();
  text('❓ How to play', 640, 150, 28, '#212529', 'center');
  const lines = [
    '1. Pick a seed (keys 1–6 or click the seed row), then click an empty bed to plant.',
    '2. Switch to the watering can (7) and click the bed — crops only grow when watered.',
    '3. Each dawn, watered crops grow one step. After 2–5 days they are RIPE.',
    '4. Switch to harvest hands (8) and click ripe crops to fill your basket.',
    '5. Sell the basket for coins. Buy more seeds in the shop (B).',
    '6. Rain waters every bed for free. Winter slows growth — plant hardy crops.',
    '7. Meet each season\'s harvest goal for bonus coins.',
    '8. Bank 1,000 coins by the end of Winter to become Master Gardener!',
    '',
    'Move: WASD / arrows · Use tool on nearest bed: Space · Refill can: stand by the well + Space',
    'Sleep to dawn: N · Pause: P · Mute: M · Close this: H or Esc',
  ];
  lines.forEach((l, i) => text(l, 640, 190 + i * 30, l.startsWith('8') || l.startsWith('1') ? 16 : 15, '#495057', 'center'));
  text('Click anywhere to return', 640, 556, 14, '#868e96', 'center');
}
function renderEnd(won) {
  ctx.fillStyle = won ? 'rgba(47,158,68,.82)' : 'rgba(33,37,41,.85)';
  ctx.fillRect(0, 0, W, H);
  text(won ? '🏆 Master Gardener!' : '🥀 The year has ended', W / 2, 240, 48, '#fff', 'center');
  text(won
    ? `You banked ${S.coins} coins — the garden fed the whole village!`
    : `You banked ${S.coins} of ${WIN_COINS} coins. The soil remembers — try again!`, W / 2, 300, 20, '#fff', 'center');
  text(`Planted ${S.stats.planted} · watered ${S.stats.watered} · harvested ${S.totalHarvested} crops · earned ${S.totalEarned} coins`, W / 2, 350, 17, '#e7f5ff', 'center');
  text('Press R to play again', W / 2, 410, 18, '#ffd43b', 'center');
}

// ---------------------------------------------------------------- shot staging (deterministic scenes for screenshots)
function stageShot(name) {
  S = freshState();
  S.screen = 'play';
  const setPlot = (i, crop, growth, watered) => {
    S.plots[i] = { crop, growth, watered, dryDays: 0 };
  };
  if (name === 'start') {
    S.day = 1; S.season = 0; S.weather = 'sunny';
    setPlot(0, 'tomato', 0.05, true); setPlot(1, 'tomato', 0.45, true); setPlot(2, 'carrot', 0.65, false);
    setPlot(3, 'sunflower', 0.85, true); setPlot(6, 'strawberry', 0.25, true); setPlot(7, 'carrot', 1, true);
    setPlot(8, 'tomato', 0.6, false); setPlot(13, 'sunflower', 0.4, true);
    S.player.x = 300; S.player.y = 300; S.player.tool = 'water'; S.water = 76;
    S.message = 'Spring, Day 1 — plant, water, and watch it grow!';
  } else if (name === 'play') {
    S.day = 14; S.season = 1; S.weather = 'sunny'; S.coins = 186; S.water = 52;
    S.seeds = { tomato: 3, carrot: 6, sunflower: 1, strawberry: 4, pumpkin: 2, cabbage: 0 };
    S.harvest = { tomato: 4, carrot: 3, sunflower: 0, strawberry: 2, pumpkin: 0, cabbage: 0 };
    S.harvestedThisSeason = 11;
    setPlot(0, 'tomato', 1, true); setPlot(1, 'tomato', 0.7, true); setPlot(2, 'pumpkin', 0.5, true);
    setPlot(3, 'sunflower', 1, true); setPlot(4, 'carrot', 0.3, false); setPlot(5, 'strawberry', 0.85, true);
    setPlot(6, 'tomato', 0.2, true); setPlot(7, 'pumpkin', 0.9, false); setPlot(8, 'carrot', 1, true);
    setPlot(9, 'sunflower', 0.55, true); setPlot(12, 'strawberry', 0.4, true); setPlot(14, 'tomato', 1, true);
    S.player.x = 430; S.player.y = 260; S.player.tool = 'water'; S.player.watering = 0.2;
    S.message = 'Summer, Day 14 — the pumpkins are coming along nicely!';
  } else if (name === 'harvest') {
    S.day = 20; S.season = 2; S.weather = 'cloudy'; S.coins = 412; S.water = 88;
    S.seeds = { tomato: 1, carrot: 2, sunflower: 0, strawberry: 1, pumpkin: 3, cabbage: 4 };
    S.harvest = { tomato: 9, carrot: 6, sunflower: 4, strawberry: 8, pumpkin: 2, cabbage: 0 };
    S.harvestedThisSeason = 17;
    setPlot(0, 'pumpkin', 1, false); setPlot(1, 'pumpkin', 1, true); setPlot(2, 'tomato', 1, true);
    setPlot(3, 'strawberry', 1, true); setPlot(6, 'pumpkin', 0.8, true); setPlot(7, 'carrot', 1, false);
    setPlot(8, 'cabbage', 0.6, true); setPlot(9, 'tomato', 1, true); setPlot(12, 'strawberry', 1, true);
    setPlot(13, 'cabbage', 0.35, true); setPlot(14, 'pumpkin', 1, true); setPlot(15, 'carrot', 0.9, true);
    S.player.x = 360; S.player.y = 420; S.player.tool = 'harvest';
    S.message = 'Autumn, Day 20 — pumpkins ripe! Harvest before the frost.';
  } else if (name === 'seasons') {
    S.day = 27; S.season = 3; S.weather = 'cloudy'; S.coins = 864; S.water = 64;
    S.seeds = { tomato: 0, carrot: 5, sunflower: 0, strawberry: 0, pumpkin: 0, cabbage: 6 };
    S.harvest = { tomato: 2, carrot: 12, sunflower: 2, strawberry: 1, pumpkin: 3, cabbage: 5 };
    S.harvestedThisSeason = 7;
    setPlot(0, 'cabbage', 0.7, true); setPlot(1, 'carrot', 1, true); setPlot(2, 'cabbage', 0.4, false);
    setPlot(6, 'carrot', 0.85, true); setPlot(7, 'cabbage', 1, true); setPlot(8, 'carrot', 0.5, true);
    setPlot(12, 'tomato', 0.3, false); // out of season, frosted
    S.player.x = 300; S.player.y = 330; S.player.tool = 'water';
    S.message = 'Winter, Day 27 — one day left. Hardy crops only now!';
  }
}

// ---------------------------------------------------------------- main loop
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0);
  lastT = t;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

// shot mode from the URL (?shot=start|play|harvest|seasons) — used for screenshots
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(loop);

// test hooks (used by the local play-test only; harmless in the shipped game)
window.__game = {
  state: () => S,
  plant, water, harvest, shovel, refill, sellHarvest, buySeed, advanceDay, sleepToDawn,
  plotRect, plotAt, stageShot, CROPS, SEASONS,
};
