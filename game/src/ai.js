// The enemy brain of Ember Banner Tactics - and, pointed the other way,
// the player's Hint button and the headless balance simulation. For each
// unit it weighs every tile it can reach against every target it could
// strike from there: expected damage, the kill, the counterattack it
// would eat, the cover it would stand in, and how exposed it ends up.
// It is greedy and one turn deep, which makes it dangerous but beatable:
// bait it onto open ground, then punish it.
import { living, manhattan, tileAt } from './state.js';
import { abilityTargets, canHitFrom, fireballTiles, forecast, reachableTiles, terrainAt } from './rules.js';

const foeSide = (unit) => (unit.side === 'hero' ? 'foe' : 'hero');

// How much a target is worth beyond its hit points: healers and mages die
// first in any sane war, the boss is worth a fortune.
function targetValue(t) {
  const base = { cleric: 26, mage: 22, archer: 16, lancer: 14, knight: 8,
    hexer: 20, deadeye: 16, skirmisher: 12, brute: 8, warden: 60 }[t.cls] || 10;
  return base + (t.maxHp - t.hp) * 0.7; // finish the wounded
}

function exposure(battle, unit, x, y) {
  // Rough incoming threat: enemies who could reach-and-strike this tile.
  let threat = 0;
  for (const e of living(battle, foeSide(unit))) {
    const d = manhattan(x, y, e.x, e.y);
    if (d <= e.move + e.range[1]) threat += Math.max(0, e.atk - unit.def);
  }
  return threat;
}

// Score one candidate order. Exported for the simulation's diagnostics.
export function scoreOrder(battle, unit, dest, target, opts = {}) {
  let score = 0;
  const terr = terrainAt(battle, dest.x, dest.y);
  score += terr.def * 2.2 + terr.dodge * 0.12; // stand in cover
  if (tileAt(battle, dest.x, dest.y) === 'H') score += 3;
  if (tileAt(battle, dest.x, dest.y) === 'B' && unit.side === 'hero') score += 55;
  score -= exposure(battle, unit, dest.x, dest.y) *
    (unit.hp < unit.maxHp * 0.4 ? 0.7 : unit.side === 'hero' ? 0.42 : 0.3);
  if (target) {
    const movedTiles = dest.path.length - 1;
    const f = forecast(battle, unit, target, dest.x, dest.y,
      { ...opts, movedTiles });
    const expected = f.dmg * (f.hit / 100) * (1 + f.crit / 100 * 0.6);
    score += expected * 3.2 + targetValue(target) * (f.hit / 100);
    if (f.dmg >= target.hp) score += 46 * (f.hit / 100); // the kill
    if (f.counter) score -= f.counter.dmg * (f.counter.hit / 100) * 2.6;
    if (unit.cls === 'hexer') score += 7; // the curse is value too
  } else {
    // No strike available: close the distance, preferring the nearest foe
    // and (for heroes in battle 3) the banner.
    const foes = living(battle, foeSide(unit));
    const nearest = Math.min(...foes.map((t) => manhattan(dest.x, dest.y, t.x, t.y)));
    score -= nearest * 2.4;
    if (unit.ranged) score -= Math.max(0, 2 - nearest) * 9; // keep bow distance
  }
  // A wounded cleric's mend outranks a weak smite; handled by caller.
  score += battle.rng.next() * 0.6; // tie-break jitter, seeded
  return score;
}

