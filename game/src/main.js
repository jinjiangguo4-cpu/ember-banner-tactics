// Ember Banner Tactics - main controller. Owns the campaign, translates
// input intents into orders, animates the events the rules return, and
// runs the enemy phase one foe at a time so the player can watch the AI
// think. All game truth lives in state.js/rules.js/ai.js; this file is
// choreography.
import { newCampaign, startBattle, living, unitAt, unitById, key, manhattan } from './state.js';
import {
  reachableTiles, threatTiles, canHitFrom, forecast, resolveAttack,
  resolveAbility, moveUnit, beginPhase, endHeroPhase, maybeReinforcements,
  checkBattleEnd, fireballTiles, terrainAt,
} from './rules.js';
import { chooseOrder } from './ai.js';
import { drawGame, tileCenter, VIEW } from './render.js';
import { attachInput } from './input.js';
import { initAudio, setMuted, sfx } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shotName = params.get('shot');

const campaign = newCampaign(seed);
let busy = false;          // an animation / enemy phase is running
let instant = !!shotName;  // screenshot staging: no waiting on timers
const transform = { scale: 1, ox: 0, oy: 0 };

const sleep = (ms) => new Promise((r) => setTimeout(r, instant ? 0 : ms));
const battle = () => campaign.battle;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  transform.scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  transform.ox = (canvas.width - VIEW.w * transform.scale) / 2;
  transform.oy = (canvas.height - VIEW.h * transform.scale) / 2;
}
addEventListener('resize', resize);
resize();

function announce(text) { if (statusEl) statusEl.textContent = text; }

function beginBattle(idx) {
  campaign.scoreAtStart = campaign.score;
  const b = startBattle(campaign, idx);
  for (const u of b.units) { u.hasMoved = false; }
  return b;
}
beginBattle(0);
campaign.screen = 'title'; // startBattle lands on the brief; the title comes first

// --- Selection and previews -------------------------------------------------
function selected() {
  const b = battle();
  return b?.selectedId ? unitById(b, b.selectedId) : null;
}

// Best tile to strike `target` from, among everywhere the unit can stand
// this turn. This is what lets a player click a foe directly: the hero
// rides to the best firing tile, then strikes, forecast shown throughout.
function bestDestFor(b, unit, target, kind) {
  let best = null;
  for (const node of b.reachable.values()) {
    let ok = false, opts = {};
    const d = manhattan(node.x, node.y, target.x, target.y);
    if (kind === 'attack') ok = canHitFrom(b, unit, node.x, node.y, target);
    else if (kind === 'Piercing Shot') { ok = d >= 2 && d <= 4; opts = { piercing: true, noCounter: true }; }
    else if (kind === 'Fireball') { ok = d >= 2 && d <= 3; opts = { fireball: true, noCounter: true }; }
    else if (kind === 'Mend') ok = d <= 2;
    if (!ok) continue;
    let score;
    if (kind === 'Mend') score = -node.cost;
    else {
      const f = forecast(b, unit, target, node.x, node.y,
        { ...opts, movedTiles: unit.movedTiles + node.path.length - 1 });
      score = f.dmg * f.hit - (f.counter ? f.counter.dmg * f.counter.hit * 0.7 : 0)
        + terrainAt(b, node.x, node.y).def * 18 - node.cost * 2;
    }
    if (!best || score > best.score) best = { node, score };
  }
  return best?.node || null;
}

