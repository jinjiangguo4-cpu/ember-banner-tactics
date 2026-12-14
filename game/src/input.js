// Input for Ember Banner Tactics: mouse and keyboard both drive the same
// handful of intents (pick a tile, press a button, end the turn), so the
// game logic in main.js never cares which device the player used.
import { BOARD, layoutButtons } from './render.js';

// Convert a pointer event to 1280x720 design coordinates, undoing the
// letterbox scale main.js applied to the canvas.
export function designPoint(canvas, transform, ev) {
  const rect = canvas.getBoundingClientRect();
  const cx = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const cy = (ev.clientY - rect.top) * (canvas.height / rect.height);
  return {
    x: (cx - transform.ox) / transform.scale,
    y: (cy - transform.oy) / transform.scale,
  };
}

export function tileFromPoint(p) {
  const x = Math.floor((p.x - BOARD.x) / BOARD.tile);
  const y = Math.floor((p.y - BOARD.y) / BOARD.tile);
  if (x < 0 || y < 0 || x >= 12 || y >= 9) return null;
  return { x, y };
}

export function buttonFromPoint(battle, p) {
  if (!battle) return null;
  for (const b of layoutButtons(battle)) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h)
      return b.enabled ? b.id : 'disabled';
  }
  return null;
}

const KEY_ACTIONS = {
  Enter: 'confirm', ' ': 'confirm', Tab: 'next-hero',
  KeyE: 'end-turn', KeyQ: 'ability', KeyW: 'wait', KeyH: 'hint',
  KeyM: 'mute', KeyR: 'restart', Escape: 'cancel',
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  KeyA: 'left', KeyD: 'right', KeyS: 'down',
  // KeyW is Wait (above), so WASD-up is intentionally not bound; arrows
  // and the mouse cover movement, W stays the tactics-standard Wait.
};

export function attachInput(canvas, handlers, getTransform, getBattle) {
  canvas.addEventListener('pointermove', (ev) => {
    const p = designPoint(canvas, getTransform(), ev);
    handlers.hover(tileFromPoint(p), p);
  });
  canvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    const p = designPoint(canvas, getTransform(), ev);
    const button = buttonFromPoint(getBattle(), p);
    if (button) { handlers.button(button); return; }
    handlers.tile(tileFromPoint(p), p);
  });
  window.addEventListener('keydown', (ev) => {
    const action = KEY_ACTIONS[ev.code] || KEY_ACTIONS[ev.key];
    if (!action) return;
    if (['Tab', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.code))
      ev.preventDefault();
    handlers.key(action);
  });
}

// Touch uses the same pointer events; a tap is a click, and the forecast
// panel updates on the tap that selects a target before the confirming
// second tap - main.js implements that two-tap flow for attack orders.
export function isCoarsePointer() {
  return typeof window !== 'undefined' &&
    window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
}
