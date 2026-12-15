// MAIN: loads the data, builds every part of the game, and runs the loop.

import { loadTab, loadTuning, loadJson, loadSections } from './systems/sheet.js';
import { loadState, saveState, wipeSave } from './systems/save.js';
import { createPrompting } from './systems/prompting.js';
import { createEconomy, fmt } from './systems/economy.js';
import { createFocus } from './systems/focus.js';
import { createShop } from './systems/shop.js';
import { createTiers } from './systems/tiers.js';
import { createStation } from './systems/station.js';
import { loadSprites, drawSprite } from './room/sprites.js';
import { createWorld } from './room/world.js';
import { createRomeo } from './room/romeo.js';
import { createDevGrid } from './room/devgrid.js';
import { createBots } from './room/bots.js';
import { autoTag } from './room/autotag.js';
import { createRoomView } from './room/roomview.js';
import { createStationWindow } from './gui/station.js';
import { createIdeas } from './systems/ideas.js';
import { createMindWindow } from './gui/mind.js';
import { createBaseball } from './gui/baseball.js';
import { createDesktop } from './gui/desktop.js';
import { createSidebar } from './gui/sidebar.js';
import { createSound } from './systems/sound.js';

// Sound effects (art/sfx, rules in SOUND_GUIDE.md). Global so any module can play one.
globalThis.sfx = createSound();
import { createPortrait } from './gui/portrait.js';
import { createMinimap } from './gui/minimap.js';
import { createPC } from './gui/pc.js';
import { createHud } from './gui/hud.js';
import { createStore } from './gui/store.js';
import { createAutoPrompt } from './systems/autoprompt.js';
import { gameTime } from './systems/clock.js';
import { createFocusBar } from './gui/focusbar.js';
import { createFloaters } from './gui/floaters.js';
import { createBrrr } from './gui/brrr.js';
import { bigNumber } from './systems/numbers.js';
import { showTitle } from './gui/title.js';
import { createTexts } from './gui/texts.js';
import { createClaims } from './gui/claims.js';
import { createMobile } from './gui/mobile.js';
import { createCasino } from './gui/casino.js';
import { createCompletion } from './gui/completion.js';
import { createStatsPanel } from './gui/statspanel.js';
const mobile = createMobile(); // phones: touch buttons, drawer, turn-your-phone card
import { createDiary } from './systems/diary.js';

// The title screen shows while everything loads; the game starts on Start.
const titleDone = showTitle();

const [tuning, prompts, words, isms, shopRows, botRows, tieredRows, mindRows, autoRows, layout, spriteDefs, engineRows, textRows] = await Promise.all([
  loadTuning(), loadTab('prompts'), loadTab('word_lists'), loadTab('romeo_isms'), loadTab('shop'),
  loadSections('bot_upgrades'), loadSections('tiered_upgrades'), loadTab('mind_tree'), loadTab('auto_prompts'),
  loadJson('rooms'), loadJson('sprites'), loadTab('money_engines'), loadTab('homie_texts'),
]);
const state = loadState();
const sprites = await loadSprites(spriteDefs);

