// The rules of Ember Banner Tactics: movement over terrain, combat
// forecasts the player can trust, and resolution that explains itself.
// Every function here is pure of DOM and timers; the UI animates the
// events these functions return, and the headless simulation just reads
// the resulting state.
import { CLASSES, COLS, ROWS, TERRAIN } from './maps.js';
import { inBounds, key, living, logLine, manhattan, tileAt, unitAt, bannerTile, makeUnit } from './state.js';

export const terrainAt = (battle, x, y) => TERRAIN[tileAt(battle, x, y)];

// Dijkstra over terrain costs. Allies may be passed through but not ended
// on; enemies block a tile entirely (no slipping past a brute's shoulder).
// Returns Map "x,y" -> { x, y, cost, path: [{x,y}...] } including the start.
export function reachableTiles(battle, unit, extraMove = 0) {
  const budget = unit.move + extraMove;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > (best.get(key(cur.x, cur.y))?.cost ?? Infinity)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(battle, nx, ny).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(nx, ny);
      if (best.has(k) && best.get(k).cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(k, node);
      queue.push(node);
    }
  }
  // Cannot end on an ally's tile.
  for (const [k, node] of [...best]) {
    const occupant = unitAt(battle, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

// Weapon range from a given tile: ranged classes shoot one tile farther
// down from a hill, which is why the high ground is worth fighting for.
export function rangeFrom(battle, unit, x, y) {
  let [lo, hi] = unit.range;
  if (unit.ranged && tileAt(battle, x, y) === 'H') hi += 1;
  return [lo, hi];
}

export function canHitFrom(battle, unit, fx, fy, target) {
  const [lo, hi] = rangeFrom(battle, unit, fx, fy);
  const d = manhattan(fx, fy, target.x, target.y);
  return d >= lo && d <= hi;
}

// Every tile the unit could strike from anywhere it can reach this turn:
// the red wash behind the blue movement wash. Read at a glance, it is the
// unit's true threat area.
export function threatTiles(battle, unit) {
  const reach = reachableTiles(battle, unit);
  const tiles = new Set();
  for (const node of reach.values()) {
    const [lo, hi] = rangeFrom(battle, unit, node.x, node.y);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const d = manhattan(node.x, node.y, x, y);
      if (d >= lo && d <= hi) tiles.add(key(x, y));
    }
  }
  return tiles;
}

// The forecast panel's numbers, computed exactly the way resolution will
// roll them. notes[] explains every modifier in words, so a miss never
// feels arbitrary: the log repeats the reason after the roll.
export function forecast(battle, attacker, defender, fromX = attacker.x, fromY = attacker.y, opts = {}) {
  const notes = [];
  const defTile = terrainAt(battle, defender.x, defender.y);
  const atkTile = tileAt(battle, fromX, fromY);
  let atk = attacker.atk - (attacker.weakened > 0 ? 3 : 0);
  if (attacker.weakened > 0) notes.push('Hexed: -3 attack');
  let terrainDef = defTile.def;
  if (opts.piercing) { terrainDef = 0; notes.push('Piercing: ignores cover'); }
  let dmg = atk - defender.def - terrainDef;
  if (terrainDef > 0) notes.push(`${defTile.name} cover: -${terrainDef} damage`);
  let hit = attacker.hit - defTile.dodge;
  if (defTile.dodge > 0) notes.push(`${defTile.name} cover: -${defTile.dodge} hit`);
  if (atkTile === 'H' && tileAt(battle, defender.x, defender.y) !== 'H') {
    dmg += 1; hit += 10;
    notes.push('High ground: +1 damage, +10 hit');
  }
  const chargeTiles = opts.movedTiles ?? attacker.movedTiles;
  if (attacker.cls === 'lancer' && chargeTiles >= 3) {
    dmg += 4; notes.push(`Charge (${chargeTiles} tiles): +4 damage`);
  }
  if (defender.shield > 0) { dmg -= 3; notes.push('Shieldwall: -3 damage'); }
  if (opts.fireball) { dmg -= 2; notes.push('Fireball splash: -2 damage, sets burning'); }
  dmg = Math.max(1, dmg);
  hit = Math.max(35, Math.min(98, hit));
  const crit = attacker.crit;
  const counter = !opts.noCounter && canHitFrom(battle, defender, defender.x, defender.y, { x: fromX, y: fromY })
    ? forecastCounter(battle, defender, attacker, fromX, fromY)
    : null;
  return { dmg, hit, crit, notes, counter, kills: dmg >= defender.hp };
}

function forecastCounter(battle, defender, attacker, ax, ay) {
  const atkTile = terrainAt(battle, ax, ay);
  let dmg = defender.atk - (defender.weakened > 0 ? 3 : 0) - attacker.def - atkTile.def;
  if (tileAt(battle, defender.x, defender.y) === 'H' && tileAt(battle, ax, ay) !== 'H') dmg += 1;
  if (attacker.shield > 0) dmg -= 3;
  return {
    dmg: Math.max(1, dmg),
    hit: Math.max(35, Math.min(98, defender.hit - atkTile.dodge)),
  };
}

// --- Resolution -----------------------------------------------------------
// Each resolver returns event objects ({kind, ...}) for the UI to animate
// and log; state is already updated when it returns.

function applyDamage(battle, campaign, source, target, amount, events, why) {
  target.hp -= amount;
  target.flash = 1;
  if (source?.side === 'hero') { battle.damageDealt += amount; }
  if (target.side === 'hero') battle.damageTaken += amount;
  events.push({ kind: 'damage', unit: target, amount, why });
  if (target.hp <= 0 && !target.dead) {
    target.hp = 0;
    target.dead = true;
    if (target.side === 'foe') {
      battle.kills++;
      if (campaign) { campaign.totalKills++; campaign.score += target.boss ? 500 : 120; }
      events.push({ kind: 'kill', unit: target });
      logLine(battle, `${target.name} falls! +${target.boss ? 500 : 120} score`);
    } else {
      events.push({ kind: 'fall', unit: target });
      logLine(battle, `${target.name} is down!`);
    }
  }
}

// One strike (no counter). Returns true if it connected.
function strike(battle, campaign, attacker, defender, events, opts = {}) {
  const f = forecast(battle, attacker, defender, attacker.x, attacker.y, { ...opts, noCounter: true });
  const roll = battle.rng.roll100();
  if (roll > f.hit) {
    const cover = f.notes.find((n) => n.includes('cover')) || 'the shot goes wide';
    events.push({ kind: 'miss', unit: defender, attacker, reason: cover });
    logLine(battle, `${attacker.name} misses ${defender.name} (${roll} > ${f.hit} hit - ${cover}).`);
    return false;
  }
  let dmg = f.dmg;
  const crit = battle.rng.roll100() <= f.crit;
  if (crit) dmg = Math.round(dmg * 1.6);
  events.push({ kind: 'hit', unit: defender, attacker, crit });
  logLine(battle, `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' - CRITICAL!' : ''} (${defender.hp - dmg > 0 ? defender.hp - dmg : 0}/${defender.maxHp} HP left).`);
  applyDamage(battle, campaign, attacker, defender, dmg, events, crit ? 'crit' : 'hit');
  if (attacker.cls === 'hexer' && !defender.dead) {
    defender.weakened = 2;
    events.push({ kind: 'status', unit: defender, text: 'HEXED -3 ATK' });
    logLine(battle, `${defender.name} is hexed: -3 attack for 2 turns.`);
  }
  if (opts.fireball && !defender.dead) {
    defender.burn = 2;
    events.push({ kind: 'status', unit: defender, text: 'BURNING' });
  }
  return true;
}

// A full attack action: strike, then the defender's counter if it lives
// and the attacker stands inside its range.
export function resolveAttack(battle, campaign, attacker, defender, opts = {}) {
  const events = [];
  strike(battle, campaign, attacker, defender, events, opts);
  if (!defender.dead && !opts.noCounter &&
      canHitFrom(battle, defender, defender.x, defender.y, attacker)) {
    events.push({ kind: 'counter', unit: attacker, attacker: defender });
    logLine(battle, `${defender.name} counterattacks!`);
    strike(battle, campaign, defender, attacker, events, { noCounter: true });
  }
  attacker.acted = true;
  checkBattleEnd(battle, campaign);
  return events;
}

export function moveUnit(battle, unit, node) {
  const tiles = node.path.length - 1;
  unit.x = node.x; unit.y = node.y;
  unit.movedTiles += tiles;
  return node.path;
}

// --- Abilities ------------------------------------------------------------
export function abilityTargets(battle, unit) {
  if (!unit.ability || unit.cd > 0) return [];
  const foes = living(battle, unit.side === 'hero' ? 'foe' : 'hero');
  const allies = living(battle, unit.side);
  switch (unit.cls) {
    case 'archer': // Piercing Shot, range 2-4
      return foes.filter((t) => { const d = manhattan(unit.x, unit.y, t.x, t.y); return d >= 2 && d <= 4; });
    case 'mage': // Fireball centre, range 2-3 (any tile in range is a centre)
      return foes.filter((t) => { const d = manhattan(unit.x, unit.y, t.x, t.y); return d >= 2 && d <= 3; });
    case 'cleric': // Mend, allies at range 0-2 who are hurt
      return allies.filter((t) => manhattan(unit.x, unit.y, t.x, t.y) <= 2 && t.hp < t.maxHp);
    default:
      return [];
  }
}

export function fireballTiles(battle, cx, cy) {
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
    .filter((t) => inBounds(t.x, t.y));
}

export function resolveAbility(battle, campaign, unit, target = null) {
  const events = [];
  unit.cd = unit.abilityCdMax;
  if (unit.cls === 'knight') { // Shieldwall
    const guarded = living(battle, unit.side)
      .filter((a) => manhattan(unit.x, unit.y, a.x, a.y) <= 1);
    for (const a of guarded) {
      a.shield = 2;
      events.push({ kind: 'status', unit: a, text: 'SHIELDED' });
    }
    logLine(battle, `${unit.name} raises Shieldwall over ${guarded.length} ${guarded.length === 1 ? 'ally' : 'allies'} (-3 damage taken).`);
    unit.acted = true;
  } else if (unit.cls === 'lancer') { // Gallop: move again, action kept
    unit.galloped = true;
    events.push({ kind: 'status', unit, text: 'GALLOP!' });
    logLine(battle, `${unit.name} gallops - she may move again before striking.`);
  } else if (unit.cls === 'archer' && target) {
    logLine(battle, `${unit.name} looses a Piercing Shot!`);
    events.push(...resolveAttack(battle, campaign, unit, target, { piercing: true, noCounter: true }));
  } else if (unit.cls === 'mage' && target) {
    logLine(battle, `${unit.name} hurls a Fireball!`);
    events.push({ kind: 'fireball', x: target.x, y: target.y });
    const tiles = fireballTiles(battle, target.x, target.y);
    for (const t of tiles) {
      const victim = unitAt(battle, t.x, t.y);
      if (victim && victim.id !== unit.id) {
        strike(battle, campaign, unit, victim, events, { fireball: true, noCounter: true });
      }
    }
    unit.acted = true;
    checkBattleEnd(battle, campaign);
  } else if (unit.cls === 'cleric' && target) {
    const healed = Math.min(13, target.maxHp - target.hp);
    target.hp += healed;
    battle.heals += healed;
    if (campaign) campaign.score += healed * 2;
    events.push({ kind: 'heal', unit: target, amount: healed });
    logLine(battle, `${unit.name} mends ${target.name} for ${healed} HP.`);
    unit.acted = true;
  } else if (unit.cls === 'warden') { // Slam
    const victims = living(battle, 'hero')
      .filter((h) => manhattan(unit.x, unit.y, h.x, h.y) <= 1);
    logLine(battle, `The Warden slams the ground!`);
    events.push({ kind: 'fireball', x: unit.x, y: unit.y });
    for (const v of victims) {
      const dmg = Math.max(1, 9 - v.def - (v.shield > 0 ? 3 : 0));
      logLine(battle, `Slam hits ${v.name} for ${dmg}.`);
      applyDamage(battle, campaign, unit, v, dmg, events, 'slam');
    }
    unit.acted = true;
    checkBattleEnd(battle, campaign);
  }
  return events;
}

// --- Turn structure -------------------------------------------------------
export function checkBattleEnd(battle, campaign) {
  if (battle.over) return battle.over;
  const heroes = living(battle, 'hero');
  const foes = living(battle, 'foe');
  if (heroes.length === 0) {
    battle.over = 'lost';
    logLine(battle, 'The squad has fallen...');
  } else if (foes.length === 0) {
    battle.over = 'won';
    logLine(battle, 'Every foe defeated - the field is yours!');
  }
  if (battle.over === 'won' && campaign) awardBattleScore(battle, campaign);
  return battle.over;
}

function awardBattleScore(battle, campaign) {
  const heroes = living(battle, 'hero');
  const hpLeft = heroes.reduce((s, u) => s + u.hp, 0);
  const parBonus = Math.max(0, (battle.def.par + 3 - battle.turn)) * 60;
  const bonus = 400 + hpLeft * 4 + parBonus;
  campaign.score += bonus;
  const stars = battle.turn <= battle.def.par && heroes.length === 5 ? 3
    : heroes.length >= 4 ? 2 : 1;
  campaign.stars[battle.idx] = stars;
  battle.winBonus = bonus;
  battle.winStars = stars;
  logLine(battle, `Victory bonus +${bonus} (survivors, speed). ${stars} star${stars > 1 ? 's' : ''}!`);
}

// Start-of-phase upkeep for one side: cooldowns tick, burning bites,
// hexes and shields fade, acted flags reset.
export function beginPhase(battle, campaign, side) {
  const events = [];
  for (const u of living(battle, side)) {
    u.acted = false;
    u.movedTiles = 0;
    u.galloped = false;
    if (u.cd > 0) u.cd--;
    if (u.burn > 0) {
      u.burn--;
      logLine(battle, `${u.name} burns for 3.`);
      applyDamage(battle, campaign, null, u, 3, events, 'burn');
    }
    if (u.weakened > 0) u.weakened--;
    if (u.shield > 0) u.shield--;
  }
  checkBattleEnd(battle, campaign);
  return events;
}

// Called when the hero phase ends: banner-hold bookkeeping and the
// battle-2 ambush. Returns events (reinforcements appear with a banner).
export function endHeroPhase(battle, campaign) {
  const events = [];
  const banner = bannerTile(battle);
  if (banner) {
    const holder = unitAt(battle, banner.x, banner.y);
    if (holder && holder.side === 'hero') {
      battle.bannerHold++;
      logLine(battle, `${holder.name} holds the Ember Banner (${battle.bannerHold}/2 turns).`);
      events.push({ kind: 'status', unit: holder, text: `BANNER ${battle.bannerHold}/2` });
      if (battle.bannerHold >= 2 && !battle.over) {
        battle.over = 'won';
        logLine(battle, 'The banner is held - the Warden yields the hill!');
        if (campaign) awardBattleScore(battle, campaign);
      }
    } else if (battle.bannerHold > 0) {
      battle.bannerHold = 0;
      logLine(battle, 'The banner is abandoned - the hold is broken.');
    }
  }
  return events;
}

export function maybeReinforcements(battle) {
  const r = battle.def.reinforcements;
  if (!r || battle.reinforced || battle.turn < r.turn) return [];
  battle.reinforced = true;
  const events = [{ kind: 'reinforcements' }];
  for (const [cls, x, y] of r.units) {
    // If the entry tile is occupied, step to the nearest free neighbour.
    let spot = { x, y };
    if (unitAt(battle, x, y)) {
      outer: for (let d = 1; d < 4; d++)
        for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
          const nx = x + dx, ny = y + dy;
          if (inBounds(nx, ny) && !unitAt(battle, nx, ny) &&
              Number.isFinite(terrainAt(battle, nx, ny).cost)) {
            spot = { x: nx, y: ny }; break outer;
          }
        }
    }
    const u = makeUnit(cls, 'foe', spot.x, spot.y);
    u.acted = true; // they arrive, they do not also strike this turn
    battle.units.push(u);
    events.push({ kind: 'status', unit: u, text: 'AMBUSH!' });
  }
  logLine(battle, 'Reinforcements slip in behind you!');
  return events;
}

export { CLASSES };
