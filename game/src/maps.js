// Ember Banner Tactics data: terrain, unit classes and the three campaign
// battles. Everything the rules, AI and renderer need to agree on lives
// here, so a balance change is a one-file edit.
//
// Terrain legend for the map strings:
//   .  meadow        F  forest (cover)     H  hill (high ground)
//   W  river (blocked)  =  bridge          R  ruins (strong cover)
//   B  the Ember Banner tile (objective in battle 3)

export const COLS = 12;
export const ROWS = 9;

export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, dodge: 0 },
  F: { name: 'Forest', cost: 2, def: 2, dodge: 20 },
  H: { name: 'Hill', cost: 2, def: 1, dodge: 5 },
  W: { name: 'River', cost: Infinity, def: 0, dodge: 0 },
  '=': { name: 'Bridge', cost: 1, def: 0, dodge: 0 },
  R: { name: 'Ruins', cost: 2, def: 3, dodge: 10 },
  B: { name: 'Ember Banner', cost: 1, def: 1, dodge: 0 },
};

// Five heroes, each with a job the others cannot do, and five enemy kinds
// that punish a squad which stands in the open in a neat line.
// range is [min, max] in Manhattan tiles; ranged classes gain +1 max range
// when shooting down from a hill.
export const CLASSES = {
  knight: {
    title: 'Knight', glyph: 'K', hp: 38, move: 4, atk: 12, def: 5, // tank
    hit: 88, crit: 8, range: [1, 1], ranged: false,
    ability: 'Shieldwall', abilityCd: 3,
    blurb: 'Armoured anchor. Shieldwall guards every adjacent ally.',
  },
  archer: {
    title: 'Archer', glyph: 'A', hp: 25, move: 5, atk: 11, def: 2, // ranged
    hit: 90, crit: 15, range: [2, 3], ranged: true,
    ability: 'Piercing Shot', abilityCd: 3,
    blurb: 'Long bow. Piercing Shot ignores cover at range 2-4.',
  },
  mage: {
    title: 'Mage', glyph: 'M', hp: 23, move: 4, atk: 13, def: 1, // splash
    hit: 85, crit: 10, range: [1, 2], ranged: true,
    ability: 'Fireball', abilityCd: 3,
    blurb: 'Glass cannon. Fireball splashes a cross and sets foes burning.',
  },
  cleric: {
    title: 'Cleric', glyph: 'C', hp: 27, move: 4, atk: 8, def: 3, // healer
    hit: 88, crit: 5, range: [1, 2], ranged: true,
    ability: 'Mend', abilityCd: 2,
    blurb: 'Field healer. Mend restores 13 HP at range 1-2.',
  },
  lancer: {
    title: 'Lancer', glyph: 'L', hp: 31, move: 7, atk: 11, def: 3, // cavalry
    hit: 87, crit: 12, range: [1, 1], ranged: false,
    ability: 'Gallop', abilityCd: 3,
    blurb: 'Cavalry. +4 damage after riding 3+ tiles; Gallop moves again.',
  },
  brute: {
    title: 'Brute', glyph: 'b', hp: 28, move: 4, atk: 11, def: 3, // slow wall
    hit: 82, crit: 8, range: [1, 1], ranged: false,
    ability: null, abilityCd: 0, blurb: 'Slow, huge, hits like a falling gate.',
  },
  skirmisher: {
    title: 'Skirmisher', glyph: 's', hp: 19, move: 6, atk: 8, def: 2, // fast
    hit: 88, crit: 22, range: [1, 1], ranged: false,
    ability: null, abilityCd: 0, blurb: 'Fast knife-work; crits often, folds fast.',
  },
  deadeye: {
    title: 'Deadeye', glyph: 'd', hp: 18, move: 4, atk: 9, def: 1, // foe bow
    hit: 90, crit: 14, range: [2, 3], ranged: true,
    ability: null, abilityCd: 0, blurb: 'Enemy bowman. Deadly from a hill, blind up close.',
  },
  hexer: {
    title: 'Hexer', glyph: 'h', hp: 19, move: 4, atk: 8, def: 2, // curses
    hit: 86, crit: 6, range: [1, 2], ranged: true,
    ability: null, abilityCd: 0, blurb: 'Curses on hit: the victim deals -3 damage.',
  },
  warden: {
    title: 'Banner Warden', glyph: 'W', hp: 43, move: 4, atk: 13, def: 5, // boss
    hit: 86, crit: 10, range: [1, 1], ranged: false,
    ability: 'Slam', abilityCd: 3, boss: true,
    blurb: 'Guardian of the banner. Slam shakes every adjacent hero.',
  },
};