// ---------- systems ----------
const floaters = createFloaters({ tuning });
const notify = floaters.notify;
// The Mind tree: ideas bought with prompts. Its effects reach into most systems below.
const ideas = createIdeas({ state, tuning, rows: mindRows, notify });
const economy = createEconomy({ state, tuning, notify, ask: floaters.ask, ideas, engineRows });
const diary = createDiary({ state, tuning, notify }); // calendar: tokens per day, milestones, GTA VI date
const auto = createAutoPrompt({ state, tuning, rows: autoRows, economy, ideas, getFocus: () => focus });
let shop; // focus and shop need each other: the gaming chair changes Focus drain
const focus = createFocus({
  state, tuning, notify, drainMultiplier: () => shop.drainMultiplier(), ideaMult: ideas.mult,
  // Out of Focus: offer a way out right away, so he's never stuck.
  onFried: () => floaters.ask({
    title: "Romeo's fried",
    text: "No Focus left, so no prompting. Rest to get it back. Computers still pay out if you click them.",
    yes: 'Nap in bed (free)', no: state.weed > 0 ? 'Smoke a joint' : 'Later',
    onYes: () => { pc.close?.(); focus.nap(); },
    onNo: () => { if (state.weed > 0) focus.smoke(); },
  }),
});
shop = createShop({ state, rows: shopRows, economy, focus, notify, ideas });
// Shop items with a `key*amount` effect stack with the Mind tree (owner: everything buyable must do something).
{ const ideaMult = ideas.mult; ideas.mult = k => ideaMult(k) * shop.mult(k); }
// Tiered things (4 buys per tier, top tier unlimited): computers and bots.
const pcStats = tieredRows.filter(r => r.set === 'Computer' && r.stat);
const botStats = botRows.filter(r => r.id.startsWith('up_'));
const pcTiers = createTiers({ tiers: tieredRows.filter(r => /^pc_t\d/.test(r.id)), stats: pcStats, tuning, state });
const botTiers = createTiers({ tiers: botRows.filter(r => /^bot_t\d/.test(r.id)), stats: botStats, tuning, state });
// Start values at the bottom of the Bot upgrades tab (value in the 4th column).
const botStart = Object.fromEntries(botRows.filter(r => !/^(bot_t|up_)/.test(r.id)).map(r => {
  const v = r.effect_per_buy_tiers_1_to_4, n = Number(v);
  return [r.id, v !== '' && !Number.isNaN(n) ? n : v];
}));
const prompting = createPrompting({ state, tuning, prompts, words, isms, focus, ideas });

// ---------- room ----------
// Rooms you haven't bought yet aren't shown at all.
autoTag(layout); // slots and click actions from the art, so editor saves can't break them
const ownedLayout = { ...layout, rooms: layout.rooms.filter(r => state.roomsOwned.includes(r.id)) };
// The "next room" spot only counts in the last room you own, and only if there is a next room.
const nextRoom = layout.rooms.find(r => !state.roomsOwned.includes(r.id));
for (const r of ownedLayout.rooms) for (const o of r.objects) if (o.action === 'unlock_server_room') o.expand = !!nextRoom && r === ownedLayout.rooms.at(-1);
let station; // the world asks the station what's been bought yet
const PC_MODEL = { agent_intern: 'ti99', agent_junior: 'pet', agent_senior: 'mac', agent_manager: 'ibm' };
const world = createWorld(ownedLayout, sprites, {
  skin: o => {
    const pc = o.slot?.startsWith('pc_') && PC_MODEL[o.sprite] && state.slots[o.slot];
    if (!pc) return null;
    // Owner: a fully upgraded computer turns into the next PC (TI-99 → PET → Mac → IBM).
    // Each tier up moves one model on too; it stops at the IBM.
    const MODELS = ['ti99', 'pet', 'mac', 'ibm'];
    const step = (pc.tier || 1) - 1 + (station.pcTiers.maxed(pc) ? 1 : 0);
    const model = MODELS[Math.min(MODELS.length - 1, MODELS.indexOf(PC_MODEL[o.sprite]) + step)];
    return sprites[`pc_${model}_t${station.colorTier(station.pcTiers, pc)}`];
  },
  visible: o => o.slot ? station.owned(o.slot)
    : o.action === 'unlock_server_room' ? o.expand && station.allBotsBought()
    : o.action === 'upgrade_computer' ? false // upgrades live on desks, bots and chargers now
    : o.action !== 'buy_bots', // bot spots are drawn and clicked by the room view
});
station = createStation({ state, tuning, world, economy, notify, pcTiers, botTiers, botStart, ideas });
const bots = createBots({ state, station, world, sprites, tuning });
// DELEGATE CODE (Shop, owner): Vibe Code becomes Delegate Code once 4+ computers are owned and
// it is bought. Each bot out working (not charging) adds delegate_bonus_per_bot to Romeo's prompts.
const delegating = () => (state.owned.shop_delegate_code || 0) > 0;
const workingBots = () => Object.values(bots.bots).filter(b => b.mode !== 'charging' && b.mode !== 'to_charger').length;
const delegateBonus = () => delegating() ? 1 + tuning.delegate_bonus_per_bot * workingBots() : 1;
prompting.hooks.bonus = delegateBonus;
globalThis.romeoDelegate = { delegating, delegateBonus };
const sidebar = createSidebar({ state, station, bots, world });
// STATS PANEL (owner): right column, live per-second numbers + every computer and bot.
const statsPanel = createStatsPanel({ state, station, bots, focus });
const romeo = createRomeo({ world, sprites, tuning, state });
const grid = createDevGrid({ world, tile: layout.tile });

