// HUD: the stats bar above the room. Always on screen:
//   left   - money, card, Focus bar
//   middle - the token counter (the big number) and tokens per second
//   right  - day, clock, prompts to spend

import { bigNumber, unitProgress } from '../systems/numbers.js';
import { gameTime } from '../systems/clock.js';
import { fmt } from '../systems/economy.js';

export function createHud({ state, tuning, brrr }) {
  const $ = id => document.getElementById(id);
  const tokens = $('tokens'), rate = $('rate'), day = $('day'), sent = $('sent'), money = $('money'), card = $('card');

  // NUMBER BRRR: what's shown is the brrr value, played out chip by chip (gui/brrr.js).
  // celebrate: a party the first time it reaches K, M, B... give: a paying crit adds for real.
  // TOKEN COUNTER (owner): spelled out ('119.42 thousand'), its own sounds, and gains
  // BANK for brrr_tokens_bank_seconds, then go off as one big burst. The computers still
  // spray their own token chips right away (brrr.burst in main.js).
  const long = n => bigNumber(n, { long: true });
  const tokNum = document.createElement('span'), tokUnit = Object.assign(document.createElement('span'), { className: 'tok-unit' });
  tokens.replaceChildren(tokNum, tokUnit);
  const charge = Object.assign(document.createElement('small'), { id: 'tokcharge' });
  charge.innerHTML = '<i></i>';
  let wasBanking = false;
  tokens.after(charge);
  brrr.track({ id: 'tokens', kind: 'tokens', label: 'Tokens', get: () => state.tokens, el: tokens, chipFmt: long, celebrate: true, give: n => { state.tokens += n; },
    bankSeconds: () => tuning.brrr_tokens_bank_seconds, tick: 'brrr_token_tick', land: 'brrr_token_land',
    // Green bar under the counter (owner): fills over the bank time, full the moment the
    // banked tokens burst in, then empties and starts again.
    onBank: (pending, frac) => {
      const bar = charge.querySelector('i');
      if (pending) { bar.style.width = (frac * 100).toFixed(1) + '%'; charge.classList.toggle('hot', frac > 0.85); wasBanking = true; return; }
      if (wasBanking) { wasBanking = false; bar.style.width = '100%'; charge.classList.remove('hot'); charge.classList.add('pop'); setTimeout(() => { charge.classList.remove('pop'); bar.style.width = '0%'; }, 400); }
    } });
  brrr.track({ id: 'money', kind: 'money', fromRomeo: true, label: 'Money', get: () => state.money, el: money, chipFmt: n => '$' + (n >= 1e6 ? bigNumber(n) : fmt(n)), celebrate: true, give: n => { state.money += n; state.moneyEarned += n; } });
  brrr.track({ id: 'card', kind: 'money', get: () => state.cardBalance, el: card, chipFmt: n => '$' + (n >= 1e6 ? bigNumber(n) : fmt(n)), upIsBad: true, eqDy: 20 });
  // HOURS WORKED ON THE GAME (owner): every prompt is an hour of Romeo's life. Only goes up.
  const hoursEl = $('hoursworked');
  const hoursWorked = () => state.clockPrompts * tuning.hours_per_prompt;
  brrr.track({ id: 'hours', kind: 'hours', label: 'Hours worked', get: hoursWorked, el: hoursEl, chipFmt: n => fmt(n) + ' HR' });
  // DIGITAL CLOCK (owner): moves every game hour, on the hour, with a flip and a tick.
  const dc = $('dclock'), dcDay = dc.querySelector('.dc-day'), dcH = dc.querySelector('.dc-h'), dcM = dc.querySelector('.dc-m'), dcAp = dc.querySelector('.dc-ap');
  const WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  let lastHour = null;
  brrr.track({ id: 'bank', kind: 'prompts', label: 'Prompts to spend', get: () => state.promptBank, el: sent, chipFmt: n => bigNumber(n), celebrate: true, give: n => { state.promptBank += n; } });

  // Tokens per second is measured, not guessed: tokens gained over the last 5 seconds.
  const samples = [];

  function update(dt, now) {
    const shownTok = brrr.shown('tokens');
    // One line that grows (owner: running out of the column is the POINT, it breaks out of the frame).
    const [numTxt, ...word] = long(shownTok).split(' ');
    if (tokNum.textContent !== numTxt) tokNum.textContent = numTxt;
    const w = word.length ? ' ' + word.join(' ') : '';
    if (tokUnit.textContent !== w) tokUnit.textContent = w;
    // Grows through each unit: small at 1.00 thousand, biggest at 999.99 thousand, snaps back at million.
    const k = unitProgress(shownTok) ** tuning.token_font_curve;
    tokens.style.fontSize = (tuning.token_font_min + (tuning.token_font_max - tuning.token_font_min) * k).toFixed(1) + 'px';

    samples.push({ t: now, v: state.tokens });
    while (samples.length > 2 && now - samples[0].t > 5000) samples.shift();
    const span = (now - samples[0].t) / 1000;
    const perSec = span > 0.5 ? (state.tokens - samples[0].v) / span : 0;
    rate.textContent = `${bigNumber(perSec)} per second`;

    const t = gameTime(state, tuning);
    day.textContent = `Day ${t.day.toLocaleString()}`;
    sent.textContent = `${Math.floor(brrr.shown('bank')).toLocaleString()} prompts to spend`;
    hoursEl.textContent = `${fmt(Math.floor(brrr.shown('hours')))} HOURS WORKED ON THE GAME`;
    const hours = state.clockPrompts * tuning.hours_per_prompt;
    if (hours !== lastHour) {
      const first = lastHour === null;
      lastHour = hours;
      dcDay.textContent = t.clock.split(' ')[0].toUpperCase();
      dcH.textContent = String(t.hour % 12 || 12).padStart(2, '0');
      dcM.textContent = '00';
      dcAp.textContent = t.hour < 12 ? 'AM' : 'PM';
      if (!first) { dc.classList.remove('tick'); void dc.offsetWidth; dc.classList.add('tick'); globalThis.sfx?.play('ui_click', { volume: 0.25, gap: 120 }); }
    }
    money.textContent = `$${fmt(brrr.shown('money'))}`;
    const debt = brrr.shown('card');
    card.textContent = debt > 0.005 || state.cardBalance > 0 ? `Card -$${fmt(Math.max(0, debt))}` : '';
  }

  return { update };
}