// Choose one unit's whole order: { dest, target, ability, score }.
// dest is a reachableTiles node; target may be null (move / wait).
export function chooseOrder(battle, unit) {
  // Cleric: mend the most wounded reachable ally when it matters.
  if (unit.cls === 'cleric' && unit.cd === 0) {
    const reach = reachableTiles(battle, unit);
    let best = null;
    for (const node of reach.values()) {
      for (const ally of living(battle, unit.side)) {
        if (ally.hp >= ally.maxHp - 4) continue;
        if (manhattan(node.x, node.y, ally.x, ally.y) > 2) continue;
        const healed = Math.min(13, ally.maxHp - ally.hp);
        const score = healed * 3.4 + (ally.hp < ally.maxHp * 0.35 ? 30 : 0);
        if (!best || score > best.score)
          best = { dest: node, target: ally, ability: 'Mend', score };
      }
    }
    if (best && best.score > 26) return best;
  }
  // Knight: Shieldwall when two or more allies cluster and foes are near.
  if (unit.cls === 'knight' && unit.cd === 0) {
    const nearFoe = living(battle, 'foe')
      .some((f) => manhattan(unit.x, unit.y, f.x, f.y) <= 5);
    const cluster = living(battle, 'hero')
      .filter((a) => manhattan(unit.x, unit.y, a.x, a.y) <= 1).length;
    if (nearFoe && cluster >= 3 && battle.rng.chance(0.65)) {
      const reach = reachableTiles(battle, unit);
      return { dest: reach.get(`${unit.x},${unit.y}`), target: null, ability: 'Shieldwall', score: 30 };
    }
  }
  // Warden: Slam when it would catch two heroes.
  if (unit.cls === 'warden' && unit.cd === 0) {
    const reach = reachableTiles(battle, unit);
    for (const node of reach.values()) {
      const caught = living(battle, 'hero')
        .filter((h) => manhattan(node.x, node.y, h.x, h.y) <= 1).length;
      if (caught >= 2) return { dest: node, target: null, ability: 'Slam', score: 60 };
    }
  }

  const reach = reachableTiles(battle, unit);
  const foes = living(battle, foeSide(unit));
  let best = null;
  for (const node of reach.values()) {
    // Plain move / wait.
    let score = scoreOrder(battle, unit, node, null);
    if (!best || score > best.score) best = { dest: node, target: null, ability: null, score };
    for (const target of foes) {
      if (canHitFrom(battle, unit, node.x, node.y, target)) {
        score = scoreOrder(battle, unit, node, target);
        if (score > best.score) best = { dest: node, target, ability: null, score };
      }
      // Mage Fireball: value the whole splash, discount friendly fire.
      if (unit.cls === 'mage' && unit.cd === 0) {
        const d = manhattan(node.x, node.y, target.x, target.y);
        if (d >= 2 && d <= 3) {
          let splash = 0;
          for (const t of fireballTiles(battle, target.x, target.y)) {
            const v = living(battle).find((u) => u.x === t.x && u.y === t.y);
            if (!v || v.id === unit.id) continue;
            const f = forecast(battle, unit, v, node.x, node.y,
              { fireball: true, noCounter: true, movedTiles: node.path.length - 1 });
            const val = f.dmg * (f.hit / 100) * 3.2 + (f.dmg >= v.hp ? 40 : 0);
            splash += v.side === unit.side ? -val * 1.4 : val;
          }
          score = splash + terrainAt(battle, node.x, node.y).def * 2;
          if (score > best.score) best = { dest: node, target, ability: 'Fireball', score };
        }
      }
      // Archer Piercing Shot through cover.
      if (unit.cls === 'archer' && unit.cd === 0) {
        const d = manhattan(node.x, node.y, target.x, target.y);
        if (d >= 2 && d <= 4 && terrainAt(battle, target.x, target.y).def > 0) {
          score = scoreOrder(battle, unit, node, target, { piercing: true, noCounter: true }) + 4;
          if (score > best.score) best = { dest: node, target, ability: 'Piercing Shot', score };
        }
      }
    }
  }
  // Lancer Gallop: if no strike was reachable, ride farther toward foes.
  if (unit.cls === 'lancer' && unit.cd === 0 && best && !best.target) {
    const far = reachableTiles(battle, unit, 3);
    for (const node of far.values()) {
      for (const target of foes) {
        if (!canHitFrom(battle, unit, node.x, node.y, target)) continue;
        const score = scoreOrder(battle, unit, node, target) - 3;
        if (score > best.score) best = { dest: node, target, ability: 'Gallop', score };
      }
    }
  }
  return best;
}

export { abilityTargets };
