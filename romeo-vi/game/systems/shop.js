// SHOP: things Romeo buys with money. Four sections, from the sheet.
// Price growth 1 means a one-time buy; anything above 1 can be bought again,
// getting pricier each time.

import { num, unlocked, parseEffect } from './rules.js';

export const SECTIONS = ['Essentials', 'Productivity tools', 'Creative investments', 'Business expenses'];

export function createShop({ state, rows, economy, focus, notify, ideas }) {
  const items = rows.map(r => ({
    id: r.id, name: r.item, what: r.what_it_does, base: num(r.cost), section: r.shop_section,
    effect: r.game_effect_for_the_code, rule: r.unlock_rule_for_the_code, growth: num(r.price_growth_per_buy) || 1,
  }));
  const owned = id => state.owned[id] || 0;
  const oneTime = item => item.growth <= 1;

  function visible() {
    for (const it of items) if (!state.seen[it.id] && unlocked(it.rule, state)) state.seen[it.id] = true;
    return items.filter(it => state.seen[it.id] && it.rule !== 'never'); // 'never' = retired item
  }

  const price = it => Math.ceil(it.base * it.growth ** owned(it.id));
  const soldOut = it => oneTime(it) && owned(it.id) > 0;

  function buy(id) {
    const it = items.find(i => i.id === id);
    if (!it || soldOut(it) || !economy.spend(price(it))) return false;
    state.owned[id] = owned(id) + 1;
    apply(it);
    return true;
  }

  function apply(it) {
    const e = parseEffect(it.effect);
    if (!e) { notify(`Bought ${it.name}`, 'neutral'); return; }
    if (e.key === 'focus' && e.op === '+') focus.add(e.amount + (it.id === 'shop_soda' ? (ideas?.add('soda_focus') ?? 0) : 0), it.name.toLowerCase());
    else if (e.key === 'weed' && e.op === '+') { state.weed += e.amount; notify(`+${e.amount} weed`, 'good'); }
    else notify(`Bought ${it.name}`, 'good');
    globalThis.sfx?.play('shop_buy');
  }

  // Multiplier on Focus drain from things he owns (like the gaming chair).
  function drainMultiplier() {
    let m = 1;
    for (const it of items) {
      const e = parseEffect(it.effect);
      if (e && e.key === 'focus_drain' && e.op === '*' && owned(it.id) > 0) m *= e.amount;
    }
    return m;
  }

  // Any other `key*amount` effect (tokens_per_prompt*1.1, rogue*0.9...) stacks with the
  // Mind tree's multipliers (main.js folds this into ideas.mult).
  function mult(key) {
    let m = 1;
    for (const it of items) {
      const e = parseEffect(it.effect);
      if (e && e.key === key && e.op === '*' && owned(it.id) > 0) m *= e.amount ** owned(it.id);
    }
    return m;
  }

  return { visible, price, soldOut, buy, drainMultiplier, mult, items };
}
