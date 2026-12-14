// Seeded randomness for Ember Banner Tactics: one small deterministic
// generator drives every hit roll, crit roll and AI tie-break, so a battle
// with the same seed and the same orders always resolves the same way.
// The hash below is a plain xorshift-style mixer written for this game.

export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  // Warm the state up so nearby seeds (7, 8, 9...) diverge immediately.
  for (let i = 0; i < 8; i++) state = mix(state);
  return {
    // Next float in [0, 1).
    next() {
      state = mix(state);
      return (state >>> 8) / 16777216;
    },
    // Integer in [0, n).
    int(n) {
      return Math.floor(this.next() * n);
    },
    // True with probability p (0..1).
    chance(p) {
      return this.next() < p;
    },
    // A 1..100 roll, the way hit and crit chances are quoted on screen.
    roll100() {
      return 1 + Math.floor(this.next() * 100);
    },
  };
}

function mix(x) {
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

// A second, independent stream for decoration (grass tufts, tree shapes,
// water sparkle) so the scenery never perturbs the combat rolls.
export function decorRng(seed) {
  return makeRng((seed ^ 0x51ab3c9d) >>> 0);
}

// Stable per-tile hash in [0, 1): the same tile always decorates the same
// way within a battle, without storing anything.
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = mix(h);
  h = mix(h ^ (h >>> 11));
  return (h >>> 8) / 16777216;
}
