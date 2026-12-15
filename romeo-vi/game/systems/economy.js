// ECONOMY: money, payday and the credit card.
// Buying spends cash first, then puts the rest on the card (up to its limit).
// Interest is charged once each job payday (Friday). Side hustles (Money engines
// tab) each pay weekly on their own weekday. Several paydays at once are added
// up and shown once. Net worth = cash minus card debt.

import { paydaysDue, timesPassed, totalHours, gameTime } from './clock.js';
import { num } from './rules.js';
import { bigNumber } from './numbers.js';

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

  // PAID EVERY HOUR (owner: "money go brr every time a prompt goes off"). Every game
  // hour (one prompt) pays the job's weekly pay / 168 plus each side hustle's weekly
  // income / 168, straight into cash, so the money counter brrrs on every prompt.
  // Payday (Friday) still happens: it's the raise, the free joint and card interest.
  const weekPay = () => Math.round((tuning.pay_first + tuning.pay_raise * state.paydaysPaid) * (ideas?.mult('weekly_pay') ?? 1));
  function rates() {
    let hustle = 0;
    for (const e of engines) if (state.engines[e.id]) hustle += e.income / 168;
    return { job: weekPay() / 168, hustle };
  }
  function payHourly() {
    const now = totalHours(state, tuning);
    state.payAt ??= now; // old saves: no back pay
    const hours = now - state.payAt;
    if (hours <= 0) return;
    state.payAt = now;
    const r = rates();
    const pay = (r.job + r.hustle) * hours;
    // DEBT BILL (owner): in debt, debt_income_shave (10%) of every paycheck piles up as a
    // card payment due. Every debt_bill_seconds (2 min) a PAY YOUR DEBT popup takes it.
    if (state.cardBalance > 0) state.debtDue = Math.min(state.cardBalance, (state.debtDue || 0) + pay * (tuning.debt_income_shave ?? 0.1));
    state.money += pay;
    state.moneyEarned = (state.moneyEarned || 0) + pay;
  }

  // CLAIMS (owner: money you get waits in a box until you click CLAIM, so nothing
  // pops off without you knowing). The Shop's Auto-claim (shop_auto_claim) takes it in by itself.
  const hooks = {};
  state.claims ||= [];
  const autoClaim = () => (state.owned?.shop_auto_claim || 0) > 0;
  function income(amount, title, from) {
    const now = Date.now();
    // Shown as a box for claim_box_seconds; missed ones go to Email and pop back (gui/claims.js).
    const c = { amount, title, from, id: now + Math.random(), showUntil: now + (tuning.claim_box_seconds ?? 15) * 1000 };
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

  // The PAY YOUR DEBT popup. Both buttons pay (it's a bill). Red minus brrr off the money.
  let billOpen = false;
  function debtBill() {
    const now = Date.now();
    state.debtBillAt ??= now + (tuning.debt_bill_seconds ?? 120) * 1000;
    if (billOpen || now < state.debtBillAt) return;
    state.debtBillAt = now + (tuning.debt_bill_seconds ?? 120) * 1000;
    const due = Math.min(state.debtDue || 0, state.cardBalance);
    if (due < 0.01) return;
    billOpen = true;
    globalThis.sfx?.play('cant_afford');
    const pay = () => {
      billOpen = false;
      const amt = Math.min(state.debtDue || 0, state.cardBalance, Math.max(0, state.money));
      if (amt <= 0) return notify('No cash to pay the card. It waits.', 'bad');
      state.money -= amt;
      state.cardBalance -= amt;
      state.debtDue -= amt;
      hooks.onShave?.(amt);
      notify(`-$${fmt(amt)} paid on the card`, 'neutral');
    };
    ask({ title: 'PAY YOUR DEBT', text: `Card payment due: $${fmt(due)}. That's 10% of everything you made. Card balance $${fmt(state.cardBalance)}.`, yes: 'PAY', no: 'PAY ANYWAY', onYes: pay, onNo: pay });
  }

  // DAILY PAY (owner: 'i want both'): pay still lands every prompt, AND each new game day
  // drops a Daily pay claim worth daily_pay_hours of the job + side hustle rate.
  function dailyPay() {
    const day = gameTime(state, tuning).day;
    state.dailyDay ??= day;
    if (day <= state.dailyDay) return;
    const days = day - state.dailyDay;
    state.dailyDay = day;
    const r = rates(), amount = (r.job + r.hustle) * (tuning.daily_pay_hours ?? 24) * days;
    income(amount, days === 1 ? `Daily pay · Day ${day}` : `Daily pay ×${days}`, r.hustle ? 'Your job + side hustles' : 'Your job');
  }

  function update() {
    debtBill();
    dailyPay();
    // Paydays
    const due = paydaysDue(state, tuning);
    if (due > state.paydaysPaid) {
      if (ideas?.has('weed', 'free_payday')) { state.weed += due - state.paydaysPaid; notify('Free joint from the grow', 'good'); }
      state.paydaysPaid = due;
      globalThis.sfx?.play('payday', { volume: 0.7 });
      notify(`PAYDAY: raise! Now $${fmt(weekPay())} a week`, 'good');
    }

    payHourly();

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
        // Owner: declining (or Esc) doesn't lose it. The offer waits in Email with an ACCEPT
        // button. No new popups while it sits there (offerShown stays on).
        onNo: () => {
          const t = gameTime(state, tuning);
          (state.inbox ||= []).unshift({ who: 'RomeoBank Card Services', subject: "You're pre-approved! (offer inside)",
            body: `Still interested? Raise your limit to $${fmt(newLimit)}. No credit check. This offer never expires. Neither does the debt.`,
            offer: { limit: newLimit }, day: t.day, clock: t.clock, read: false });
          hooks.onMail?.();
        },
      });
    }
  }

  // Accept a card offer from Email.
  function acceptOffer(m) {
    if (!m.offer || m.offer.used) return;
    m.offer.used = true;
    state.cardLimit = Math.max(state.cardLimit, m.offer.limit);
    state.offerShown = false;
    globalThis.sfx?.play('shop_buy');
    notify(`Credit limit $${fmt(state.cardLimit)}`, 'good');
  }

  return { acceptOffer, rates, hooks, claim, autoClaim, canAfford, spend, payCard, update, cardRoom, netWorth, engines, engineOwned, engineOpen, engineQualifies, buyEngine };
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Money with a sign: -$1,240 or $3,000.
export const signed = n => (n < 0 ? '-$' : '$') + fmt(Math.abs(n));

export function fmt(n) {
  // Owner screenshot: giant raw numbers broke out of popups and KPIs. A billion and up
  // reads as words instead ("2.66 TRILLION", "10.00 ROMEO-ILLION").
  if (Math.abs(n) >= 1e9) return bigNumber(n, { long: true });
  return n >= 1000 ? Math.round(n).toLocaleString() : (Math.round(n * 100) / 100).toLocaleString();
}