// ---------- screens ----------
let store;
const pc = createPC({ state, tuning, prompting, focus, onSend: () => saveState(state), onTab: () => store?.render(true) });
store = createStore({ state, shop, economy, pc, auto, station });
const roomView = createRoomView({ state, station, sprites, economy, world });
const mindWin = createMindWindow({ state, ideas });
const baseball = createBaseball({ state, tuning, focus });
const portrait = createPortrait({ state, focus, pc });
const minimap = createMinimap({ state, world, bots, station, romeo });
const desktop = createDesktop({
  economy, diary, ideas,
  state, tuning, pc, ideas, notify, ask: floaters.ask, openMind: () => mindWin.open('pc'),
  wipe: () => { if (confirm('Wipe the save and start over?')) { wipeSave(); location.reload(); } },
});
const stationWin = createStationWindow({ state, station, economy, notify, rarityOf: roomView.rarityOf, pcStats, botStats });
// NUMBER BRRR (pillar): every gain and loss is shown as factor-pair chips (gui/brrr.js).
const brrr = createBrrr({ tuning, state });
const hud = createHud({ state, tuning, brrr });
// Homie emails: a friend emails every few minutes, unless a window or popup is up.
const texts = createTexts({
  state, tuning, rows: textRows, economy,
  onMail: () => { if (pc.isOpen) { desktop.drawIcons(); if (desktop.emailOpen) desktop.renderEmail(); } },
  busy: () => !document.getElementById('title').hidden || !document.getElementById('ask').hidden || !document.getElementById('welcome').hidden || !document.getElementById('baked').hidden,
});
const focusBar = createFocusBar({ state, focus, brrr, tuning });
// Claim boxes: paydays and side hustles wait for a click (Auto-claim in the Shop skips it).
const claims = createClaims({ state, economy, brrr, tuning, onMail: () => { if (pc.isOpen) { desktop.drawIcons(); if (desktop.emailOpen) desktop.renderEmail(); } } });
globalThis.romeoClaims = claims; // Email's CLAIM button
globalThis.romeoEconomy = economy; // Email's ACCEPT OFFER button
economy.hooks.onMail = () => { if (pc.isOpen) { desktop.drawIcons(); if (desktop.emailOpen) desktop.renderEmail(); } };
// DEBT SHAVE (owner): red minus chips pop off the money counter and fly to the card.
economy.hooks.onShave = n => {
  const r = document.getElementById('money')?.getBoundingClientRect();
  if (r?.width) brrr.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, amount: -n, kind: 'money', fmt: v => '$' + fmt(v), to: 'card' });
};
// GAME % COMPLETE (owner): starts at 97.0000001, never reaches 100.
const completion = createCompletion({ state, tuning, shopRows: shopRows.filter(r => r.id), mindRows: mindRows.filter(r => r.id), engines: economy.engines, rooms: layout.rooms });
// PAID EVERY HOUR (owner): every prompt pays the job + side hustles, so money brrrs every prompt.
const payEl = document.getElementById('paybuild');
function drawPay() {
  const r = economy.rates();
  const bits = [`JOB +$${r.job.toFixed(2)}/HR`];
  if (r.hustle) bits.push(`HUSTLES +$${r.hustle.toFixed(2)}/HR`);
  payEl.textContent = bits.join(' · ');
}
// Casino app on the PC (owner). Blackjack first.
globalThis.romeoCasino = createCasino({ state, tuning, economy, brrr, focus });

