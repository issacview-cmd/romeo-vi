// ECONOMY: money, payday and the credit card.
// Buying spends cash first, then puts the rest on the card (up to its limit).
// Interest is charged once each job payday (Friday). Side hustles (Money engines
// tab) each pay weekly on their own weekday. Several paydays at once are added
// up and shown once. Net worth = cash minus card debt.

import { paydaysDue, timesPassed, totalHours } from './clock.js';
import { num } from './rules.js';

export function createEconomy({ state, tuning, notify, ask, ideas, engineRows = [] }) {
  // ---------- side hustles (Money engines) ----------
  // Bought once each, in order; each one needs the one before and enough debt ever.
  state.engines ??= {};
  const engines = engineRows.filter(r => r.payday_1_mon_7_sun_9_am).map(r => ({
    id: r.id, name: r.engine, what: r.what_it_says, cost: num(r.cost), qualify: num(r.debt_needed_to_qualify),
    income: num(r.weekly_income), needs: r.needs_first, weekday: num(r.payday_1_mon_7_sun_9_am),
  }));
  const engineOwned = id => !!state.engines[id];
  const engineOpen = e => e.needs === 'None' || engineOwned(e.needs);  // shown in the Shop
  const engineQualifies = e => (state.highestDebt || 0) >= e.qualify; // can be bought
  function buyEngine(id) {
    const e = engines.find(x => x.id === id);
    if (!e || engineOwned(id) || !engineOpen(e) || !engineQualifies(e) || !spend(e.cost)) { globalThis.sfx?.play('cant_afford'); return false; }
    state.engines[id] = { at: totalHours(state, tuning), paid: 0 };
    notify(`${e.name}: pays $${fmt(e.income)} every ${DAYS[e.weekday - 1]}`, 'good');
    globalThis.sfx?.play('shop_buy');
    return true;
  }
  const netWorth = () => state.money - state.cardBalance;

  const cardRoom = () => state.cardLimit - state.cardBalance;
  const canAfford = cost => state.money + cardRoom() >= cost;

  // Pays a price. Returns false if he can't, even with the card.
  function spend(cost) {
    if (!canAfford(cost)) return false;
    state.moneySpent = (state.moneySpent || 0) + cost;
    const cash = Math.min(state.money, cost);
    state.money -= cash;
    const onCard = cost - cash;
    if (onCard > 0) {
      state.cardBalance += onCard;
      state.highestDebt = Math.max(state.highestDebt, state.cardBalance);
    }
    return true;
  }

  // Pays the card down with whatever cash he has.
  function payCard() {
    const amount = Math.min(state.money, state.cardBalance);
    state.money -= amount;
    state.cardBalance -= amount;
    if (amount > 0) notify(`-$${fmt(amount)} paid on the card`, 'neutral');
  }

  // CLAIMS (owner: money you get waits in a box until you click CLAIM, so nothing
  // pops off without you knowing). The Shop's Auto-claim (shop_auto_claim) takes it in by itself.
  const hooks = {};
  state.claims ||= [];
  const autoClaim = () => (state.owned?.shop_auto_claim || 0) > 0;
  function income(amount, title, from) {
    const c = { amount, title, from, id: Date.now() + Math.random() };
    state.claims.push(c);
    globalThis.sfx?.play('payday', { volume: 0.7 });
    if (autoClaim()) claim(c);
  }
  function claim(c) {
    const i = state.claims.indexOf(c);
    if (i < 0) return 0;
    state.claims.splice(i, 1);
    state.money += c.amount;
    state.moneyEarned += c.amount;
    hooks.onClaim?.(c);
    return c.amount;
  }

  function update() {
    // Paydays
    const due = paydaysDue(state, tuning);
    if (due > state.paydaysPaid) {
      let total = 0;
      for (let i = state.paydaysPaid; i < due; i++) total += Math.round((tuning.pay_first + tuning.pay_raise * i) * (ideas?.mult('weekly_pay') ?? 1));
      if (ideas?.has('weed', 'free_payday')) { state.weed += due - state.paydaysPaid; notify('Free joint from the grow', 'good'); }
      const count = due - state.paydaysPaid;
      state.paydaysPaid = due;
      income(total, count === 1 ? 'Payday' : `Payday ×${count}`, 'Your job');
    }

    // Side hustles: each pays on its own weekday at payday_hour.
    const now = totalHours(state, tuning);
    let hustle = 0;
    const paidBy = [];
    for (const e of engines) {
      const own = state.engines[e.id];
      if (!own) continue;
      const first = (e.weekday - 1) * 24 + tuning.payday_hour;
      const due = timesPassed(now, first) - timesPassed(own.at, first);
      if (due > own.paid) { hustle += (due - own.paid) * e.income; paidBy.push(e.name); own.paid = due; }
    }
    if (hustle > 0) {
      income(hustle, 'Side hustle', paidBy.join(', '));
    }

    // Interest: once per job payday. (Old saves counted every 20 prompts; reset that.)
    if (state.interestCharged > state.paydaysPaid) state.interestCharged = state.paydaysPaid;
    if (state.paydaysPaid > state.interestCharged) {
      const n = state.paydaysPaid - state.interestCharged;
      state.interestCharged = state.paydaysPaid;
      if (state.cardBalance > 0) {
        const before = state.cardBalance;
        state.cardBalance *= (1 + tuning.card_interest_rate) ** n;
        state.highestDebt = Math.max(state.highestDebt, state.cardBalance);
        notify(`Card interest +$${fmt(state.cardBalance - before)}`, 'bad');
      }
    }

    // Pre-approved offer when the card is nearly maxed
    if (!state.offerShown && state.cardBalance >= state.cardLimit * tuning.card_offer_at) {
      state.offerShown = true;
      const newLimit = state.cardLimit * tuning.card_offer_multiplier;
      ask({
        title: "You're pre-approved!",
        text: `Raise your credit limit to $${fmt(newLimit)}? No credit check. Great news for you.`,
        yes: 'Accept', no: 'Throw it away',
        onYes: () => { state.cardLimit = newLimit; state.offerShown = false; notify(`Credit limit $${fmt(newLimit)}`, 'good'); },
        onNo: () => { setTimeout(() => { state.offerShown = false; }, 60000); },
      });
    }
  }

  return { hooks, claim, autoClaim, canAfford, spend, payCard, update, cardRoom, netWorth, engines, engineOwned, engineOpen, engineQualifies, buyEngine };
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Money with a sign: -$1,240 or $3,000.
export const signed = n => (n < 0 ? '-$' : '$') + fmt(Math.abs(n));

export function fmt(n) {
  return n >= 1000 ? Math.round(n).toLocaleString() : (Math.round(n * 100) / 100).toLocaleString();
}
