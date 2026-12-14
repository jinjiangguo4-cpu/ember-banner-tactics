// Battle state for Ember Banner Tactics: plain data, no DOM, so the same
// state can be driven by the browser UI, the screenshot staging and a
// headless AI-vs-AI simulation under Node.
import { BATTLES, CLASSES, COLS, ROWS, HERO_NAMES, FOE_NAMES } from './maps.js';
import { makeRng } from './random.js';

let nextId = 1;

export function makeUnit(cls, side, x, y) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, side, x, y,
    name: side === 'hero' ? HERO_NAMES[cls] : FOE_NAMES[cls],
    title: c.title, glyph: c.glyph,
    hp: c.hp, maxHp: c.hp, move: c.move, atk: c.atk, def: c.def,
    hit: c.hit, crit: c.crit, range: c.range, ranged: c.ranged,
    ability: c.ability, abilityCdMax: c.abilityCd, cd: 0,
    boss: !!c.boss,
    acted: false, movedTiles: 0, galloped: false,
    burn: 0, weakened: 0, shield: 0,
    px: x, py: y, flash: 0, lungeX: 0, lungeY: 0, dead: false,
  };
}

// A fresh campaign. Score and stars accumulate across the three battles;
// heroes are restored between battles (a tactics campaign, not a roguelike
// meat-grinder), but the score remembers every wound and every slow turn.
export function newCampaign(seed = 7) {
  return {
    seed, screen: 'title', battleIdx: 0, score: 0, stars: [],
    totalKills: 0, totalTurns: 0, battle: null, muted: false,
    message: '', messageT: 0,
  };
}

export function startBattle(campaign, idx) {
  const def = BATTLES[idx];
  nextId = 1;
  const units = [];
  for (const [cls, x, y] of def.heroes) units.push(makeUnit(cls, 'hero', x, y));
  for (const [cls, x, y] of def.foes) units.push(makeUnit(cls, 'foe', x, y));
  const battle = {
    idx, def, map: def.map, units,
    turn: 1, phase: 'hero', // hero -> foe -> hero ...
    selectedId: null, mode: 'idle', // idle | moved | attack | ability
    cursor: { x: def.heroes[0][1], y: def.heroes[0][2] },
    hover: null, reachable: new Map(), attackTiles: new Set(),
    log: [`${def.name}: ${def.objective}.`],
    floaters: [], particles: [], projectiles: [],
    rng: makeRng(campaign.seed * 1000 + idx * 77 + 13),
    bannerHold: 0, reinforced: false, over: null, // 'won' | 'lost'
    kills: 0, damageDealt: 0, damageTaken: 0, heals: 0,
    hint: null, shake: 0, phaseBanner: '', phaseBannerT: 0,
    startedAt: 0, elapsedMs: 0,
  };
  campaign.battle = battle;
  campaign.battleIdx = idx;
  campaign.screen = 'brief';
  return battle;
}

export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function tileAt(battle, x, y) {
  return inBounds(x, y) ? battle.map[y][x] : '.';
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => !u.dead && u.x === x && u.y === y) || null;
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export const living = (battle, side) =>
  battle.units.filter((u) => !u.dead && (!side || u.side === side));

export function logLine(battle, text) {
  battle.log.push(text);
  if (battle.log.length > 40) battle.log.splice(0, battle.log.length - 40);
}

export function bannerTile(battle) {
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (battle.map[y][x] === 'B') return { x, y };
  return null;
}