// The campaign: three hand-built maps that teach one idea each.
//  1. Ford of Embers  - cross the river at the bridge or wade the shallows
//     of forest; hills reward the archer, the forest rewards patience.
//  2. Ruins of Vael   - cover everywhere, then reinforcements at your back
//     on turn 4; a squad that turtles in one corner gets surrounded.
//  3. The Ember Banner - a warden holds the banner hill. Win by defeating
//     every foe, or by holding the banner tile for two full turns.
export const BATTLES = [
  {
    name: 'Ford of Embers',
    objective: 'Defeat every raider',
    brief: 'Raiders hold the far bank. Take the bridge, use the forest for cover, and put your archer on a hill: high ground adds range, damage and aim.',
    par: 6,
    map: [
      '..F..WW..F..',
      '.F...WW.HH..',
      '....FWW.....',
      '..H..==..F..',
      '.....WW..R..',
      '.FF..WW.....',
      '....HWW.FF..',
      '..F..WW...H.',
      '.....WW..F..',
    ],
    heroes: [
      ['knight', 2, 4], ['archer', 1, 2], ['mage', 1, 6],
      ['cleric', 0, 4], ['lancer', 2, 7],
    ],
    foes: [
      ['brute', 8, 4], ['skirmisher', 9, 2], ['deadeye', 10, 1],
      ['skirmisher', 8, 6], ['hexer', 10, 5], ['brute', 9, 7],
    ],
    reinforcements: null,
  },
  {
    name: 'Ruins of Vael',
    objective: 'Defeat every foe - reinforcements arrive turn 4',
    brief: 'Broken walls make strong cover, but the ruins are a trap: on turn 4 more foes slip in behind you. Keep the lancer free to ride back.',
    par: 8,
    map: [
      '.RR..F...RR.',
      '.R...HH...R.',
      '..F..HH..F..',
      '....R..R....',
      '.F..R..R..F.',
      '....R..R....',
      '..F......F..',
      '.R...FF...R.',
      '.RR..F...RR.',
    ],
    heroes: [
      ['knight', 4, 7], ['archer', 3, 8], ['mage', 6, 8],
      ['cleric', 5, 8], ['lancer', 7, 7],
    ],
    foes: [
      ['brute', 5, 2], ['deadeye', 6, 1], ['hexer', 4, 1],
      ['skirmisher', 2, 3], ['skirmisher', 9, 3], ['brute', 7, 2], // flankers
    ],
    reinforcements: {
      turn: 4,
      units: [['skirmisher', 0, 8], ['skirmisher', 11, 8]], // the ambush
    },
  },
  {
    name: 'The Ember Banner',
    objective: 'Defeat the Warden, or hold the banner 2 turns',
    brief: 'The Banner Warden waits on the hill. Break his guard with fire and piercing shots - or seize the banner tile and hold it for two full turns.',
    par: 9,
    map: [
      '..F...HH..F.',
      '.F...HHHB...',
      '....FHHH..R.',
      '..R.....F...',
      '.F..WW...F..',
      '....WW..R...',
      '..H.WW......',
      '.F..WW..FF..',
      '....WW...F..',
    ],
    heroes: [
      ['knight', 2, 5], ['archer', 1, 7], ['mage', 1, 3],
      ['cleric', 0, 5], ['lancer', 3, 7],
    ],
    foes: [
      ['warden', 8, 1], ['deadeye', 10, 0], ['hexer', 9, 3],
      ['brute', 7, 3], ['skirmisher', 10, 5], ['skirmisher', 6, 5],
      ['deadeye', 11, 2], // hill guard
    ],
    reinforcements: null,
  },
];

export const HERO_NAMES = {
  knight: 'Ser Brann', archer: 'Wren', mage: 'Odile',
  cleric: 'Sister Pell', lancer: 'Tamsin',
};
export const FOE_NAMES = {
  brute: 'Brute', skirmisher: 'Skirmisher', deadeye: 'Deadeye',
  hexer: 'Hexer', warden: 'The Warden',
};
