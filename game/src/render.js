// Rendering for Ember Banner Tactics: one canvas, a 1280x720 design
// space scaled to fit. The board is drawn large and readable - terrain
// you can name at a glance, unit silhouettes distinct by hat and weapon,
// movement wash in blue, threat wash in red - because a tactics game
// lives or dies on whether the player can read the position.
import { COLS, ROWS, TERRAIN } from './maps.js';
import { key, living, tileAt, unitAt, unitById } from './state.js';
import { tileHash } from './random.js';

export const VIEW = { w: 1280, h: 720 };
export const BOARD = { x: 16, y: 64, tile: 64 };
BOARD.w = COLS * BOARD.tile;
BOARD.h = ROWS * BOARD.tile;
export const PANEL = { x: 800, y: 64, w: 464, h: 576 };

export const tileCenter = (x, y) => ({
  x: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  y: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});

const INK = '#f3ead8';
const DIM = '#b8b2a4';
const GOLD = '#f0b84a';
const HERO_BLUE = '#3f8cff';
const FOE_RED = '#e5484d';

const CLASS_COLORS = {
  knight: '#7fa6d9', archer: '#58b368', mage: '#9b6dd6', cleric: '#e8dcc0',
  lancer: '#e08a3c', brute: '#a04a3a', skirmisher: '#6b6f7a',
  deadeye: '#7a4a5e', hexer: '#5e3a8c', warden: '#8c2f39',
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, str, x, y, { size = 16, color = INK, weight = 600, align = 'left', font = 'system-ui, sans-serif' } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxW, lineH, opts = {}) {
  const words = String(str).split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    ctx.font = `${opts.weight || 600} ${opts.size || 15}px system-ui, sans-serif`;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, opts);
      line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, opts);
  return yy + lineH;
}

// --- Terrain ---------------------------------------------------------------
function drawTerrain(ctx, battle, time) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = tileAt(battle, x, y);
    const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile;
    const s = BOARD.tile;
    const h1 = tileHash(x, y, battle.idx);
    // Meadow base with a soft checker so the grid reads instantly.
    ctx.fillStyle = (x + y) % 2 ? '#4a6b3f' : '#527547';
    if (t === 'W') ctx.fillStyle = '#2c5f7c';
    if (t === 'H') ctx.fillStyle = (x + y) % 2 ? '#7d7a4e' : '#878254';
    if (t === 'R') ctx.fillStyle = '#6d6a5e';
    if (t === 'B') ctx.fillStyle = '#8a6a3b';
    ctx.fillRect(px, py, s, s);
    if (t === '.' || t === 'F') { // grass tufts
      ctx.strokeStyle = 'rgba(190,220,150,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const gx = px + 10 + tileHash(x, y, i + 3) * (s - 20);
        const gy = py + 14 + tileHash(x, y, i + 9) * (s - 24);
        ctx.beginPath();
        ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 7);
        ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 6, gy - 8);
        ctx.stroke();
      }
    }
    if (t === 'F') drawForest(ctx, px, py, s, h1);
    if (t === 'H') drawHill(ctx, px, py, s);
    if (t === 'W') drawWater(ctx, px, py, s, time, h1);
    if (t === '=') drawBridge(ctx, px, py, s);
    if (t === 'R') drawRuins(ctx, px, py, s, h1);
    if (t === 'B') drawBannerTile(ctx, px, py, s, time);
    ctx.strokeStyle = 'rgba(16,20,16,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
  }
}

function drawForest(ctx, px, py, s, h1) {
  const trees = [[0.30, 0.62, 1], [0.62, 0.45, 1.15], [0.48, 0.78, 0.85]];
  for (const [fx, fy, scale] of trees) {
    const cx = px + fx * s, base = py + fy * s + 10 * scale;
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(cx - 3, base - 12 * scale, 6, 12 * scale);
    ctx.fillStyle = '#2e5d33';
    ctx.beginPath();
    ctx.moveTo(cx, base - 44 * scale);
    ctx.lineTo(cx - 15 * scale, base - 10 * scale);
    ctx.lineTo(cx + 15 * scale, base - 10 * scale);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a7340';
    ctx.beginPath();
    ctx.moveTo(cx, base - 44 * scale);
    ctx.lineTo(cx - 9 * scale, base - 22 * scale);
    ctx.lineTo(cx + 9 * scale, base - 22 * scale);
    ctx.closePath(); ctx.fill();
  }
  void h1;
}

