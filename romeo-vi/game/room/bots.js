// BOTS: the little helpers that roll around clicking computers.
// Each bot belongs to one computer (bot_1 → pc_1) and one charger (charger_1).
// They're dumb on purpose: after a click they often wander off for a few
// seconds. When their battery runs out they go back to charge.
//   charging → (battery full) → going to its computer → click →
//   wander (sometimes) → … → battery empty → back to the charger

import { drawFrame } from './sprites.js';

const ROW = { down: 0, side: 2, up: 4 };

export function createBots({ state, station, world, sprites, tuning }) {
  const bots = {}; // slot → live bot (position and plan; not saved)

  // Where a bot stands to click a thing: just below its bottom edge.
  function standPoint(slot) {
    const f = station.find(slot);
    if (!f) return null;
    const s = f.o.s;
    // In front of the thing it sits on (a computer's desk), so the bot isn't hidden behind it.
    return { x: f.room.px + f.o.x + s.w / 2, y: Math.floor(world.depthOf(f.o)) + 6 };
  }
  const chargerPoint = n => standPoint('charger_' + n) || standPoint('pc_' + n);

  function spawn(slot) {
    const n = station.num(slot);
    const p = chargerPoint(n);
    if (!p) return; // no charger or computer placed for it in the room
    bots[slot] = { slot, n, x: p.x, y: p.y, mode: 'charging', timer: 0, chargeTotal: 1, clicks: 0, target: null, facing: 'down', flip: false, walking: false };
  }

  // A random spot on the floor of the bot's room to wander to.
  function wanderSpot(b) {
    const room = world.roomAt(b.x, b.y) || world.rooms[0];
    for (let i = 0; i < 20; i++) {
      const x = room.px + 16 + Math.random() * (room.pw - 32), y = room.py + 2 * world.tile + 10 + Math.random() * (room.ph - 2 * world.tile - 20);
      if (world.walkable(x, y)) return { x, y };
    }
    return { x: b.x, y: b.y };
  }

  // Moves toward b.target. Returns true when it gets there.
  function step(b, data, dt) {
    const dx = b.target.x - b.x, dy = b.target.y - b.y, d = Math.hypot(dx, dy);
    const move = station.botSpeed(data) * dt;
    b.walking = d > 1;
    if (Math.abs(dx) > Math.abs(dy)) { b.facing = 'side'; b.flip = dx < 0; } else { b.facing = dy > 0 ? 'down' : 'up'; b.flip = false; }
    if (d <= move) { b.x = b.target.x; b.y = b.target.y; b.walking = false; return true; }
    b.x += dx / d * move; b.y += dy / d * move;
    return false;
  }

  function update(dt, now) {
    for (const slot of Object.keys(state.slots).filter(s => s.startsWith('bot_'))) {
      if (!bots[slot]) spawn(slot);
      if (!bots[slot]) continue;
      const b = bots[slot], data = state.slots[slot], pcSlot = 'pc_' + b.n, pc = state.slots[pcSlot];
      if (b.mode === 'charging') {
        b.walking = false;
        b.timer -= dt;
        if (b.timer <= 0) { b.clicks = station.clicksPerCharge(data); b.mode = 'idle'; globalThis.sfx?.play('bot_recharged', { volume: 0.4 }); }
      } else if (b.mode === 'to_charger') {
        if (step(b, data, dt)) {
          const max = Math.max(1, station.clicksPerCharge(data));
          b.mode = 'charging';
          b.chargeTotal = b.timer = station.chargeSeconds(data, 1 - Math.max(0, b.clicks) / max, b.n, now);
        }
      } else if (b.mode === 'wander') {
        b.timer -= dt;
        if (step(b, data, dt) && b.timer > 0 && !b.hold) b.target = wanderSpot(b);
        if (b.timer <= 0) b.mode = 'idle';
      } else if (b.mode === 'to_pc') {
        if (step(b, data, dt)) {
          const made = station.collect(pcSlot, now, data);
          if (made) b.popAt = performance.now(); // cyan spark (art/ui/bot_pop.png)
          if (made) (b.log ||= []).push([now, made]); // for the sidebar's prompts/sec meter
          b.clicks -= 1;
          if (Math.random() < station.wanderChance(data)) { b.mode = 'wander'; b.hold = false; b.timer = station.wanderSeconds(); b.target = wanderSpot(b); }
          else b.mode = 'idle';
        }
      } else { // idle: decide what to do next
        // Smart bots (tier 4+) top up early; with the Bot manager every bot does.
        const topup = station.manager() ? Math.max(tuning.bot_manager_topup_at, (data.tier || 1) >= 4 ? tuning.smart_bot_topup_at : 0)
          : (data.tier || 1) >= 4 ? tuning.smart_bot_topup_at : -1;
        const low = b.clicks <= station.clicksPerCharge(data) * topup && pc && !station.ready(pc, now);
        if (b.clicks <= 0 || low) { b.mode = 'to_charger'; b.target = chargerPoint(b.n); if (b.clicks <= 0 && world.roomAt(b.x, b.y)?.id === (state.romeoRoom || 'main')) globalThis.sfx?.play('bot_low_battery', { volume: 0.3 }); } // smart bots top up early
        else if (pc && station.ready(pc, now)) { b.mode = 'to_pc'; b.target = standPoint(pcSlot); }
        else if (station.manager() && pc) { b.mode = 'wander'; b.hold = true; b.timer = 0.5; b.target = standPoint(pcSlot); } // the manager: wait at your computer
        else { b.mode = 'wander'; b.hold = false; b.timer = 1 + Math.random() * 2; b.target = wanderSpot(b); } // nothing to do: mill about
      }
    }
  }

  // Spark burst where a bot clicks: 4 frames of 16x16 at 12 fps, played once.
  const pop = new Image();
  pop.src = '../art/ui/bot_pop.png';
  function drawPop(g, b) {
    const f = Math.floor((performance.now() - (b.popAt || -1e9)) / 83);
    if (f < 0 || f > 3 || !pop.complete) return;
    g.drawImage(pop, f * 16, 0, 16, 16, Math.round(b.x - 8), Math.round(b.y - 40), 16, 16);
  }

  // Draw calls for the room, sorted with everything else by depth.
  // The Bot manager (Shop): stands by Romeo's desk in the bunker, facing the room.
  function managerThing(time) {
    const sheet = sprites.bot_manager_boss || sprites.bot_manager_idle, room = world.rooms[0]; // owner: Romeo-sized boss bot
    if (!station.manager() || !sheet || !room) return [];
    const x = room.px + 204, y = room.py + 112;
    return [{ depth: y, draw: g => drawFrame(g, sheet, 0, Math.floor(time / 260) % sheet.frames, x, y, false) }];
  }

  function things(time) {
    return managerThing(time).concat(Object.values(bots).map(b => ({
      depth: b.y,
      draw: g => {
        const t = station.colorTier(station.botTiers, state.slots[b.slot] || {});
        const sheet = sprites[`bot_${b.walking ? 'run' : 'idle'}_t${t}`] || (b.walking ? sprites.bot_walk : sprites.bot_idle);
        if (!sheet) return;
        const frame = Math.floor(time / (b.walking ? 90 : 160)) % sheet.frames;
        if (sheet.frames === 8) /* Courier-Bot: 8 direction rows */ drawFrame(g, sheet, b.facing === 'down' ? 0 : b.facing === 'up' ? 4 : b.flip ? 2 : 6, frame, b.x, b.y, false);
        else drawFrame(g, sheet, ROW[b.facing], frame, b.x, b.y, b.flip);
        drawPop(g, b);
        if (b.mode === 'charging') { // little charge bolt
          g.fillStyle = '#7cfc8a'; g.font = 'bold 8px Consolas, monospace'; g.fillText('⚡', b.x + 5, b.y - 18);
        }
      },
    })));
  }

  return { update, things, bots };
}
