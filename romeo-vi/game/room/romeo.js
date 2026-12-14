// ROMEO: where he is, walking between rooms, and his animation.
// He walks to get between rooms when you click. WASD (or arrow keys) walks him by hand.

import { drawFrame } from './sprites.js';

// Rows in the character sheet: 0 down, 2 right (mirrored for left), 4 up.
const ROW = { down: 0, side: 2, up: 4 };

export function createRomeo({ world, sprites, tuning, state }) {
  const start = world.home(state.romeoRoom);
  const me = { x: start.x, y: start.y, path: [], facing: 'up', flip: false, then: null, walking: false };
  const speed = tuning.walk_tiles_per_second * 32;

  // WASD: keys held right now. Ignored while typing in a box.
  const held = new Set();
  const KEYS = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
  addEventListener('keydown', e => { if (!e.target.matches('input, textarea, select') && KEYS[e.key.toLowerCase()]) held.add(KEYS[e.key.toLowerCase()]); });
  addEventListener('keyup', e => held.delete(KEYS[e.key.toLowerCase()]));
  addEventListener('blur', () => held.clear());

  // Footsteps on the metal floor while walking (hand or click).
  let stepT = 0, lastX = 0, lastY = 0;
  function footsteps(dt) {
    const moved = Math.hypot(me.x - lastX, me.y - lastY) > 0.1;
    lastX = me.x; lastY = me.y;
    if (!moved) { stepT = 0; return; }
    stepT -= dt;
    if (stepT <= 0) { stepT = 0.35; globalThis.sfx?.play(`step_metal_${1 + Math.floor(Math.random() * 6)}`, { volume: 0.35 }); }
  }

  function walkByHand(dt) {
    const dx = held.has('right') - held.has('left'), dy = held.has('down') - held.has('up');
    if (!dx && !dy) return false;
    me.path = []; me.then = null; // hand walking cancels a click-walk
    const len = Math.hypot(dx, dy), step = speed * dt;
    const nx = me.x + dx / len * step, ny = me.y + dy / len * step;
    if (world.walkable(nx, ny)) { me.x = nx; me.y = ny; }
    else if (world.walkable(nx, me.y)) me.x = nx;   // slide along walls
    else if (world.walkable(me.x, ny)) me.y = ny;
    if (dx) { me.facing = 'side'; me.flip = dx < 0; } else { me.facing = dy > 0 ? 'down' : 'up'; me.flip = false; }
    const r = world.roomAt(me.x, me.y);
    if (r) state.romeoRoom = r.id;
    return true;
  }

  // Walk to a room, then run `then` when he gets there.
  function goTo(roomId, then) {
    const here = world.roomAt(me.x, me.y)?.id || state.romeoRoom;
    if (roomId === here) {
      // Already in that room (or turning back in the doorway): just go to his spot.
      me.path = me.path.length ? [{ ...world.home(roomId), room: roomId }] : [];
      me.then = then || null;
      if (!me.path.length) { state.romeoRoom = roomId; me.then = null; then?.(); }
      return;
    }
    me.path = world.route(here, roomId).map(p => ({ ...p, room: roomId }));
    me.then = then || null;
  }

  function update(dt) {
    footsteps(dt);
    if (walkByHand(dt)) { me.walking = true; return; }
    me.walking = me.path.length > 0;
    if (!me.walking) return;
    const target = me.path[0];
    const dx = target.x - me.x, dy = target.y - me.y;
    const dist = Math.hypot(dx, dy);
    const step = speed * dt;
    if (Math.abs(dx) > Math.abs(dy)) { me.facing = 'side'; me.flip = dx < 0; }
    else { me.facing = dy > 0 ? 'down' : 'up'; me.flip = false; }
    if (dist <= step) {
      me.x = target.x; me.y = target.y;
      me.path.shift();
      if (!me.path.length) {
        state.romeoRoom = target.room;
        me.facing = 'up'; me.flip = false;
        const then = me.then; me.then = null; then?.();
      }
    } else {
      me.x += dx / dist * step; me.y += dy / dist * step;
    }
  }

  // Space: a short reach-out animation.
  let interactUntil = 0;
  const interact = () => { interactUntil = performance.now() + 450; };

  function draw(g, time) {
    const acting = time < interactUntil && sprites.romeo_interact;
    const sheet = acting ? sprites.romeo_interact : me.walking ? sprites.romeo_walk : sprites.romeo_idle;
    const frame = Math.floor(time / (acting ? 110 : me.walking ? 140 : 260)) % sheet.frames;
    drawFrame(g, sheet, ROW[me.facing], frame, me.x, me.y, me.flip);
  }

  // Tap to walk (phones): straight to a spot in the room he is in.
  function walkTo(x, y) {
    const r = world.roomAt(me.x, me.y);
    if (!r || world.roomAt(x, y) !== r || !world.walkable(x, y)) return false;
    me.path = [{ x, y, room: r.id }];
    me.then = null;
    return true;
  }

  return { me, goTo, walkTo, update, draw, interact };
}