function refreshPreviews() {
  const b = battle();
  const u = selected();
  b.strikeable = new Map();
  b.abilityDests = new Map();
  b.abilityTiles = new Set();
  if (!u || u.dead || u.acted || b.phase !== 'hero' || b.over) {
    b.reachable = new Map();
    b.attackTiles = new Set();
    updateForecast();
    return;
  }
  const canMove = !u.hasMoved || u.gallopMove;
  b.reachable = canMove
    ? reachableTiles(b, u, u.moveBonus || 0)
    : new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [{ x: u.x, y: u.y }] }]]);
  b.attackTiles = new Set();
  for (const node of b.reachable.values()) {
    // Threat wash from this standing tile (rangeFrom via threatTiles on a
    // temporarily-placed unit would mutate state; compute directly).
    const hi = u.range[1] + (u.ranged && b.map[node.y][node.x] === 'H' ? 1 : 0);
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      const d = manhattan(node.x, node.y, x, y);
      if (d >= u.range[0] && d <= hi) b.attackTiles.add(key(x, y));
    }
  }
  for (const foe of living(b, 'foe')) {
    const dest = bestDestFor(b, u, foe, 'attack');
    if (dest) b.strikeable.set(foe.id, dest);
  }
  if (b.mode === 'ability' && u.ability && u.cd === 0) {
    const targets = u.cls === 'cleric' ? living(b, 'hero') : living(b, 'foe');
    for (const t of targets) {
      if (u.cls === 'cleric' && t.hp >= t.maxHp) continue;
      const dest = bestDestFor(b, u, t, u.ability);
      if (dest) {
        b.abilityDests.set(t.id, dest);
        b.abilityTiles.add(key(t.x, t.y));
        if (u.ability === 'Fireball')
          for (const tile of fireballTiles(b, t.x, t.y)) b.abilityTiles.add(key(tile.x, tile.y));
      }
    }
  }
  updateForecast();
}

function updateForecast() {
  const b = battle();
  const u = selected();
  b.forecastView = null;
  if (!u || u.acted || b.phase !== 'hero' || !b.hover) return;
  const target = unitAt(b, b.hover.x, b.hover.y);
  if (!target || target.id === u.id) return;
  if (b.mode === 'ability' && b.abilityDests?.has(target.id)) {
    const dest = b.abilityDests.get(target.id);
    const movedTiles = u.movedTiles + dest.path.length - 1;
    if (u.ability === 'Mend') {
      const healed = Math.min(13, target.maxHp - target.hp);
      b.forecastView = {
        attacker: u, defender: target, label: 'MEND FORECAST', heal: healed,
        f: { dmg: healed, hit: 100, crit: 0, counter: null, kills: false,
          notes: [`Restores ${healed} HP`, 'No counterattack'] },
      };
    } else {
      const opts = u.ability === 'Piercing Shot'
        ? { piercing: true, noCounter: true }
        : { fireball: true, noCounter: true };
      const f = forecast(b, u, target, dest.x, dest.y, { ...opts, movedTiles });
      if (u.ability === 'Fireball') {
        const splash = fireballTiles(b, target.x, target.y)
          .map((t) => unitAt(b, t.x, t.y))
          .filter((v) => v && v.id !== u.id)
          .map((v) => v.name).join(', ');
        f.notes = [...f.notes, `Splash hits: ${splash || 'nobody else'}`];
      }
      b.forecastView = { attacker: u, defender: target, f, label: `${u.ability.toUpperCase()} FORECAST` };
    }
    return;
  }
  if (target.side !== 'foe') return;
  const dest = b.strikeable?.get(target.id);
  if (!dest) return;
  const f = forecast(b, u, target, dest.x, dest.y,
    { movedTiles: u.movedTiles + dest.path.length - 1 });
  b.forecastView = { attacker: u, defender: target, f, label: 'COMBAT FORECAST' };
}

function selectHero(u, quiet = false) {
  const b = battle();
  b.selectedId = u ? u.id : null;
  b.mode = 'idle';
  b.hint = null;
  if (u) {
    b.cursor = { x: u.x, y: u.y };
    if (!quiet) sfx.select();
    announce(`${u.name}, ${u.title}, ${u.hp} of ${u.maxHp} HP. Blue tiles are movement, red fringe is weapon reach.`);
  }
  refreshPreviews();
}

function selectNextHero() {
  const b = battle();
  const ready = living(b, 'hero').filter((u) => !u.acted);
  if (!ready.length) { selectHero(null, true); return; }
  const cur = selected();
  const idx = cur ? ready.findIndex((u) => u.id === cur.id) : -1;
  selectHero(ready[(idx + 1) % ready.length]);
}

// --- Animation of rule events ----------------------------------------------
function floater(unit, text, color, size = 21) {
  const c = tileCenter(unit.x, unit.y);
  battle().floaters.push({
    x: c.x, y: c.y - 34, text, color, size, life: 1.15,
  });
}

function burst(x, y, color, n = 16, speed = 130) {
  const b = battle();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    b.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50,
      r: 2.5 + Math.random() * 3.5, color, life: 0.55 + Math.random() * 0.4,
    });
  }
}

