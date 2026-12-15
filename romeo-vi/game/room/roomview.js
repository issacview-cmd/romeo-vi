// ROOM VIEW: draws the buy-it-here parts of the room and handles their clicks.
//   - Ghosts: a see-through desk / computer / bot with "+$price" where one can be bought
//   - Computers: rarity glow, a yellow bulb when ready, a cooldown bar, red when rogue
//   - Chargers: a little pad with a green light once its bot is bought
//   - Upgrade station and server room sign (placeholders with an action)

import { drawSprite } from './sprites.js';
import { fmt } from '../systems/economy.js';

// Rarity colors, gray → red (DESIGN.md: computers move up these as you upgrade).
const RARITY = ['#9a9aa6', '#4fd463', '#4b8dff', '#b45cff', '#ff9f2e', '#ff4646'];
// Game palette (style guide): ready-dot color per computer tier, and the sunset cycle.
const READY = ['#ffff55', '#4fd463', '#3ce6ff', '#ff46a0', '#ff963c'];
const SUNSET = ['#501e6e', '#962878', '#c83c6e', '#ff963c', '#ffff55'];

export function createRoomView({ state, station, sprites, economy, world }) {
  const ghostSprite = slot => slot.startsWith('bot_') ? sprites.bot_idle : station.find(slot).o.s;

  // The box you click for a slot, in world pixels.
  function boxOf(f) {
    const s = f.o.slot.startsWith('bot_') ? { w: 16, h: 24 } : f.o.s;
    const x = f.o.slot.startsWith('bot_') ? f.room.px + f.o.x + f.o.s.w / 2 - 8 : f.room.px + f.o.x;
    const bottom = f.room.py + f.o.y - (f.o.slot.startsWith('bot_') ? f.o.s.h / 2 - 12 : 0);
    return { x, y: bottom - s.h, w: s.w, h: s.h, bottom };
  }
  const inside = (b, x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

  const rarityOf = pc => RARITY[station.colorTier(station.pcTiers, pc) - 1];

  // ---------- clicks ----------
  // What a click on (x, y) does, if it's one of ours. Computers first.
  function targetAt(x, y, now) {
    for (const f of station.slotObjects) {
      const slot = f.o.slot;
      if (!/^(desk|pc|bot)_/.test(slot) || !inside(boxOf(f), x, y)) continue;
      if (slot.startsWith('pc_') && station.owned(slot)) {
        const pc = state.slots[slot];
        const label = pc.rogue ? "Delete Issac's malware" : station.ready(pc, now) ? 'Collect prompts' : 'Working…';
        return { label, run: () => station.collect(slot, now) };
      }
      if (station.buyable(slot)) {
        const what = { desk: 'desk', pc: 'computer', bot: 'bot' }[slot.split('_')[0]];
        return { label: `Buy a ${what}: $${fmt(station.priceOf(slot))}`, run: () => station.buy(slot) };
      }
    }
    return null;
  }

  // ---------- drawing ----------
  // Draw calls sorted with the rest of the room by depth.
  function things(now) {
    const out = [];
    for (const f of station.slotObjects) {
      const slot = f.o.slot, b = boxOf(f);
      if (slot.startsWith('charger_')) {
        if (!station.owned('bot_' + station.num(slot))) continue;
        out.push({ depth: b.bottom - 10, draw: g => {
          g.fillStyle = '#2a2d3a'; g.fillRect(b.x + 8, b.bottom - 10, 16, 8);
          g.fillStyle = '#7cfc8a'; g.fillRect(b.x + 14, b.bottom - 8, 4, 2);
        } });
        continue;
      }
      if (!/^(desk|pc|bot)_/.test(slot)) continue;

      if (station.buyable(slot)) { // glowing outline with a price
        const s = ghostSprite(slot);
        const price = station.priceOf(slot), can = economy.canAfford(price);
        out.push({ depth: slot.startsWith('bot_') ? b.bottom : world.depthOf(f.o), draw: g => {
          // Gold and pulsing when you can afford it, dim red when you can't.
          const pulse = can ? 0.65 + 0.35 * Math.sin(now / 300) : 0.45;
          const art = slot.startsWith('bot_')
            ? { canvas: outline(s, 0, 0, 48, 48, can), x: b.x - 16 - 1, y: b.bottom - 40 - 1 }
            : { canvas: outline(s, s.sx, s.sy, s.sw, s.sh, can, s.w, s.h), x: b.x - 1, y: b.bottom - s.h - 1 };
          g.save(); g.globalAlpha = pulse;
          g.drawImage(art.canvas, Math.round(art.x), Math.round(art.y));
          g.restore();
          tag(g, `$${fmt(price)}`, b.x + b.w / 2, b.y + b.h / 2, can ? '#f2c94c' : '#e06060');
        } });
      } else if (slot.startsWith('pc_') && station.owned(slot)) { // a real computer's status
        const pc = state.slots[slot];
        out.push({ depth: world.depthOf(f.o) + 0.001, draw: g => {
          // rarity glow
          g.save();
          g.strokeStyle = rarityOf(pc); g.lineWidth = 1; g.shadowColor = rarityOf(pc); g.shadowBlur = 4;
          g.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
          g.restore();
          if (pc.rogue) {
            g.fillStyle = 'rgba(255,40,40,.45)'; g.fillRect(b.x, b.y, b.w, b.h);
            tag(g, '!', b.x + b.w / 2, b.y - 4, '#ff4646');
          } else if (station.ready(pc, now)) {
            // READY DOT (owner: "upgraded computers waiting to be clicked get the art
            // treatment"): game palette color by upgrade tier, bigger and glowier the
            // more upgraded, plus orbiting sparkles from tier 3. Tier 6 cycles the sunset.
            const t = station.colorTier(station.pcTiers, pc);
            const bob = Math.sin(now / 200) * (1.5 + t * 0.3), cx = b.x + b.w / 2, cy = b.y - 5 - t * 0.5 + bob;
            const col = t >= 6 ? SUNSET[Math.floor(now / 120) % SUNSET.length] : READY[t - 1];
            // Owner: the bulb gets bigger the more it's holding (prompts one click gives), up to 5x:
            // 1 prompt = 1x, 10 = 2x, 100 = 3x, 1,000 = 4x, 10,000+ = 5x.
            const holds = station.promptsPerClick(pc, null);
            const grow = Math.min(5, Math.max(1, 1 + Math.log10(Math.max(1, holds))));
            const r = (2.5 + t * 0.5) * grow, pulse = 0.5 + 0.5 * Math.sin(now / 150);
            g.save();
            g.shadowColor = col; g.shadowBlur = 2 + t * 2 * pulse;
            g.fillStyle = col; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
            g.restore();
            g.fillStyle = '#160a28'; g.fillRect(cx - 1.5, cy + r - 1, 3, 2); // bulb base
            g.fillStyle = '#fff'; g.fillRect(Math.round(cx - r / 2), Math.round(cy - r / 2), 1, 1); // shine
            for (let i = 0; i < t - 2; i++) { // sparkles orbit faster on better computers
              const a = now / (400 - t * 40) + i * Math.PI * 2 / (t - 2);
              g.fillStyle = SUNSET[(i + Math.floor(now / 200)) % SUNSET.length];
              g.fillRect(Math.round(cx + Math.cos(a) * (r + 4)), Math.round(cy + Math.sin(a) * (r + 3)), 1.5, 1.5);
            }
          } else {
            const left = (pc.readyAt - now) / station.cooldownMs(pc);
            g.fillStyle = '#111'; g.fillRect(b.x + 2, b.y - 4, b.w - 4, 2);
            g.fillStyle = '#4fd463'; g.fillRect(b.x + 2, b.y - 4, (b.w - 4) * Math.max(0, Math.min(1, 1 - left)), 2);
          }
        } });
      }
    }
    return out;
  }

  // Signs for the upgrade station and the server room (their outlines don't draw in the game).
  function pads(world, allBots) {
    const out = [];
    for (const r of world.rooms) for (const o of r.objects) {
      if (o.action === 'upgrade_computer' && station.count('pc') > 0) {
        const x = r.px + o.x, y = r.py + o.y, w = o.s.w, h = o.s.h;
        out.push({ depth: y - h, draw: g => {
          g.fillStyle = '#1c1e2b'; g.fillRect(x, y - h, w, h);
          g.strokeStyle = '#f2c94c'; g.lineWidth = 1; g.strokeRect(x + 0.5, y - h + 0.5, w - 1, h - 1);
          tag(g, 'UPGRADES', x + w / 2, y - h / 2, '#f2c94c');
        } });
      }
      if (o.action === 'unlock_server_room' && o.expand && allBots) {
        const x = r.px + o.x, y = r.py + o.y, w = o.s.w, h = o.s.h;
        out.push({ depth: y, draw: g => {
          g.fillStyle = '#2b0f14'; g.fillRect(x + 4, y - h + 14, w - 8, h - 28);
          g.strokeStyle = '#ff4646'; g.strokeRect(x + 4.5, y - h + 14.5, w - 9, h - 29);
          tag(g, (r.id === 'main' ? 'SERVER ROOM' : 'BIGGER ROOM') + ' →', x + w / 2, y - h / 2, '#ff6b6b');
        } });
      }
    }
    return out;
  }

  // A 1-pixel outline of a sprite's shape (hollow inside), made once and cached.
  const outlines = new Map();
  function outline(s, sx, sy, sw, sh, can, w = sw, h = sh) {
    const key = `${s.img.src}|${sx},${sy}|${can}`;
    if (outlines.has(key)) return outlines.get(key);
    const color = can ? '#ffd84a' : '#b84a4a';
    const shape = document.createElement('canvas'); shape.width = w; shape.height = h;
    const sg = shape.getContext('2d'); sg.imageSmoothingEnabled = false;
    sg.drawImage(s.img, sx, sy, sw, sh, 0, 0, w, h);
    sg.globalCompositeOperation = 'source-in'; sg.fillStyle = color; sg.fillRect(0, 0, w, h);
    const c = document.createElement('canvas'); c.width = w + 2; c.height = h + 2;
    const cg = c.getContext('2d');
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) cg.drawImage(shape, dx, dy); // shape grown by 1px
    cg.globalCompositeOperation = 'destination-out'; cg.drawImage(shape, 1, 1); // cut out the middle
    cg.globalCompositeOperation = 'destination-over'; cg.globalAlpha = 0.12; cg.drawImage(shape, 1, 1); // faint fill
    outlines.set(key, c);
    return c;
  }

  // Small outlined label.
  function tag(g, text, cx, cy, color) {
    g.font = 'bold 8px Consolas, monospace';
    const w = g.measureText(text).width;
    g.fillStyle = '#000b'; g.fillRect(cx - w / 2 - 2, cy - 6, w + 4, 9);
    g.fillStyle = color; g.fillText(text, cx - w / 2, cy + 1);
  }

  // Boxes Space can use: buy spots you can buy now and computers you own.
  function boxes() {
    return station.slotObjects
      .filter(f => /^(desk|pc|bot)_/.test(f.o.slot) && (station.buyable(f.o.slot) || (f.o.slot.startsWith('pc_') && station.owned(f.o.slot))))
      .map(boxOf);
  }

  return { targetAt, things, pads, boxes, rarityOf, RARITY };
}