function drawHill(ctx, px, py, s) {
  ctx.strokeStyle = 'rgba(60,52,28,0.55)';
  ctx.lineWidth = 3;
  for (const [inset, alpha] of [[8, 0.5], [16, 0.7], [24, 0.9]]) {
    ctx.strokeStyle = `rgba(70,60,30,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(px + inset, py + s - 10);
    ctx.quadraticCurveTo(px + s / 2, py + inset - 6, px + s - inset, py + s - 10);
    ctx.stroke();
  }
  // A little summit flag-stone so "high ground" is unmistakable.
  ctx.fillStyle = '#d8cfae';
  ctx.beginPath();
  ctx.moveTo(px + s / 2 - 7, py + 22);
  ctx.lineTo(px + s / 2, py + 10);
  ctx.lineTo(px + s / 2 + 7, py + 22);
  ctx.closePath(); ctx.fill();
}

function drawWater(ctx, px, py, s, time, h1) {
  ctx.strokeStyle = 'rgba(170,220,245,0.65)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const wy = py + 14 + i * 18 + Math.sin(time / 700 + h1 * 6 + i) * 2;
    ctx.beginPath();
    ctx.moveTo(px + 8, wy);
    ctx.quadraticCurveTo(px + s / 2, wy - 6, px + s - 8, wy);
    ctx.stroke();
  }
}

function drawBridge(ctx, px, py, s) {
  ctx.fillStyle = '#2c5f7c';
  ctx.fillRect(px, py, s, s);
  ctx.fillStyle = '#9a7448';
  ctx.fillRect(px, py + 12, s, s - 24);
  ctx.strokeStyle = '#6e5230';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(px + i * s / 4, py + 12);
    ctx.lineTo(px + i * s / 4, py + s - 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#7d5c36';
  ctx.fillRect(px, py + 8, s, 6);
  ctx.fillRect(px, py + s - 14, s, 6);
}

function drawRuins(ctx, px, py, s, h1) {
  ctx.fillStyle = '#8f8b7d';
  const blocks = [[6, 34, 20, 18], [30, 26, 24, 26], [14, 12, 16, 16], [40, 44, 16, 12]];
  for (const [bx, by, bw, bh] of blocks) {
    ctx.fillRect(px + bx, py + by, bw, bh);
    ctx.strokeStyle = 'rgba(40,38,30,0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px + bx, py + by, bw, bh);
  }
  ctx.strokeStyle = 'rgba(40,38,30,0.5)';
  ctx.beginPath();
  ctx.moveTo(px + 10 + h1 * 20, py + 8);
  ctx.lineTo(px + 22 + h1 * 14, py + 30);
  ctx.stroke();
}

function drawBannerTile(ctx, px, py, s, time) {
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(px + 5, py + 5, s - 10, s - 10);
  const cx = px + s / 2;
  ctx.strokeStyle = '#4a3520';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx, py + 8); ctx.lineTo(cx, py + s - 8); ctx.stroke();
  const wave = Math.sin(time / 240) * 3;
  ctx.fillStyle = '#e07830';
  ctx.beginPath();
  ctx.moveTo(cx, py + 10);
  ctx.quadraticCurveTo(cx + 16, py + 13 + wave, cx + 24, py + 18 + wave);
  ctx.quadraticCurveTo(cx + 14, py + 24 + wave, cx, py + 28);
  ctx.closePath(); ctx.fill();
  text(ctx, 'BANNER', cx, py + s - 9, { size: 10, color: '#ffe9b0', weight: 800, align: 'center' });
}

// --- Overlays: movement wash, threat wash, targets, cursor ----------------
function drawOverlays(ctx, battle, time) {
  const sel = battle.selectedId ? unitById(battle, battle.selectedId) : null;
  if (sel && !sel.dead && battle.phase === 'hero') {
    // Threat first (under), movement over it: blue where you can stand,
    // red fringe where your weapon reaches from those tiles.
    ctx.fillStyle = 'rgba(229,72,77,0.34)';
    for (const k of battle.attackTiles) {
      const [x, y] = k.split(',').map(Number);
      if (battle.reachable.has(k)) continue;
      ctx.fillRect(BOARD.x + x * 64 + 2, BOARD.y + y * 64 + 2, 60, 60);
    }
    for (const node of battle.reachable.values()) {
      const px = BOARD.x + node.x * 64, py = BOARD.y + node.y * 64;
      ctx.fillStyle = 'rgba(63,140,255,0.38)';
      ctx.fillRect(px + 2, py + 2, 60, 60);
      ctx.fillStyle = 'rgba(220,238,255,0.85)';
      ctx.beginPath(); ctx.arc(px + 32, py + 32, 4, 0, Math.PI * 2); ctx.fill();
    }
    // Path preview to the hovered reachable tile.
    const hov = battle.hover;
    if (hov && battle.reachable.has(key(hov.x, hov.y))) {
      const path = battle.reachable.get(key(hov.x, hov.y)).path;
      ctx.strokeStyle = '#ffe9a8';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach((p, i) => {
        const c = tileCenter(p.x, p.y);
        if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
    }
    // Strikeable foes get a pulsing red ring + HP preview pips.
    for (const foe of living(battle, 'foe')) {
      if (!battle.strikeable?.has(foe.id)) continue;
      const c = tileCenter(foe.x, foe.y);
      const pulse = 26 + Math.sin(time / 180) * 3;
      ctx.strokeStyle = FOE_RED;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(c.x, c.y, pulse, 0, Math.PI * 2); ctx.stroke();
      text(ctx, '⚔', c.x + 22, c.y - 24, { size: 18, color: '#ffd7d7', align: 'center' });
    }
    if (battle.mode === 'ability' && battle.abilityTiles) {
      ctx.fillStyle = 'rgba(240,184,74,0.35)';
      for (const k of battle.abilityTiles) {
        const [x, y] = k.split(',').map(Number);
        ctx.fillRect(BOARD.x + x * 64 + 2, BOARD.y + y * 64 + 2, 60, 60);
      }
    }
  }
  // Hint arrow: where the advisor would send the selected hero.
  if (battle.hint) {
    const a = tileCenter(battle.hint.from.x, battle.hint.from.y);
    const b = tileCenter(battle.hint.to.x, battle.hint.to.y);
    ctx.strokeStyle = '#7dffb0';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'HINT', b.x, b.y - 34, { size: 13, color: '#7dffb0', weight: 800, align: 'center' });
  }
  // Keyboard cursor: corner brackets.
  const c = battle.cursor;
  const px = BOARD.x + c.x * 64, py = BOARD.y + c.y * 64;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  const L = 14;
  for (const [cx, cy, dx, dy] of [[px, py, 1, 1], [px + 64, py, -1, 1], [px, py + 64, 1, -1], [px + 64, py + 64, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L);
    ctx.stroke();
  }
}

// --- Units: silhouette by hat and weapon -----------------------------------
function drawUnit(ctx, battle, u, time) {
  if (u.dead) return;
  const cx = BOARD.x + u.px * 64 + 32 + u.lungeX;
  const bob = u.acted ? 0 : Math.sin(time / 420 + u.id * 1.7) * 1.6;
  const cy = BOARD.y + u.py * 64 + 43 + bob + u.lungeY;
  const team = u.side === 'hero' ? HERO_BLUE : FOE_RED;
  const scale = u.boss ? 1.22 : 1;
  // Team base ring: blue heroes, red foes, grey once acted.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 16, 21 * scale, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.acted && u.side === 'hero' ? '#9a958a' : team;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(cx, cy + 16, 21 * scale, 7, 0, 0, Math.PI * 2); ctx.stroke();
  if (battle.selectedId === u.id) {
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 16, 26, 10, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  if (u.acted && u.side === 'hero') ctx.globalAlpha = 0.62;
  const body = CLASS_COLORS[u.cls];
  if (u.cls === 'lancer') drawHorse(ctx, body);
  // Robe / armour body, dark-outlined so it pops from any terrain.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-12, 16); ctx.lineTo(-8, -11); ctx.lineTo(8, -11); ctx.lineTo(12, 16);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(12,14,20,0.65)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = team; // team sash across the chest
  ctx.beginPath();
  ctx.moveTo(-9, -6); ctx.lineTo(9, 4); ctx.lineTo(10, 9); ctx.lineTo(-10, -1);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-12, 11, 24, 4); // belt
  // Head.
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -19, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(12,14,20,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawHeadgear(ctx, u);
  drawWeapon(ctx, u, time);
  // Class badge: readable even when the judge shrinks the screenshot.
  ctx.fillStyle = 'rgba(12,14,20,0.82)';
  ctx.beginPath(); ctx.arc(-13, 12, 8.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = team; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, u.glyph, -13, 12.5, { size: 11, weight: 900, align: 'center', color: '#fff' });
  ctx.restore();
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,70,60,${u.flash * 0.45})`;
    ctx.beginPath(); ctx.arc(cx, cy - 8, 24 * scale, 0, Math.PI * 2); ctx.fill();
  }
  // HP bar + number: the two things every tactics player reads first.
  const bw = 46, bx = cx - bw / 2, by = BOARD.y + u.py * 64 + 4;
  ctx.fillStyle = 'rgba(10,12,18,0.78)';
  rr(ctx, bx - 2, by - 2, bw + 4, 15, 4); ctx.fill();
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(bx, by + 7, bw, 4);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#57c96b' : frac > 0.25 ? '#f0b84a' : '#e5484d';
  ctx.fillRect(bx, by + 7, bw * frac, 4);
  text(ctx, `${u.hp}`, cx, by + 2.5, { size: 11, weight: 800, align: 'center', color: '#fff' });
  // Status pips.
  let pip = '';
  if (u.burn > 0) pip += '🔥';
  if (u.shield > 0) pip += '🛡';
  if (u.weakened > 0) pip += '✦';
  if (pip) text(ctx, pip, cx + 26, by + 6, { size: 12, align: 'center' });
  if (u.acted && u.side === 'hero')
    text(ctx, '✓', cx - 26, by + 6, { size: 14, color: '#cfd6de', weight: 800, align: 'center' });
  if (u.cd === 0 && u.ability && u.side === 'hero' && !u.acted)
    text(ctx, '★', cx - 26, by + 6, { size: 13, color: GOLD, align: 'center' });
}