async function animatePath(unit, path) {
  if (!path || path.length < 2 || instant) {
    unit.px = unit.x; unit.py = unit.y;
    return;
  }
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    sfx.step();
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * (s / steps);
      unit.py = from.y + (to.y - from.y) * (s / steps);
      await sleep(16);
    }
  }
  unit.px = unit.x; unit.py = unit.y;
}

async function animateEvents(events, actor) {
  const b = battle();
  for (const ev of events) {
    if (ev.kind === 'hit' || ev.kind === 'miss' || ev.kind === 'counter') {
      const attacker = ev.attacker || actor;
      if (attacker && ev.unit) {
        if (attacker.ranged) {
          const a = tileCenter(attacker.x, attacker.y);
          const t = tileCenter(ev.unit.x, ev.unit.y);
          const color = attacker.cls === 'mage' ? '#ff9a3c'
            : attacker.cls === 'hexer' ? '#b07dff' : '#ffe9a8';
          b.projectiles.push({ x: a.x, y: a.y - 18, tx: t.x, ty: t.y - 14, vx: 0, vy: 0, r: attacker.cls === 'mage' ? 7 : 4, color, t: 0 });
          attacker.cls === 'mage' || attacker.cls === 'hexer' ? sfx.magic() : sfx.bow();
          await sleep(240);
          b.projectiles.length = 0;
        } else {
          const dx = Math.sign(ev.unit.x - attacker.x) * 13;
          const dy = Math.sign(ev.unit.y - attacker.y) * 13;
          attacker.lungeX = dx; attacker.lungeY = dy;
          sfx.sword();
          await sleep(150);
          attacker.lungeX = 0; attacker.lungeY = 0;
        }
      }
      if (ev.kind === 'miss') {
        floater(ev.unit, 'MISS', '#cfd6de', 20);
        const reason = (ev.reason || '').replace(/:.*/, '');
        if (reason && reason !== 'the shot goes wide')
          setTimeout(() => floater(ev.unit, reason.toUpperCase(), '#9fb4cc', 13), instant ? 0 : 260);
        sfx.miss();
        await sleep(300);
      }
      if (ev.crit) { floater(ev.unit, 'CRITICAL!', '#ffd24a', 24); sfx.crit(); b.shake = Math.max(b.shake, 0.6); }
    } else if (ev.kind === 'damage') {
      floater(ev.unit, `-${ev.amount}`, ev.why === 'crit' ? '#ffd24a' : '#ff8a7a', ev.why === 'crit' ? 30 : 25);
      const c = tileCenter(ev.unit.x, ev.unit.y);
      burst(c.x, c.y - 12, '#e5484d', 10, 100);
      await sleep(280);
    } else if (ev.kind === 'heal') {
      floater(ev.unit, `+${ev.amount} HP`, '#7dffb0', 24);
      const c = tileCenter(ev.unit.x, ev.unit.y);
      burst(c.x, c.y - 16, '#7dffb0', 18, 80);
      sfx.heal();
      await sleep(360);
    } else if (ev.kind === 'status') {
      floater(ev.unit, ev.text, '#f0b84a', 16);
      await sleep(220);
    } else if (ev.kind === 'kill' || ev.kind === 'fall') {
      floater(ev.unit, ev.kind === 'kill' ? 'DEFEATED!' : 'DOWN!', '#ffd24a', 22);
      const c = tileCenter(ev.unit.x, ev.unit.y);
      burst(c.x, c.y - 10, ev.kind === 'kill' ? '#f0b84a' : '#8a93a6', 26, 170);
      sfx.fall();
      await sleep(420);
    } else if (ev.kind === 'fireball') {
      const c = tileCenter(ev.x, ev.y);
      burst(c.x, c.y - 10, '#ff9a3c', 42, 240);
      burst(c.x, c.y - 10, '#ffd24a', 24, 160);
      b.shake = 1;
      sfx.fireball();
      await sleep(420);
    } else if (ev.kind === 'reinforcements') {
      b.phaseBanner = 'AMBUSH!';
      b.phaseBannerT = 1.1;
      sfx.horn();
      await sleep(800);
    }
  }
}

