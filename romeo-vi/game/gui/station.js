// UPGRADE WINDOW. Owner rule: upgrades live on the thing they upgrade.
// Click a desk -> its computer's upgrades. Click a bot -> that bot's upgrades.
// Click a charger -> charger upgrades (Fast charger). open(tab, slot) shows just that one.
// Each stat can be bought 4 times per tier. Max all four → tier up
// (if that tier is unlocked in the bed tree). The top tier never runs out.

import { fmt } from '../systems/economy.js';

export function createStationWindow({ state, station, economy, notify, rarityOf, pcStats, botStats }) {
  const win = document.getElementById('station');
  const body = document.getElementById('station-body');
  let tab = 'pc', only = null, lastKey = '';

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tierName = (tiers, n) => (tiers.tierRow(n).name_and_what_it_is || tiers.tierRow(n).bot_tier || '').split('.')[0];

  function card(slot, tiers, stats) {
    const item = state.slots[slot];
    const c = el('div', 'st-card');
    const head = el('div', 'st-head');
    const swatch = el('span', 'st-swatch');
    if (slot.startsWith('pc_')) swatch.style.background = rarityOf(item);
    head.append(swatch, el('b', null, `#${station.num(slot)} ${tierName(tiers, item.tier)}`), el('span', 'muted', ` tier ${item.tier}`));
    c.append(head);
    for (const s of stats) {
      const n = item.buys[s.id] || 0, capN = tiers.cap(item.tier);
      const row = el('div', 'st-row');
      const each = tiers.isTop(item.tier) ? s.top_tier_unlimited : s.effect_per_buy_tiers_1_to_4;
      row.append(el('span', 'st-stat', s.stat), el('span', 'muted', `${s.what_it_does} · ${each} each`), el('span', 'st-count', capN === Infinity ? `${n}` : `${n}/${capN}`));
      const btn = el('button', 'small');
      if (!tiers.canBuyStat(item, s.id)) { btn.textContent = 'Maxed'; btn.disabled = true; }
      else {
        const price = tiers.statPrice(item, s.id);
        btn.textContent = `$${fmt(price)}`;
        btn.disabled = !economy.canAfford(price);
        btn.onclick = () => {
          if (!economy.spend(price)) return;
          item.buys[s.id] = n + 1;
          notify(`${s.stat} upgraded`, 'good', true);
          render(true);
        };
      }
      row.append(btn);
      c.append(row);
    }
    // Tier up
    if (tiers.maxed(item)) {
      const next = item.tier + 1, row = el('div', 'st-row st-tierup');
      if (next > tiers.count) row.append(el('span', null, 'Top tier'));
      else if (!tiers.unlocked(next)) row.append(el('span', 'muted', `Next: ${tierName(tiers, next)}. Needs an idea from the Hardware tree on the PC`));
      else {
        const price = tiers.price(next), btn = el('button', 'small gold', `Upgrade to ${tierName(tiers, next)}: $${fmt(price)}`);
        btn.disabled = !economy.canAfford(price);
        btn.onclick = () => {
          if (!economy.spend(price)) return;
          item.tier = next; item.buys = {};
          notify(`Now a ${tierName(tiers, next)}!`, 'good');
          globalThis.sfx?.play('bot_tier_up');
          render(true);
        };
        row.append(btn);
      }
      c.append(row);
    }
    return c;
  }

  function render(force) {
    if (win.hidden) return;
    const key = [tab, only, Math.floor(state.money), state.owned?.fast_charger, Math.floor(state.cardBalance), JSON.stringify(state.slots)].join('|');
    if (!force && key === lastKey) return;
    lastKey = key;
    document.querySelectorAll('#station .st-tab').forEach(t => { t.classList.toggle('on', t.dataset.tab === tab); t.hidden = !!only; });
    if (tab === 'charger') return renderCharger();
    const kind = tab === 'pc' ? 'pc_' : 'bot_';
    const slots = only ? [only] : Object.keys(state.slots).filter(s => s.startsWith(kind)).sort();
    const wallet = el('div', 'wallet');
    wallet.append(el('span', 'cash', `$${fmt(state.money)}`), el('span', 'card', `Card $${fmt(state.cardBalance)} / $${fmt(state.cardLimit)}`));
    body.replaceChildren(wallet);
    if (!slots.length) body.append(el('p', 'empty', tab === 'pc' ? 'No computers yet. Buy a desk, then a computer on it.' : 'No bots yet. Buy one next to a computer.'));
    for (const slot of slots) body.append(card(slot, tab === 'pc' ? station.pcTiers : station.botTiers, tab === 'pc' ? pcStats : botStats));
  }

  // Charger n: how hot it is, and the Fast charger upgrade (all chargers).
  function renderCharger() {
    const n = station.num(only), wallet = el('div', 'wallet');
    wallet.append(el('span', 'cash', `$${fmt(state.money)}`), el('span', 'card', `Card $${fmt(state.cardBalance)} / $${fmt(state.cardLimit)}`));
    const c = el('div', 'st-card'), head = el('div', 'st-head');
    head.append(el('b', null, `Charger #${n}`), el('span', 'muted', ` ${Math.round(station.heatOf(n) * 100)}% hot (hot chargers are slower; they cool off)`));
    const k = station.fastChargers(), price = station.fastChargerPrice();
    const row = el('div', 'st-row'), btn = el('button', 'small', `$${fmt(price)}`);
    row.append(el('span', 'st-stat', 'Fast charger'), el('span', 'muted', `Every bot charges faster. Each buy: x0.8 time (now x${(0.8 ** k).toFixed(2)})`), el('span', 'st-count', `${k}`));
    btn.disabled = !economy.canAfford(price);
    btn.onclick = () => { if (station.buyFastCharger()) { notify('Fast charger installed', 'good', true); render(true); } };
    row.append(btn);
    c.append(head, row);
    body.replaceChildren(wallet, c);
  }

  document.querySelectorAll('#station .st-tab').forEach(t => { t.onclick = () => { tab = t.dataset.tab; render(true); }; });
  document.getElementById('station-close').onclick = () => { win.hidden = true; };

  return {
    open(t = tab, slot = null) { tab = t; only = slot; win.hidden = false; render(true); },
    get isOpen() { return !win.hidden; },
    render,
  };
}