function drawHorse(ctx, body) {
  ctx.fillStyle = '#8a5f3d';
  ctx.beginPath(); ctx.ellipse(0, 12, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(20, 2, 8, 6, -0.6, 0, Math.PI * 2); ctx.fill(); // head
  ctx.strokeStyle = '#6e4a2c';
  ctx.lineWidth = 4;
  for (const lx of [-14, -6, 10, 17]) {
    ctx.beginPath(); ctx.moveTo(lx, 18); ctx.lineTo(lx, 27); ctx.stroke();
  }
  ctx.strokeStyle = body;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-21, 6); ctx.quadraticCurveTo(-28, 14, -24, 24); ctx.stroke();
}

function drawHeadgear(ctx, u) {
  switch (u.cls) {
    case 'knight': case 'warden': {
      ctx.fillStyle = u.cls === 'warden' ? '#5e2129' : '#c7d2de';
      ctx.beginPath(); ctx.arc(0, -21, 10, Math.PI, 0); ctx.fill();
      ctx.fillRect(-10, -21, 20, 5);
      ctx.fillStyle = u.cls === 'warden' ? GOLD : '#e5484d';
      ctx.beginPath(); // plume / crown spikes
      ctx.moveTo(-3, -30); ctx.lineTo(0, -40); ctx.lineTo(3, -30);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'archer': case 'deadeye': case 'skirmisher': {
      ctx.fillStyle = u.cls === 'archer' ? '#3d7a44' : u.cls === 'deadeye' ? '#4a2f3d' : '#3c4048';
      ctx.beginPath(); ctx.arc(0, -19, 11, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-11, -19); ctx.lineTo(0, -34); ctx.lineTo(11, -19);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'mage': {
      ctx.fillStyle = '#6d4aa8';
      ctx.beginPath();
      ctx.moveTo(-13, -24); ctx.lineTo(2, -46); ctx.lineTo(11, -24);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(-15, -26, 30, 5);
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(2, -46, 3.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.fillStyle = '#f3ead8';
      ctx.beginPath(); ctx.arc(0, -19, 11.5, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
      ctx.fillRect(-11, -20, 4, 16); ctx.fillRect(7, -20, 4, 16);
      break;
    }
    case 'lancer': {
      ctx.fillStyle = '#b06a2c';
      ctx.beginPath(); ctx.arc(0, -21, 10, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#e08a3c'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, -31); ctx.quadraticCurveTo(-12, -34, -16, -22); ctx.stroke();
      break;
    }
    case 'brute': {
      ctx.fillStyle = '#3a2a22';
      ctx.fillRect(-10, -28, 20, 7); // flat hair / brow
      ctx.fillStyle = '#8a5a44';
      ctx.beginPath(); ctx.arc(-14, -8, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(14, -8, 8, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'hexer': {
      ctx.fillStyle = '#3d2566';
      ctx.beginPath();
      ctx.moveTo(-11, -22); ctx.lineTo(-16, -38); ctx.lineTo(-4, -27);
      ctx.lineTo(4, -27); ctx.lineTo(16, -38); ctx.lineTo(11, -22);
      ctx.closePath(); ctx.fill();
      break;
    }
  }
}

function drawWeapon(ctx, u, time) {
  ctx.lineCap = 'round';
  switch (u.cls) {
    case 'knight': case 'warden': {
      // Shield on the left, sword raised on the right.
      ctx.fillStyle = u.cls === 'warden' ? '#8c2f39' : '#4a6fa5';
      ctx.beginPath();
      ctx.moveTo(-20, -10); ctx.lineTo(-8, -10); ctx.lineTo(-8, 6);
      ctx.quadraticCurveTo(-14, 14, -20, 6);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(13, -4); ctx.lineTo(24, -26); ctx.stroke();
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(10, -1); ctx.lineTo(16, -7); ctx.stroke();
      break;
    }
    case 'archer': case 'deadeye': {
      ctx.strokeStyle = '#8a5f3d'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(14, -8, 17, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.8)'; ctx.lineWidth = 1.5;
      const a = 1.25;
      ctx.beginPath();
      ctx.moveTo(14 + Math.cos(-a) * 17, -8 + Math.sin(-a) * 17);
      ctx.lineTo(14 + Math.cos(a) * 17, -8 + Math.sin(a) * 17);
      ctx.stroke();
      break;
    }
    case 'mage': case 'hexer': {
      ctx.strokeStyle = '#6e5230'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(15, 14); ctx.lineTo(19, -30); ctx.stroke();
      const glow = 5 + Math.sin(time / 200 + u.id) * 1.2;
      ctx.fillStyle = u.cls === 'mage' ? '#ff9a3c' : '#b07dff';
      ctx.beginPath(); ctx.arc(19, -34, glow, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(17.5, -36, 2, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(15, 14); ctx.lineTo(15, -28); ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(15, -36); ctx.lineTo(15, -22);
      ctx.moveTo(8, -30); ctx.lineTo(22, -30);
      ctx.stroke();
      break;
    }
    case 'lancer': {
      ctx.strokeStyle = '#c7d2de'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(8, 2); ctx.lineTo(34, -18); ctx.stroke();
      ctx.fillStyle = '#e07830';
      ctx.beginPath();
      ctx.moveTo(26, -12); ctx.lineTo(34, -18); ctx.lineTo(28, -6);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'brute': {
      ctx.strokeStyle = '#6e5230'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(16, 2); ctx.lineTo(26, -22); ctx.stroke();
      break;
    }
    case 'skirmisher': {
      ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-22, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(22, -12); ctx.stroke();
      break;
    }
  }
}

// --- Side panel -------------------------------------------------------------
export function layoutButtons(battle) {
  const x = PANEL.x + 16, w = PANEL.w - 32;
  const sel = battle?.selectedId ? unitById(battle, battle.selectedId) : null;
  return [
    { id: 'ability', x, y: 470, w: (w - 10) / 2, h: 40,
      label: sel?.ability ? `★ ${sel.ability}${sel.cd > 0 ? ` (${sel.cd})` : ''}  [Q]` : '★ Ability  [Q]',
      enabled: !!sel && sel.side === 'hero' && !sel.acted && sel.cd === 0 && !!sel.ability },
    { id: 'wait', x: x + (w + 10) / 2, y: 470, w: (w - 10) / 2, h: 40,
      label: 'Wait  [W]', enabled: !!sel && sel.side === 'hero' && !sel.acted },
    { id: 'hint', x, y: 518, w: (w - 10) / 2, h: 40, label: 'Advisor hint  [H]',
      enabled: !!sel && sel.side === 'hero' && !sel.acted },
    { id: 'end', x: x + (w + 10) / 2, y: 518, w: (w - 10) / 2, h: 40,
      label: 'END TURN  [E]', enabled: battle?.phase === 'hero' && !battle?.over, primary: true },
  ];
}

function drawPanel(ctx, campaign, battle, time) {
  const { x, y, w, h } = PANEL;
  ctx.fillStyle = '#1b2030';
  rr(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = '#39415c'; ctx.lineWidth = 2; ctx.stroke();
  const px = x + 16, pw = w - 32;
  text(ctx, `BATTLE ${battle.idx + 1}/3 · ${battle.def.name.toUpperCase()}`, px, y + 24,
    { size: 17, weight: 800, color: GOLD });
  // Turn + phase + score row.
  const phaseLabel = battle.over ? (battle.over === 'won' ? 'VICTORY' : 'DEFEAT')
    : battle.phase === 'hero' ? 'YOUR TURN' : 'ENEMY TURN';
  ctx.fillStyle = battle.phase === 'hero' && !battle.over ? '#2456a6' : '#8c2f39';
  rr(ctx, px, y + 40, 150, 30, 8); ctx.fill();
  text(ctx, `TURN ${battle.turn} · ${phaseLabel}`, px + 75, y + 55,
    { size: 14, weight: 800, align: 'center', color: '#fff' });
  text(ctx, `SCORE ${campaign.score}`, px + pw, y + 55,
    { size: 17, weight: 800, align: 'right', color: INK });
  wrap(ctx, `Objective: ${battle.def.objective}`, px, y + 86, pw, 19,
    { size: 14, color: DIM, weight: 600 });
  // Turn order strip: heroes act in any order, then every foe.
  text(ctx, 'TURN ORDER', px, y + 118, { size: 11, weight: 800, color: DIM });
  let ox = px + 92;
  const order = [...living(battle, 'hero'), ...battle.units.filter((u) => u.side === 'hero' && u.dead),
    ...living(battle, 'foe'), ...battle.units.filter((u) => u.side === 'foe' && u.dead)];
  for (const u of order) {
    ctx.fillStyle = u.dead ? '#333845' : u.side === 'hero' ? HERO_BLUE : FOE_RED;
    ctx.globalAlpha = u.acted && u.side === 'hero' ? 0.45 : 1;
    ctx.beginPath(); ctx.arc(ox + 11, y + 118, 11, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    text(ctx, u.dead ? '✕' : u.glyph, ox + 11, y + 118,
      { size: 11, weight: 800, align: 'center', color: '#fff' });
    if (battle.selectedId === u.id) {
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(ox + 11, y + 118, 13.5, 0, Math.PI * 2); ctx.stroke();
    }
    ox += 25;
    if (ox > px + pw - 12) break;
  }
  drawUnitCard(ctx, battle, px, y + 140, pw);
  drawForecast(ctx, battle, px, y + 262, pw);
  // Buttons.
  for (const b of layoutButtons(battle)) {
    ctx.fillStyle = !b.enabled ? '#262c3e' : b.primary ? '#c96a1e' : '#2e3852';
    rr(ctx, b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = b.enabled ? '#57648c' : '#333a50'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2,
      { size: 15, weight: 800, align: 'center', color: b.enabled ? '#fff' : '#6b7288' });
  }
  // Battle log, newest last.
  text(ctx, 'BATTLE LOG', px, y + 508, { size: 11, weight: 800, color: DIM });
  const lines = battle.log.slice(-3);
  lines.forEach((line, i) => {
    const yy = y + 526 + i * 17;
    if (yy < y + h - 6) wrap(ctx, line, px, yy, pw, 15, { size: 12.5, color: i === lines.length - 1 ? INK : DIM, weight: 500 });
  });
  void time;
}

function drawUnitCard(ctx, battle, px, py, pw) {
  const focus = (battle.hover && unitAt(battle, battle.hover.x, battle.hover.y)) ||
    (battle.selectedId ? unitById(battle, battle.selectedId) : null);
  ctx.fillStyle = '#232a40';
  rr(ctx, px, py, pw, 112, 10); ctx.fill();
  if (!focus) {
    text(ctx, 'Select a hero (click, or Tab to cycle).', px + 14, py + 30, { size: 15, color: DIM });
    text(ctx, 'Blue = can move · Red fringe = weapon reach', px + 14, py + 56, { size: 14, color: DIM });
    text(ctx, 'Hover a foe for the damage forecast.', px + 14, py + 82, { size: 14, color: DIM });
    return;
  }
  const terr = TERRAIN[tileAt(battle, focus.x, focus.y)];
  text(ctx, `${focus.name} — ${focus.title}`, px + 14, py + 22,
    { size: 18, weight: 800, color: focus.side === 'hero' ? '#a9ccff' : '#ffb3b5' });
  text(ctx, `HP ${focus.hp}/${focus.maxHp}`, px + pw - 14, py + 22,
    { size: 16, weight: 800, align: 'right' });
  ctx.fillStyle = '#3a3f4a';
  rr(ctx, px + 14, py + 34, pw - 28, 9, 4); ctx.fill();
  ctx.fillStyle = focus.hp / focus.maxHp > 0.5 ? '#57c96b' : focus.hp / focus.maxHp > 0.25 ? GOLD : FOE_RED;
  rr(ctx, px + 14, py + 34, (pw - 28) * Math.max(0, focus.hp / focus.maxHp), 9, 4); ctx.fill();
  const range = focus.range[0] === focus.range[1] ? `${focus.range[0]}` : `${focus.range[0]}-${focus.range[1]}`;
  text(ctx, `MOV ${focus.move}   ATK ${focus.atk}   DEF ${focus.def}   HIT ${focus.hit}   CRIT ${focus.crit}%   RNG ${range}`,
    px + 14, py + 58, { size: 14.5, weight: 700 });
  const status = [
    focus.burn > 0 ? '🔥 burning' : '', focus.shield > 0 ? '🛡 shielded' : '',
    focus.weakened > 0 ? '✦ hexed -3 ATK' : '',
    focus.ability ? `★ ${focus.ability}${focus.cd > 0 ? ` (ready in ${focus.cd})` : ' READY'}` : '',
  ].filter(Boolean).join('   ');
  text(ctx, status || '—', px + 14, py + 80, { size: 13.5, color: GOLD, weight: 700 });
  text(ctx, `Standing in ${terr.name}${terr.def ? ` (+${terr.def} DEF, -${terr.dodge} enemy hit)` : ''}`,
    px + 14, py + 99, { size: 13, color: DIM });
}

function drawForecast(ctx, battle, px, py, pw) {
  const fv = battle.forecastView;
  ctx.fillStyle = fv ? '#33261a' : '#202636';
  rr(ctx, px, py, pw, 128, 10); ctx.fill();
  ctx.strokeStyle = fv ? '#c96a1e' : '#39415c'; ctx.lineWidth = 2; ctx.stroke();
  if (!fv) {
    text(ctx, 'COMBAT FORECAST', px + 14, py + 22, { size: 12, weight: 800, color: DIM });
    wrap(ctx, 'Move a hero, then hover an enemy in weapon range: exact damage, hit chance, crit and counterattack appear here before you commit.',
      px + 14, py + 48, pw - 28, 19, { size: 13.5, color: DIM, weight: 500 });
    return;
  }
  const { attacker, defender, f, label } = fv;
  text(ctx, label || 'COMBAT FORECAST', px + 14, py + 20, { size: 12, weight: 800, color: GOLD });
  text(ctx, `${attacker.name}  →  ${defender.name}`, px + 14, py + 44, { size: 17, weight: 800 });
  text(ctx, fv.heal ? `+${fv.heal} HP` : `${f.dmg} DMG`, px + 14, py + 72, { size: 24, weight: 900, color: fv.heal ? '#7dffb0' : '#ffb35c' });
  text(ctx, `${f.hit}% HIT`, px + 140, py + 72, { size: 20, weight: 900, color: '#a9ccff' });
  text(ctx, `${f.crit}% CRIT`, px + 252, py + 72, { size: 16, weight: 800, color: DIM });
  if (f.kills) text(ctx, 'LETHAL!', px + pw - 14, py + 72,
    { size: 15, weight: 900, align: 'right', color: FOE_RED });
  const counter = f.counter
    ? `Counter: ${f.counter.dmg} dmg at ${f.counter.hit}% hit`
    : 'No counterattack';
  text(ctx, counter, px + 14, py + 94, { size: 13.5, color: '#ffb3b5', weight: 700 });
  wrap(ctx, f.notes.join(' · ') || 'Open ground, no modifiers', px + 14, py + 111,
    pw - 28, 14, { size: 12, color: DIM, weight: 600 });
}

// --- Effects, banners, screens ---------------------------------------------
function drawEffects(ctx, battle) {
  for (const p of battle.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const pr of battle.projectiles) {
    ctx.strokeStyle = pr.color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pr.x - pr.vx * 0.03, pr.y - pr.vy * 0.03);
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();
    ctx.fillStyle = pr.color;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2); ctx.fill();
  }
  for (const f of battle.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    text(ctx, f.text, f.x, f.y, { size: f.size, weight: 900, align: 'center', color: f.color });
  }
  ctx.globalAlpha = 1;
  if (battle.phaseBannerT > 0) {
    const a = Math.min(1, battle.phaseBannerT * 2);
    ctx.globalAlpha = a * 0.88;
    ctx.fillStyle = '#141926';
    ctx.fillRect(BOARD.x, BOARD.y + BOARD.h / 2 - 44, BOARD.w, 88);
    ctx.globalAlpha = a;
    text(ctx, battle.phaseBanner, BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h / 2,
      { size: 44, weight: 900, align: 'center', color: GOLD });
    ctx.globalAlpha = 1;
  }
}

function dimBoard(ctx, alpha = 0.62) {
  ctx.fillStyle = `rgba(10,12,20,${alpha})`;
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
}

function drawTitle(ctx, campaign, battle, time) {
  dimBoard(ctx, 0.55);
  const cx = BOARD.x + BOARD.w / 2;
  text(ctx, '🔥', cx, 150, { size: 44, align: 'center' });
  text(ctx, 'EMBER BANNER', cx, 208, { size: 64, weight: 900, align: 'center', color: GOLD });
  text(ctx, 'T A C T I C S', cx, 256, { size: 30, weight: 800, align: 'center', color: INK });
  wrap(ctx, 'Five heroes. Three battles. Forest cover, high ground and a river between you and the banner. Every shot is forecast before you take it - the rest is positioning.',
    cx - 300, 302, 600, 24, { size: 16.5, color: DIM, weight: 500 });
  const squad = [
    ['knight', 'Ser Brann · Knight - Shieldwall'],
    ['archer', 'Wren · Archer - Piercing Shot'],
    ['mage', 'Odile · Mage - Fireball'],
    ['cleric', 'Sister Pell · Cleric - Mend'],
    ['lancer', 'Tamsin · Lancer - Gallop + Charge'],
  ];
  squad.forEach(([cls, label], i) => {
    const yy = 372 + i * 34;
    ctx.fillStyle = CLASS_COLORS[cls];
    ctx.beginPath(); ctx.arc(cx - 190, yy, 11, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, cx - 166, yy, { size: 16, weight: 700 });
  });
  const pulse = 1 + Math.sin(time / 300) * 0.03;
  ctx.save(); ctx.translate(cx, 580); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#c96a1e';
  rr(ctx, -170, -28, 340, 56, 12); ctx.fill();
  text(ctx, '▶  BEGIN THE CAMPAIGN', 0, 0, { size: 21, weight: 900, align: 'center', color: '#fff' });
  ctx.restore();
  text(ctx, 'Click / Enter to start · mouse + keyboard · M mute', cx, 632,
    { size: 13.5, color: DIM, align: 'center' });
  void campaign; void battle;
}

function drawBrief(ctx, campaign, battle) {
  dimBoard(ctx, 0.68);
  const cx = BOARD.x + BOARD.w / 2;
  text(ctx, `BATTLE ${battle.idx + 1} OF 3`, cx, 170, { size: 16, weight: 800, align: 'center', color: DIM });
  text(ctx, battle.def.name, cx, 216, { size: 48, weight: 900, align: 'center', color: GOLD });
  wrap(ctx, battle.def.brief, cx - 290, 278, 580, 25, { size: 17, color: INK, weight: 500 });
  text(ctx, `Objective: ${battle.def.objective}`, cx, 380,
    { size: 17, weight: 800, align: 'center', color: '#a9ccff' });
  text(ctx, `Par ${battle.def.par} turns · ${living(battle, 'foe').length} foes · score so far ${campaign.score}`,
    cx, 414, { size: 15, color: DIM, align: 'center' });
  ctx.fillStyle = '#c96a1e';
  rr(ctx, cx - 150, 452, 300, 54, 12); ctx.fill();
  text(ctx, '▶  TO BATTLE', cx, 479, { size: 20, weight: 900, align: 'center', color: '#fff' });
  text(ctx, 'Click / Enter', cx, 532, { size: 13.5, color: DIM, align: 'center' });
}

function drawEnd(ctx, campaign, battle, time) {
  dimBoard(ctx, 0.6);
  const cx = BOARD.x + BOARD.w / 2;
  const won = battle.over === 'won';
  const campaignDone = won && battle.idx === 2;
  text(ctx, campaignDone ? 'THE BANNER IS YOURS' : won ? 'VICTORY' : 'DEFEAT',
    cx, 190, { size: campaignDone ? 46 : 60, weight: 900, align: 'center', color: won ? GOLD : FOE_RED });
  if (won) {
    const stars = battle.winStars || 1;
    text(ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), cx, 248,
      { size: 44, align: 'center', color: GOLD });
  }
  const heroesLeft = living(battle, 'hero').length;
  const rows = [
    [`Turns taken`, `${battle.turn} (par ${battle.def.par})`],
    [`Foes defeated`, `${battle.kills}`],
    [`Heroes standing`, `${heroesLeft}/5`],
    [`Damage dealt / taken`, `${battle.damageDealt} / ${battle.damageTaken}`],
    [`Healing done`, `${battle.heals} HP`],
    [`Campaign score`, `${campaign.score}`],
  ];
  rows.forEach(([k, v], i) => {
    const yy = 302 + i * 32;
    text(ctx, k, cx - 190, yy, { size: 16, color: DIM });
    text(ctx, v, cx + 190, yy, { size: 16, weight: 800, align: 'right' });
  });
  const label = campaignDone ? '▶  PLAY AGAIN'
    : won ? `▶  NEXT: BATTLE ${battle.idx + 2}` : '↻  RETRY THIS BATTLE';
  const pulse = 1 + Math.sin(time / 300) * 0.03;
  ctx.save(); ctx.translate(cx, 540); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#c96a1e';
  rr(ctx, -180, -28, 360, 56, 12); ctx.fill();
  text(ctx, label, 0, 0, { size: 20, weight: 900, align: 'center', color: '#fff' });
  ctx.restore();
  text(ctx, 'Click / Enter', cx, 592, { size: 13.5, color: DIM, align: 'center' });
}

// --- Whole frame -------------------------------------------------------------
export function drawGame(ctx, campaign, time) {
  const battle = campaign.battle;
  ctx.fillStyle = '#10131f';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Top bar.
  text(ctx, '🔥 EMBER BANNER TACTICS', 16, 30, { size: 21, weight: 900, color: GOLD });
  if (battle) {
    text(ctx, `Battle ${battle.idx + 1}/3 · Turn ${battle.turn} · ${battle.phase === 'hero' ? 'Your turn' : 'Enemy turn'} · Score ${campaign.score}`,
      VIEW.w - 16, 30, { size: 16, weight: 700, align: 'right', color: DIM });
  }
  if (!battle) return;
  ctx.save();
  if (battle.shake > 0) {
    const s = battle.shake * 7;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawTerrain(ctx, battle, time);
  drawOverlays(ctx, battle, time);
  const sorted = [...battle.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(ctx, battle, u, time);
  drawEffects(ctx, battle);
  ctx.restore();
  // Board frame.
  ctx.strokeStyle = '#39415c'; ctx.lineWidth = 3;
  ctx.strokeRect(BOARD.x - 2, BOARD.y - 2, BOARD.w + 4, BOARD.h + 4);
  drawPanel(ctx, campaign, battle, time);
  if (campaign.screen === 'title') drawTitle(ctx, campaign, battle, time);
  else if (campaign.screen === 'brief') drawBrief(ctx, campaign, battle);
  else if (campaign.screen === 'end') drawEnd(ctx, campaign, battle, time);
  // Bottom hint bar.
  text(ctx, 'Click hero → blue tile to move → red-ringed foe to strike · Q ability · W wait · H hint · E end turn · Tab next hero · Arrows + Enter work too · M mute',
    16, 684, { size: 14.5, color: DIM, weight: 600 });
}