async function afterAction() {
  const b = battle();
  refreshPreviews();
  if (b.over) { await showEnd(); return; }
  const ready = living(b, 'hero').filter((u) => !u.acted);
  if (b.phase === 'hero' && ready.length === 0) {
    await sleep(320);
    await endTurn();
  } else if (selected()?.acted) {
    selectNextHero();
  }
}

async function showEnd() {
  const b = battle();
  await sleep(650);
  campaign.screen = 'end';
  if (b.over === 'won') sfx.victory(); else sfx.defeat();
  announce(b.over === 'won' ? `Victory in ${b.turn} turns. Score ${campaign.score}.` : 'Defeat. Press Enter to retry.');
}

// --- Orders ------------------------------------------------------------------
async function executeMove(unit, node) {
  const b = battle();
  const path = moveUnit(b, unit, node);
  unit.hasMoved = true;
  unit.gallopMove = false;
  await animatePath(unit, path);
}

async function orderAttack(unit, target) {
  if (busy) return;
  busy = true;
  const b = battle();
  const dest = b.strikeable.get(target.id);
  if (dest && (dest.x !== unit.x || dest.y !== unit.y)) await executeMove(unit, dest);
  const events = resolveAttack(b, campaign, unit, target);
  await animateEvents(events, unit);
  busy = false;
  await afterAction();
}

async function orderAbility(unit, target = null) {
  if (busy) return;
  const b = battle();
  if (unit.cls === 'lancer' && !target) {
    // Gallop: ride again (or farther). The action itself is kept.
    unit.cd = unit.abilityCdMax;
    if (unit.hasMoved) unit.gallopMove = true;
    else unit.moveBonus = 3;
    b.mode = 'idle';
    floater(unit, 'GALLOP!', '#f0b84a', 20);
    sfx.horn();
    refreshPreviews();
    return;
  }
  busy = true;
  if (target) {
    const dest = b.abilityDests.get(target.id);
    if (dest && (dest.x !== unit.x || dest.y !== unit.y)) await executeMove(unit, dest);
  }
  const events = resolveAbility(b, campaign, unit, target);
  if (unit.cls === 'knight') sfx.shield();
  await animateEvents(events, unit);
  b.mode = 'idle';
  busy = false;
  await afterAction();
}

async function orderMoveOnly(unit, node) {
  if (busy) return;
  busy = true;
  await executeMove(unit, node);
  busy = false;
  refreshPreviews();
  // If nothing is in reach and no ability helps, waiting is implied only
  // when the player asks; they may still Gallop or Shieldwall from here.
  announce(`${unit.name} moved. Click a red-ringed foe to strike, Q for ability, W to wait.`);
}

function orderWait(unit) {
  unit.acted = true;
  floater(unit, 'WAIT', '#cfd6de', 15);
  afterAction();
}

function useAbilityButton() {
  const b = battle();
  const u = selected();
  if (!u || u.acted || u.cd > 0 || !u.ability || busy) return;
  if (u.cls === 'knight' || u.cls === 'lancer') { orderAbility(u); return; }
  b.mode = b.mode === 'ability' ? 'idle' : 'ability';
  sfx.select();
  refreshPreviews();
  announce(b.mode === 'ability'
    ? `${u.ability}: click a gold-highlighted target.`
    : 'Ability cancelled.');
}

function useHint() {
  const b = battle();
  const u = selected();
  if (!u || u.acted || busy) return;
  const order = chooseOrder(b, u);
  if (!order) return;
  b.hint = { from: { x: u.x, y: u.y }, to: { x: order.dest.x, y: order.dest.y } };
  b.hover = order.target ? { x: order.target.x, y: order.target.y }
    : { x: order.dest.x, y: order.dest.y };
  b.cursor = { ...b.hover };
  const what = order.ability ? `use ${order.ability}${order.target ? ` on ${order.target.name}` : ''}`
    : order.target ? `strike ${order.target.name}` : 'reposition there';
  announce(`Advisor: move ${u.name} to the marked tile and ${what}.`);
  refreshPreviews();
  setTimeout(() => { b.hint = null; }, instant ? 60000 : 4200);
}