// ---------- actions (what clicking an object does) ----------
const ACTIONS = {
  open_pc: () => romeo.goTo('main', () => (desktop.drawIcons(), pc.openApp('desktop'))),
  upgrade_computer: () => stationWin.open(),
  // All bots bought -> you may buy the next room. Rooms cost x10 each.
  unlock_server_room: () => {
    const next = layout.rooms.find(r => !state.roomsOwned.includes(r.id));
    if (!next || !station.allBotsBought()) return;
    const price = tuning.server_room_price * 10 ** (state.roomsOwned.length - 1);
    floaters.ask({
      title: `Buy the ${next.name.toLowerCase()}?`, text: `$${fmt(price)}. More space for desks, computers and bots.`,
      yes: 'Buy it', no: 'Not yet',
      onYes: () => {
        if (!economy.spend(price)) return notify("Can't afford it, even on the card", 'bad');
        state.roomsOwned.push(next.id);
        saveState(state);
        location.reload(); // rebuild the world with the new room
      },
    });
  },
  // Weed stash (the blue locker): smoke a joint if there's any left.
  // The bed: think (Mind tree) or sleep (free Focus).
  nap: () => floaters.ask({
    title: 'The bed',
    text: `${Math.floor(state.promptBank).toLocaleString()} prompts to spend on ideas.`,
    yes: 'Open the Mind tree', no: focus.smoking() ? 'Close' : 'Take a nap',
    onYes: () => mindWin.open('bed'),
    onNo: () => { if (!focus.smoking()) focus.nap(); },
    escCloses: true, // both buttons are choices, so Esc means neither
  }),
  weed_stash: () => {
    if (focus.smoking()) return;
    if (state.weed < 1) return notify('The stash is empty. Buy more in the Shop.', 'bad');
    focus.smoke();
  },
};
// Hover text that changes with the game state.
const LIVE_LABELS = {
  nap: () => focus.smoking() ? `Bed (${focus.restLabel()})` : 'Bed: Mind tree or nap',
  weed_stash: () => focus.smoking() ? focus.restLabel() : state.weed ? `Smoke a joint (${state.weed} left)` : 'Weed stash (empty)',
};

// ---------- canvas and mouse ----------
const canvas = document.getElementById('room');
const g = canvas.getContext('2d');
g.imageSmoothingEnabled = false; // sharp pixels: no blur when sprites are scaled
const OFFSET = 16; // margin so the walls aren't cut off
// CAMERA: the view is one room wide (fixed zoom, so new rooms never zoom you
// out); it slides to whichever room Romeo is in.
const VIEW_W = Math.max(...world.rooms.map(r => r.pw)) + 16;
// Game-pixel size of the view (LW x LH). The canvas itself is drawn at full screen
// resolution (RS screen pixels per game pixel) so text is sharp, not blown up.
const LW = VIEW_W + OFFSET;
let RS = 1;
let camX = 0;
function cameraTarget() {
  const x = romeo.me.x;
  const r = world.roomAt(x, romeo.me.y) || world.rooms.reduce((a, b) => Math.abs(b.px + b.pw / 2 - x) < Math.abs(a.px + a.pw / 2 - x) ? b : a);
  return r.px + r.pw / 2 - VIEW_W / 2 + 8;
}
const LH = world.height + OFFSET;

// Scales the room up to fill the window, in half steps so pixels stay crisp.
function fitCanvas() {
  const stage = canvas.parentElement;
  // Room sits between the left and right columns (on phones the left column is a drawer).
  const side = document.body.classList.contains('touch') ? 0 : 2 * (document.getElementById('sidecol').offsetWidth + 24);
  const fit = Math.min((stage.clientWidth - side) / LW, stage.clientHeight / LH);
  // Whole steps in real screen pixels (Windows 125%/150% scaling included), so every pixel is the same size.
  const dpr = devicePixelRatio || 1;
  // Phones: fill the screen (any size); desktop: whole pixel steps so pixels stay even.
  const scale = document.body.classList.contains('touch') ? fit : fit * dpr >= 1 ? Math.floor(fit * dpr) / dpr : fit;
  RS = Math.max(1, Math.round(scale * dpr)); // whole screen pixels per game pixel
  canvas.width = LW * RS; canvas.height = LH * RS;
  g.imageSmoothingEnabled = false;
  canvas.style.width = LW * scale + 'px';
  canvas.style.height = LH * scale + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();
camX = cameraTarget();

function toWorld(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * LW / r.width - OFFSET + camX,
    y: (e.clientY - r.top) * LH / r.height - OFFSET,
  };
}

