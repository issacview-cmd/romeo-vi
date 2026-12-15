// STATION: desks, computers and bots in the rooms (the owner's template).
//   Buy a desk → buy a computer on it → click the computer when its bulb is
//   yellow → upgrade it at the station → buy a bot for it → all bots bought
//   unlocks buying the server room.
// Room slots come from data/rooms.json: objects tagged slot "desk_1", "pc_1",
// "bot_1", "charger_1". Slot n of each kind belongs together.
// Saved in state.slots: { desk_1: {}, pc_1: { tier, buys, readyAt, rogue }, bot_1: { tier, buys } }.

import { randomBetween } from './numbers.js';

export function createStation({ state, tuning, world, economy, notify, pcTiers, botTiers, botStart, ideas }) {
  state.slots ??= {};
  const owned = slot => !!state.slots[slot];
  const count = kind => Object.keys(state.slots).filter(s => s.startsWith(kind + '_')).length;
  const num = slot => slot.split('_')[1];

  // Every slot object in the owned rooms, with its room position.
  const slotObjects = world.rooms.flatMap(r => r.objects.filter(o => o.slot).map(o => ({ o, room: r })));
  const slotsOf = kind => slotObjects.filter(s => s.o.slot.startsWith(kind + '_'));
  const find = slot => slotObjects.find(s => s.o.slot === slot);

  // ---------- buying ----------
  const deskPrice = () => Math.ceil(tuning.desk_price * tuning.desk_price_growth ** count('desk'));
  const pcPrice = () => Math.ceil(pcTiers.price(1) * tuning.pc_buy_growth ** count('pc'));
  const botPrice = () => Math.ceil(botTiers.price(1) * tuning.bot_buy_growth ** count('bot'));

  // Can this slot be bought right now? Desks any time, a computer on a bought
  // desk, a bot for a bought computer.
  function buyable(slot) {
    if (owned(slot)) return false;
    const [kind, n] = slot.split('_');
    if (kind === 'desk') return true;
    if (kind === 'pc') return owned('desk_' + n);
    if (kind === 'bot') return owned('pc_' + n);
    return false;
  }
  const priceOf = slot => ({ desk: deskPrice, pc: pcPrice, bot: botPrice })[slot.split('_')[0]]?.() ?? 0;
  const NAMES = { desk: 'desk', pc: 'computer', bot: 'bot' };

  function buy(slot) {
    if (!buyable(slot)) return false;
    const kind = slot.split('_')[0];
    if (!economy.spend(priceOf(slot))) { notify("Can't afford it, even on the card", 'bad'); globalThis.sfx?.play('cant_afford'); return false; }
    state.slots[slot] = kind === 'pc' ? { tier: 1, buys: {}, readyAt: 0, rogue: false }
      : kind === 'bot' ? { tier: 1, buys: {} } : {};
    notify(`Bought a ${NAMES[kind]}`, 'good');
    globalThis.sfx?.play('room_built');
    return true;
  }

  // ---------- computers ----------
  const cooldownMs = pc => Math.max(1, botStart.computer_cooldown_seconds * pcTiers.mult(pc, 'pc_cooling') * ideas.mult('cooldown')) * 1000;
  const ready = (pc, now) => !pc.rogue && now >= pc.readyAt;
  const tierOutput = (tiers, item) => Number(tiers.tierRow(item.tier).output ?? 4 ** (item.tier - 1));

  const hooks = {};

  // Prompts one click makes. Mind tree: Romeo's own clicks and bots' clicks each have their own boost.
  function promptsPerClick(pc, byBot) {
    const botBoost = byBot ? tierOutput(botTiers, byBot) * botTiers.mult(byBot, 'up_iq') : 1;
    const who = byBot ? ideas.mult('bot_output') : ideas.mult('player_click');
    return tierOutput(pcTiers, pc) * pcTiers.mult(pc, 'pc_ram') * botBoost * ideas.mult('prompts_per_click') * who;
  }

  // A bot's perfect prompts/sec: it clicks its computer the instant it's ready,
  // never walking, charging or wandering. The yardstick for the sidebar meter.
  function perfectRate(botSlot) {
    const bot = state.slots[botSlot], pc = state.slots['pc_' + num(botSlot)];
    if (!bot || !pc) return 0;
    return promptsPerClick(pc, bot) / (cooldownMs(pc) / 1000);
  }

  // Clicking a computer: collects its prompts. byBot = the bot that clicked it.
  // Returns the prompts made (0 if it wasn't ready).
  function collect(slot, now, byBot) {
    const pc = state.slots[slot];
    if (!pc) return 0;
    if (pc.rogue) {
      if (byBot) return 0; // bots can't fix rogue computers
      pc.rogue = false;
      pc.readyAt = now + cooldownMs(pc);
      notify("Deleted Issac's malware. The computer is yours again", 'good');
      globalThis.sfx?.play('rogue_undone');
      return 0;
    }
    if (!ready(pc, now)) return 0;
    const prompts = promptsPerClick(pc, byBot);
    const tokensEach = (tuning.tokens_per_prompt_min + tuning.tokens_per_prompt_max) / 2 * pcTiers.mult(pc, 'pc_gpu') * ideas.mult('tokens_per_prompt');
    state.promptBank += prompts;
    state.clockPrompts += prompts;
    state.tokens += Math.round(prompts * tokensEach);
    pc.readyAt = now + cooldownMs(pc);
    globalThis.sfx?.play(byBot ? 'bot_beep' : 'collect', { volume: byBot ? 0.5 : 1 });
    hooks.onCollect?.(slot, prompts, byBot, Math.round(prompts * tokensEach)); // brrr burst from the computer (main.js)
    // A bot's click can turn the computer rogue (Malware shield lowers it).
    if (byBot) {
      const perCycle = Math.max(0.005, botStart.rogue_chance_start * botTiers.mult(byBot, 'up_shield') * pcTiers.mult(pc, 'pc_fans') * ideas.mult('rogue')); // Fans: less overheating
      if (Math.random() < perCycle / clicksPerCharge(byBot)) {
        pc.rogue = true;
        notify("A computer went rogue. It's coding Issac's game!", 'bad');
        globalThis.sfx?.play('rogue_alarm');
      }
    }
    return prompts;
  }

  // ---------- bots ----------
  const clicksPerCharge = bot => Math.round(botStart.bot_clicks_per_charge * botTiers.mult(bot, 'up_battery'));
  const botSpeed = bot => Math.min(4, botStart.bot_speed_start * botTiers.mult(bot, 'up_wheels')) * world.tile;
  // Smarter bots wander less, but never below 5% (Bot upgrades tab).
  // The Bot manager (Shop) keeps them on task: wandering x bot_manager_wander, and it may go below 5%.
  const manager = () => (state.owned?.shop_bot_manager || 0) > 0;
  const wanderChance = bot => manager() ? botStart.bot_wander_chance / botTiers.mult(bot, 'up_iq') * ideas.mult('wander') * tuning.bot_manager_wander
    : Math.max(0.05, botStart.bot_wander_chance / botTiers.mult(bot, 'up_iq') * ideas.mult('wander'));
  // CHARGE TIME (owner: longer and dynamic, with a paid upgrade). Worked out when a
  // bot sits down on charger n:
  //   base × how empty it is × bot tier × random wobble × charger heat × Fast chargers × ideas.
  const fastChargers = () => state.owned?.fast_charger || 0;
  const fastChargerPrice = () => Math.ceil(tuning.fast_charger_price * tuning.fast_charger_growth ** fastChargers());
  function buyFastCharger() {
    if (!economy.spend(fastChargerPrice())) { globalThis.sfx?.play('cant_afford'); return false; }
    (state.owned ||= {}).fast_charger = fastChargers() + 1;
    globalThis.sfx?.play('shop_buy');
    return true;
  }
  const heatOf = (n, now = Date.now()) => {
    const h = state.chargerHeat?.[n];
    return h ? Math.max(0, h.heat - (now - h.at) / 1000 / tuning.charger_cool_seconds) : 0;
  };
  function chargeSeconds(bot, empty = 1, n = null, now = Date.now()) {
    const tier = bot?.tier || 1;
    let s = tuning.bot_charge_seconds * Math.max(0.2, empty) * (1 + tuning.bot_charge_tier_step * (tier - 1));
    s *= 1 + (Math.random() * 2 - 1) * tuning.bot_charge_wobble;
    if (n != null) {
      const heat = heatOf(n, now);
      s *= 1 + heat * tuning.charger_heat_slowdown;
      (state.chargerHeat ||= {})[n] = { heat: Math.min(1, heat + tuning.charger_heat_per_charge), at: now };
    }
    return s * tuning.fast_charger_effect ** fastChargers() * ideas.mult('charge_time');
  }
  const [wanderMin, wanderMax] = String(botStart.bot_wander_seconds).match(/[\d.]+/g).map(Number);
  const wanderSeconds = () => randomBetween(wanderMin, wanderMax);

  // ---------- server room ----------
  // Buying every bot this room holds unlocks the chance to buy the next room.
  const allBotsBought = () => slotsOf('bot').length > 0 && slotsOf('bot').every(s => owned(s.o.slot));

  // Color tier 1-6 for art and glow: every 3 upgrades bought moves up one color.
  const colorTier = (tiers, item) => Math.min(6, 1 + Math.floor(tiers.totalBuys(item) / 3));

  return {
    hooks,
    manager,
    perfectRate,
    colorTier,
    owned, count, buyable, priceOf, buy, find, slotsOf, slotObjects, num,
    promptsPerClick, collect, ready, cooldownMs, chargeSeconds, heatOf, fastChargers, fastChargerPrice, buyFastCharger, clicksPerCharge, botSpeed, wanderChance, wanderSeconds, allBotsBought,
    pcTiers, botTiers,
  };
}