// --- Enemy phase ---------------------------------------------------------------
async function endTurn() {
  const b = battle();
  if (busy || b.phase !== 'hero' || b.over || campaign.screen !== 'play') return;
  busy = true;
  selectHero(null, true);
  const bannerEvents = endHeroPhase(b, campaign);
  await animateEvents(bannerEvents, null);
  if (b.over) { busy = false; await showEnd(); return; }
  b.phase = 'foe';
  b.phaseBanner = 'ENEMY TURN';
  b.phaseBannerT = 1.0;
  sfx.horn();
  await sleep(750);
  await animateEvents(beginPhase(b, campaign, 'foe'), null);
  await animateEvents(maybeReinforcements(b), null);
  if (b.over) { busy = false; await showEnd(); return; }

  for (const foe of living(b, 'foe')) {
    if (b.over) break;
    if (foe.dead || foe.acted) continue;
    const order = chooseOrder(b, foe);
    if (!order) { foe.acted = true; continue; }
    if (order.dest.x !== foe.x || order.dest.y !== foe.y) {
      const path = moveUnit(b, foe, order.dest);
      await animatePath(foe, path);
    }
    if (order.ability === 'Slam') {
      await animateEvents(resolveAbility(b, campaign, foe), foe);
    } else if (order.target && !order.target.dead) {
      const events = resolveAttack(b, campaign, foe, order.target);
      await animateEvents(events, foe);
    } else {
      foe.acted = true;
    }
    await sleep(230);
  }
  checkBattleEnd(b, campaign);
  if (b.over) { busy = false; await showEnd(); return; }

  b.turn++;
  campaign.totalTurns++;
  b.phase = 'hero';
  b.phaseBanner = `TURN ${b.turn} — YOUR MOVE`;
  b.phaseBannerT = 1.0;
  await sleep(650);
  for (const u of b.units) { u.hasMoved = false; u.moveBonus = 0; u.gallopMove = false; }
  await animateEvents(beginPhase(b, campaign, 'hero'), null);
  busy = false;
  if (b.over) { await showEnd(); return; }
  selectNextHero();
  announce(`Turn ${b.turn}. ${living(b, 'foe').length} foes remain.`);
}

// --- Screen flow -----------------------------------------------------------------
function advanceScreen() {
  initAudio();
  const b = battle();
  if (campaign.screen === 'title') {
    campaign.screen = 'brief';
    sfx.horn();
  } else if (campaign.screen === 'brief') {
    campaign.screen = 'play';
    b.phaseBanner = 'YOUR MOVE';
    b.phaseBannerT = 0.9;
    selectNextHero();
  } else if (campaign.screen === 'end') {
    if (b.over === 'won' && b.idx < 2) {
      beginBattle(b.idx + 1);
    } else if (b.over === 'won') {
      campaign.score = 0; campaign.stars = []; campaign.totalKills = 0;
      beginBattle(0);
      campaign.screen = 'title';
      return;
    } else {
      campaign.score = campaign.scoreAtStart;
      beginBattle(b.idx);
    }
    campaign.screen = 'brief';
  }
}

function restartBattle() {
  if (busy || campaign.screen !== 'play') return;
  campaign.score = campaign.scoreAtStart;
  beginBattle(battle().idx);
  campaign.screen = 'brief';
}

// --- Input intents -----------------------------------------------------------------
function onTile(tile) {
  initAudio();
  if (campaign.screen !== 'play') { advanceScreen(); return; }
  const b = battle();
  if (busy || b.phase !== 'hero' || b.over || !tile) return;
  b.cursor = { ...tile };
  b.hover = { ...tile };
  const clicked = unitAt(b, tile.x, tile.y);
  const u = selected();
  if (u && !u.acted) {
    if (b.mode === 'ability' && clicked && b.abilityDests.has(clicked.id)) {
      orderAbility(u, clicked);
      return;
    }
    if (clicked && clicked.side === 'foe' && b.strikeable.has(clicked.id)) {
      orderAttack(u, clicked);
      return;
    }
    if (clicked && clicked.id === u.id) return; // Wait is W / the button, not a stray click
    const node = b.reachable.get(key(tile.x, tile.y));
    if (node && (node.x !== u.x || node.y !== u.y)) {
      orderMoveOnly(u, node);
      return;
    }
  }
  if (clicked && clicked.side === 'hero' && !clicked.acted) selectHero(clicked);
  else if (clicked) { b.selectedId = clicked.id; b.mode = 'idle'; refreshPreviews(); }
}