// What a click on (x, y) would do, and what to call it.
function targetAt(x, y) {
  // Upgrades live on the thing: computers/buy spots first, then desks and chargers, then bots.
  const slotTarget = roomView.targetAt(x, y, Date.now());
  if (slotTarget) return slotTarget;
  for (const f of station.slotObjects) {
    const slot = f.o.slot, kind = slot.split('_')[0];
    if ((kind !== 'desk' && kind !== 'charger') || !f.o.s) continue;
    const n = station.num(slot), left = f.room.px + f.o.x, bottom = f.room.py + f.o.y;
    if (x < left || x >= left + f.o.s.w || y < bottom - f.o.s.h || y >= bottom) continue;
    if (kind === 'desk' && station.owned('pc_' + n)) return { label: 'Upgrade this computer', run: () => stationWin.open('pc', 'pc_' + n) };
    if (kind === 'charger' && station.owned('bot_' + n)) return { label: 'Upgrade chargers', run: () => stationWin.open('charger', slot) };
  }
  for (const [slot, b] of Object.entries(bots.bots)) {
    if (Math.abs(x - b.x) < 12 && y > b.y - 34 && y < b.y + 4) return { label: `Upgrade ${state.slots[slot]?.name || 'this bot'}`, run: () => stationWin.open('bot', slot) };
  }
  const obj = world.objectAt(x, y);
  if (obj) return { label: LIVE_LABELS[obj.action]?.() ?? obj.label, run: ACTIONS[obj.action] };
  const room = world.roomAt(x, y);
  if (room && room.id !== state.romeoRoom) return { label: `Go to ${room.name}`, run: () => romeo.goTo(room.id) };
  return null;
}

const tip = document.getElementById('tip');
canvas.addEventListener('mousemove', e => {
  const p = toWorld(e), t = targetAt(p.x, p.y);
  grid.mouse.x = p.x; grid.mouse.y = p.y;
  canvas.style.cursor = t ? 'pointer' : 'default';
  tip.hidden = !t;
  if (t) {
    const stage = canvas.parentElement.getBoundingClientRect();
    tip.textContent = t.label;
    tip.style.left = (e.clientX - stage.left) + 'px';
    tip.style.top = (e.clientY - stage.top) + 'px';
  }
});
canvas.addEventListener('mouseleave', () => { tip.hidden = true; });
canvas.addEventListener('click', e => {
  if (pc.isOpen || stationWin.isOpen || mindWin.isOpen) return;
  const p = toWorld(e), t = targetAt(p.x, p.y);
  if (t) t.run?.();
  else if (mobile.on) romeo.walkTo(p.x, p.y); // phones: tap the floor to walk there
});

// Room editor: opens in this same window (it has a Back to game button).
document.getElementById('to-editor').addEventListener('click', () => { saveState(state); location.href = 'editor.html'; });
// Refresh: reloads the code and data but keeps your save.
document.getElementById('refresh').addEventListener('click', () => { saveState(state); location.reload(); });
document.getElementById('wipe').addEventListener('click', () => {
  if (confirm('Wipe the save and start over?')) { wipeSave(); location.reload(); }
});

