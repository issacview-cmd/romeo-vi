// STORE SCREENS: the Shop app inside the PC window.
// Rebuilt when opened, then refreshed a few times a second so prices and
// "can afford" stay current.

import { SECTIONS } from '../systems/shop.js';
import { fmt } from '../systems/economy.js';

export function createStore({ state, shop, economy, pc, auto, station }) {
  const shopEl = document.getElementById('app-shop');
  let buyMode = 1;
  let lastKey = '';

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function wallet() {
    const w = el('div', 'wallet');
    w.append(el('span', 'cash', `$${fmt(state.money)}`), el('span', 'card', `Card $${fmt(state.cardBalance)} / $${fmt(state.cardLimit)}`));
    const pay = el('button', 'small', 'Pay card');
    pay.disabled = state.cardBalance <= 0 || state.money <= 0;
    pay.onclick = () => { economy.payCard(); render(true); };
    w.append(pay);
    return w;
  }

  function priceTag(cost) {
    const affordable = economy.canAfford(cost);
    const onCard = cost > state.money;
    return el('span', 'price' + (affordable ? '' : ' cant') + (affordable && onCard ? ' card' : ''), `$${fmt(cost)}${affordable && onCard ? ' (card)' : ''}`);
  }

  function renderShop() {
    shopEl.replaceChildren(wallet());
    // AUTO: buy once, then flip it on/off in Vibe Code. Prompt speed makes it faster.
    const autoRows = auto.visible();
    if (autoRows.length) {
      shopEl.append(el('h3', null, 'Auto prompt'));
      for (const r of autoRows) {
        const done = r === auto.AUTO && auto.owned();
        const cost = auto.price(r);
        const row = el('button', 'row');
        row.disabled = done || !economy.canAfford(cost);
        const left = el('div');
        const what = r === auto.SPEED ? `AUTO sends a prompt every ${auto.seconds().toFixed(1)}s. Each buy: x${r.effect} time` : r.what_it_does;
        left.append(el('b', null, r === auto.SPEED ? `${r.name} (${state.owned.ap_speed || 0})` : r.name), el('small', null, what));
        row.append(left, done ? el('span', 'price', 'Owned') : priceTag(cost));
        row.onclick = () => { auto.buy(r); render(true); };
        shopEl.append(row);
      }
    }
    // Side hustles (Money engines): each pays weekly on its own day. Owned ones
    // fold into one line; the next one shows locked until he's been deep
    // enough in debt ("debt-gated").
    const hustles = economy.engines.filter(e => economy.engineOpen(e));
    if (hustles.length) {
      shopEl.append(el('h3', null, 'Side hustles'));
      const mine = hustles.filter(e => economy.engineOwned(e.id));
      if (mine.length) shopEl.append(el('p', 'muted', `Paying: ${mine.map(e => `${e.name} (${DAY_NAMES[e.weekday - 1].slice(0, 3)})`).join(', ')}. $${fmt(mine.reduce((a, e) => a + e.income, 0))} a week.`));
      for (const e of hustles.filter(e => !economy.engineOwned(e.id))) {
        const ok = economy.engineQualifies(e);
        const row = el('button', 'row');
        row.disabled = !ok || !economy.canAfford(e.cost);
        const left = el('div');
        left.append(el('b', null, e.name), el('small', null, `${e.what} Pays $${fmt(e.income)} every ${DAY_NAMES[e.weekday - 1]}.`));
        row.append(left, ok ? priceTag(e.cost) : el('span', 'price cant', `Needs $${fmt(e.qualify)} debt`));
        if (!ok) row.title = `Get at least $${fmt(e.qualify)} of card debt (ever) to qualify. Banks love debt.`;
        row.onclick = () => { economy.buyEngine(e.id); render(true); };
        shopEl.append(row);
      }
    }
    const items = shop.visible();
    for (const section of SECTIONS) {
      const list = items.filter(i => i.section === section);
      if (!list.length) continue;
      shopEl.append(el('h3', null, section));
      for (const it of list) {
        const row = el('button', 'row');
        const sold = shop.soldOut(it);
        const cost = shop.price(it);
        row.disabled = sold || !economy.canAfford(cost);
        const left = el('div');
        left.append(el('b', null, it.name), el('small', null, it.what));
        row.append(left, sold ? el('span', 'price', 'Owned') : priceTag(cost));
        row.title = `${it.what}${(state.owned[it.id] || 0) ? `\nOwned: ${state.owned[it.id]}` : ''}`;
        row.onclick = () => { shop.buy(it.id); render(true); };
        shopEl.append(row);
      }
    }
    if (!items.length && !hustles.length) shopEl.append(el('p', 'empty', 'Nothing yet.'));
  }
  const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  // Only rebuild when something that changes the screen has changed.
  function render(force) {
    if (!pc.isOpen) return;
    const key = [pc.app, Math.floor(state.money), Math.floor(state.cardBalance), state.cardLimit, JSON.stringify(state.owned), Object.keys(state.engines || {}).length, Math.floor(state.highestDebt || 0), Object.keys(state.seen).length, buyMode, auto.visible().length].join('|');
    if (!force && key === lastKey) return;
    lastKey = key;
    if (pc.app === 'shop') renderShop();
  }

  return { render };
}