function onButton(id) {
  initAudio();
  if (campaign.screen !== 'play' || busy) return;
  const u = selected();
  if (id === 'end') endTurn();
  else if (id === 'ability') useAbilityButton();
  else if (id === 'wait' && u && !u.acted) orderWait(u);
  else if (id === 'hint') useHint();
}

function onKey(action) {
  initAudio();
  if (action === 'mute') {
    campaign.muted = !campaign.muted;
    setMuted(campaign.muted);
    announce(campaign.muted ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (campaign.screen !== 'play') {
    if (action === 'confirm') advanceScreen();
    return;
  }
  const b = battle();
  if (busy || b.phase !== 'hero') return;
  const dirs = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  if (dirs[action]) {
    const [dx, dy] = dirs[action];
    b.cursor = {
      x: Math.max(0, Math.min(11, b.cursor.x + dx)),
      y: Math.max(0, Math.min(8, b.cursor.y + dy)),
    };
    b.hover = { ...b.cursor };
    refreshPreviews();
  } else if (action === 'confirm') onTile({ ...b.cursor });
  else if (action === 'next-hero') selectNextHero();
  else if (action === 'end-turn') endTurn();
  else if (action === 'ability') useAbilityButton();
  else if (action === 'wait') { const u = selected(); if (u && !u.acted) orderWait(u); }
  else if (action === 'hint') useHint();
  else if (action === 'restart') restartBattle();
  else if (action === 'cancel') {
    if (b.mode === 'ability') { b.mode = 'idle'; refreshPreviews(); }
    else selectHero(null, true);
  }
}

attachInput(canvas, {
  tile: onTile,
  button: onButton,
  key: onKey,
  hover(tile) {
    const b = battle();
    if (!b || campaign.screen !== 'play') return;
    b.hover = tile;
    if (tile) b.cursor = { ...tile };
    refreshPreviews();
  },
}, () => transform, () => battle());

// --- Frame loop -----------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const b = battle();
  if (b && !shotName) {
    b.elapsedMs += dt * 1000;
    for (const f of b.floaters) { f.y -= dt * 42; f.life -= dt; }
    b.floaters = b.floaters.filter((f) => f.life > 0);
    for (const p of b.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt;
    }
    b.particles = b.particles.filter((p) => p.life > 0);
    for (const pr of b.projectiles) {
      pr.t += dt * 4.2;
      const t = Math.min(1, pr.t);
      const sx = pr.x, sy = pr.y;
      pr.vx = (pr.tx - sx) * 6; pr.vy = (pr.ty - sy) * 6;
      pr.x += (pr.tx - pr.x) * Math.min(1, dt * 9);
      pr.y += (pr.ty - pr.y) * Math.min(1, dt * 9) - Math.sin(t * Math.PI) * dt * 60;
    }
    for (const u of b.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 2.4);
    if (b.phaseBannerT > 0) b.phaseBannerT -= dt;
    if (b.shake > 0) b.shake = Math.max(0, b.shake - dt * 2.2);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b0e16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(transform.scale, 0, 0, transform.scale, transform.ox, transform.oy);
  drawGame(ctx, campaign, shotName ? 1200 : now);
  requestAnimationFrame(frame);
}

// Screenshot staging (?shot=cover|fireball|warden|victory) drives the real
// rules into each moment; see shots.js. Normal play never takes this path.
if (shotName) {
  applyShot(shotName, {
    campaign, beginBattle, selectHero, refreshPreviews,
    setScreen: (s) => { campaign.screen = s; },
  });
  refreshPreviews();
}
requestAnimationFrame(frame);

// A small handle for automated play-testing and curious players in the
// console; it exposes state and the same intents the UI uses, nothing more.
window.__ember = {
  campaign, battle, onTile, onKey, onButton, selectHero, endTurn,
  summary() {
    const b = battle();
    return {
      screen: campaign.screen, battle: b.idx + 1, turn: b.turn, phase: b.phase,
      score: campaign.score, over: b.over,
      heroes: living(b, 'hero').map((u) => `${u.name} ${u.hp}hp @${u.x},${u.y}${u.acted ? ' acted' : ''}`),
      foes: living(b, 'foe').map((u) => `${u.name} ${u.hp}hp @${u.x},${u.y}`),
      log: b.log.slice(-5),
    };
  },
};