// ---------- SPACE: interact with whatever Romeo is next to ----------
// Everything clickable (furniture with an action, buy spots, computers),
// as boxes in world pixels. The closest one within reach is the one Space uses.
const REACH = 22; // pixels from his feet to the edge of the thing
function clickableBoxes() {
  const out = [];
  for (const r of world.rooms) for (const o of r.objects) {
    if (!o.action || o.slot || o.action === 'buy_bots') continue;
    if (!world.isVisible(o)) continue;
    out.push({ x: r.px + o.x, y: r.py + o.y - o.s.h, w: o.s.w, h: o.s.h });
  }
  for (const box of roomView.boxes()) out.push(box);
  return out;
}
function nearestTarget() {
  const { x, y } = romeo.me;
  let best = null, bestD = REACH;
  for (const b of clickableBoxes()) {
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w)), dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    const d = Math.hypot(dx, dy);
    if (d <= bestD) {
      const t = targetAt(b.x + b.w / 2, b.y + b.h / 2);
      if (t) { best = { box: b, t }; bestD = d; }
    }
  }
  return best;
}
addEventListener('keydown', e => {
  if (e.key !== ' ' || e.target.matches('input, textarea, select, button')) return;
  if (!document.getElementById('title').hidden || pc.isOpen || stationWin.isOpen || mindWin.isOpen) return;
  e.preventDefault();
  const near = nearestTarget();
  if (!near) return;
  romeo.interact();
  near.t.run?.();
});
// Esc closes the upgrade station and Mind tree too (the PC already does this).
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  document.getElementById('station').hidden = true;
  document.getElementById('mind').hidden = true;
});
// The SPACE key cap (art/keys) over the thing he'd use, with what it does.
// It bobs like the status bubbles and sinks for a moment when Space is pressed.
const keyArt = {};
for (const n of ['key_space_idle', 'key_space_pressed']) { keyArt[n] = new Image(); keyArt[n].src = `../art/keys/${n}.png`; }
let spacePressedUntil = 0;
addEventListener('keydown', e => { if (e.key === ' ') spacePressedUntil = performance.now() + 150; });
function drawSpaceHint(g) {
  const near = nearestTarget();
  if (!near) return;
  const { box, t } = near, cx = box.x + box.w / 2;
  const now = performance.now(), pressed = now < spacePressedUntil;
  const cap = keyArt[pressed ? 'key_space_pressed' : 'key_space_idle'];
  if (!cap.complete) return;
  g.font = 'bold 7px Consolas, monospace';
  const label = t.label || '', lw = g.measureText(label).width;
  const total = cap.width + 3 + lw + 4;
  const bob = pressed ? 0 : Math.round(Math.sin(now / 250) * 1.5);
  const x0 = Math.round(Math.max(2, Math.min(world.width - total - 2, cx - total / 2))); // keep it on screen
  const y0 = Math.round(box.y - cap.height - 4 + bob);
  g.drawImage(cap, x0, y0);
  g.fillStyle = '#000b'; g.fillRect(x0 + cap.width + 3, y0 + 2, lw + 4, 10);
  g.fillStyle = '#ffd26e'; g.fillText(label, x0 + cap.width + 5, y0 + 10);
}

// ---------- debug ----------
// Type romeo.state in the browser console to see or change the game while testing.
window.romeo = { brrr, texts, targetAt, auto, desktop, mindWin, state, tuning, ideas, prompting, station, bots, shop, economy, focus, pc, world, me: romeo.me };

// ---------- loop ----------
let last = performance.now();
let sinceSave = 0;
let sinceStore = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  romeo.update(dt);
  bots.update(dt, Date.now());
  focus.update(dt);
  baseball.update(dt, now);
  sidebar.update(dt);
  statsPanel.update(dt);
  desktop.update(dt);
  auto.update(dt);
  portrait.update();
  // Background loops (art/sfx/pack): room hum always, server hum in a computer
  // room, charging buzz while any bot sits on its charger. Sigh when Focus hits 0.
  sfx.loop('room_hum_loop', true, 0.12);
  sfx.loop('server_hum_loop', (state.romeoRoom || 'main') !== 'main', 0.18);
  sfx.loop('bot_charging_loop', Object.values(bots.bots).some(b => b.mode === 'charging'), 0.1);
  if (state.focus <= 0 && !frame.sighed) { frame.sighed = true; sfx.say('vo_sigh'); } else if (state.focus > 0) frame.sighed = false;
  minimap.update(dt);
  economy.update();
  texts.update(now);
  claims.update();
  completion.update(dt);
  drawPay();
  diary.update();
  if (station.allBotsBought()) state.events.all_bots = true; // unlocks the Bot manager in the Shop
  pc.update(now, dt);
  hud.update(dt, now);
  focusBar.update();
  floaters.update(now);
  brrr.update(now);
  sinceStore += dt;
  if (sinceStore > 0.25) { store.render(); stationWin.render(); mindWin.render(); sinceStore = 0; }

  g.setTransform(RS, 0, 0, RS, 0, 0);
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#1e1f2c';
  g.fillRect(0, 0, LW, LH);
  g.save();
  camX += (cameraTarget() - camX) * Math.min(1, dt * 8);
  g.translate(Math.round(OFFSET - camX), OFFSET);
  world.drawRooms(g);
  const wall = Date.now(); // computers use real time, so they keep working while you're away
  const things = [...world.standing(), ...roomView.things(wall), ...roomView.pads(world, station.allBotsBought()), ...bots.things(now)];
  // SUPER FOCUS (owner): Romeo glows in our sunset colors while he's in the flow state.
  things.push({ depth: romeo.me.y, draw: g2 => {
    if (!focus.superFocus()) return romeo.draw(g2, now);
    const SUNSET = ['#ffff55', '#ff963c', '#ff46a0', '#962878', '#3ce6ff'];
    g2.save();
    g2.shadowColor = SUNSET[Math.floor(now / 160) % SUNSET.length];
    g2.shadowBlur = 18 + 8 * Math.sin(now / 150);
    romeo.draw(g2, now); romeo.draw(g2, now); // twice = brighter glow
    g2.restore();
  } });
  things.sort((a, b) => a.depth - b.depth).forEach(t => t.draw(g));
  if (!pc.isOpen && !stationWin.isOpen && !mindWin.isOpen && !mobile.on) drawSpaceHint(g); // phones use the USE button
  floaters.draw(g, romeo.me.x, romeo.me.y, now);
  grid.draw(g);
  g.restore();

  sinceSave += dt;
  if (sinceSave > 3) { saveState(state); sinceSave = 0; }
  requestAnimationFrame(frame);
}
await titleDone;
requestAnimationFrame(frame);
addEventListener('beforeunload', () => saveState(state));

// ---------- WELCOME BACK: Prompt + kept going while the game was closed ----------
// Shown as the AI asking you to approve what it did. Both buttons approve.
{
  const before = { money: state.money, card: state.cardBalance, paydays: state.paydaysPaid };
  const away = auto.offline();
  if (away && away.seconds >= 300) {
    economy.update(); // paydays and interest for the hours that passed
    const card = document.getElementById('welcome');
    const h = Math.floor(away.seconds / 3600), m = Math.floor(away.seconds % 3600 / 60);
    card.querySelector('.wb-intro').textContent = `Gone for ${h ? h + ' hours ' : ''}${m} minutes. The AI kept going. It wants you to approve what it did:`;
    const lines = [
      ['add', `+ ${fmt(away.prompts)} prompts sent (${away.name})`],
      ['add', `+ ${fmt(away.tokens)} tokens burned`],
    ];
    const paid = state.paydaysPaid - before.paydays;
    if (paid) lines.push(['add', `+ ${paid} payday${paid > 1 ? 's' : ''}: $${fmt(state.money - before.money)}`]);
    if (state.cardBalance > before.card) lines.push(['sub', `- card interest: $${fmt(state.cardBalance - before.card)}`]);
    if (away.stopped === 'approvals') lines.push(['warn', `! AUTO stopped at ${tuning.approvals_max} prompts waiting for approval.`]);
    if (away.stopped === 'focus') lines.push(['warn', '! AUTO stopped: Romeo ran out of Focus.']);
    lines.push(['warn', ['! 1 bot went rogue. It is fine.', '! Rewrote main.js. Kept a backup. Probably.', '! Added horses. Nobody asked.'][Math.floor(Math.random() * 3)]]);
    const diff = card.querySelector('.wb-diff');
    diff.replaceChildren(...lines.map(([k, t]) => Object.assign(document.createElement('div'), { className: k, textContent: t })));
    card.hidden = false;
    const close = () => { card.hidden = true; removeEventListener('keydown', key, true); };
    const key = e => { if ([' ', 'Enter', 'Escape'].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    card.querySelectorAll('button').forEach(b => b.onclick = close);
    auto.approve(); // the welcome window IS the batch approval
    addEventListener('keydown', key, true);
    saveState(state);
  }
}

// ---------- AUTO button in Vibe Code + approvals ----------
// Every AUTO prompt waits for approval. At the PC, Romeo clicks through them:
// one popup each, Space = APPROVE. Auto-approve (Shop) skips all this.
{
  const b = document.getElementById('auto-btn');
  const ASKS = ['Run npm install horse-economy?', 'Delete tests that were failing?', 'Rewrite main.js from scratch?', 'Give the bots admin rights?', 'Push straight to main?', "Add multiplayer to the pause menu?", 'Spend $40 on more tokens?', 'Rename every variable to "thing"?'];
  let approving = false;
  function approveNext() {
    if (!state.approvals) { approving = false; return; }
    approving = true;
    floaters.ask({
      title: `Approve? (${state.approvals} waiting)`, text: ASKS[Math.floor(Math.random() * ASKS.length)],
      yes: 'APPROVE', no: 'Later', escCloses: true,
      onYes: () => { auto.approve(1); approveNext(); }, onNo: () => { approving = false; },
    });
  }
  b.onclick = () => (state.approvals && !auto.autoApprove() ? approveNext() : auto.toggle());
  // Owner bug "auto prompt doesn't seem to work after you buy it": it worked, but
  // silently. Now every AUTO prompt shows in the Vibe Code chat with the AI's
  // answer, pops over Romeo's head, and a pause says why.
  auto.hooks.onBuy = r => { if (r === auto.AUTO) notify('AUTO is ON. Switch it with the AUTO button in Vibe Code', 'good'); };
  auto.hooks.onFire = n => {
    const p = prompting.randomPrompt();
    pc.addLine('romeo', `[AUTO${n > 1 ? ` ×${n.toLocaleString()}` : ''}] ${p.text}`);
    pc.addLine('ai', p.reply);
    notify(n > 1 ? `AUTO sent ${n.toLocaleString()} prompts` : 'AUTO sent a prompt', 'good', true);
    sfx.play('prompt_done', { volume: 0.4 });
  };
  let lastWhy = null;
  setInterval(() => {
    const why = auto.on() ? auto.blocked() : null;
    if (why && why !== lastWhy) notify(why === 'approvals' ? `AUTO paused: ${state.approvals} prompts need approval at the PC` : 'AUTO paused: Romeo is out of Focus', 'bad');
    lastWhy = why;
  }, 500);
  setInterval(() => {
    b.hidden = !auto.owned();
    const why = auto.on() && auto.blocked();
    b.textContent = state.approvals && !auto.autoApprove() ? (why === 'approvals' ? `APPROVE ${state.approvals} (AUTO waiting)` : `${auto.on() ? 'AUTO ON · ' : ''}APPROVE ${state.approvals}`)
      : !auto.on() ? 'AUTO OFF' : why === 'focus' ? 'AUTO: no Focus' : 'AUTO ON';
    // Visible cooldown (owner): a bar along the button fills up to the next auto prompt.
    const step = auto.seconds() * 1000, left = state.autoNext ? state.autoNext - Date.now() : step;
    b.style.setProperty('--pn', auto.on() && !why ? Math.max(0, Math.min(1, 1 - left / step)) : 0);
    b.classList.toggle('gold', auto.on() && !why);
    // Coming back to the PC with approvals waiting: start clicking through them.
    if (pc.isOpen && pc.app === 'chat' && state.approvals >= tuning.approvals_max && !auto.autoApprove() && !approving) approveNext();
  }, 100);
}

// ---------- BRRR AT THE SOURCE: chips burst out of the computer and fly to the counters ----------
// World pixel -> screen pixel (HTML over the canvas, so text stays sharp at any zoom).
function toScreen(x, y) {
  const rect = canvas.getBoundingClientRect(), k = rect.width / LW;
  return { x: rect.left + (x + OFFSET - camX) * k, y: rect.top + (y + OFFSET) * k };
}
station.hooks.onCollect = (slot, n, byBot, tokens) => {
  let at = null;
  for (const r of world.rooms) for (const o of r.objects) if (o.slot === slot) at = { x: r.px + o.x + o.s.w / 2, y: r.py + o.y - o.s.h };
  if (!at) return;
  const p = toScreen(at.x, at.y);
  brrr.burst({ x: p.x, y: p.y, amount: n, kind: 'prompts', fmt: v => bigNumber(v), to: 'bank' });
  if (tokens) setTimeout(() => brrr.burst({ x: p.x, y: p.y - 10, amount: tokens, kind: 'tokens', fmt: bigNumber, to: 'tokens' }), 150);
};
// Romeo brrrs too: Focus and money chips pop off his head in the room.
brrr.setRomeo(() => (pc.isOpen || stationWin.isOpen || mindWin.isOpen) ? null : toScreen(romeo.me.x, romeo.me.y - 30));

// ---------- UI sounds: every button clicks; APPROVE has its own ----------
addEventListener('click', e => {
  const b = e.target.closest?.('button');
  if (!b) return;
  if (b.id === 'start') sfx.play('start_press');
  else if (b.closest('#ask') && b === b.parentElement.firstElementChild || b.classList.contains('wb-yes')) sfx.play('approve');
  else sfx.play('ui_click', { volume: 0.6 });
}, true);
