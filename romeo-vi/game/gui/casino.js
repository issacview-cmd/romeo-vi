// CASINO (owner): a sketchy online casino app on Romeo's PC. First game: blackjack.
// Bets are real game money. No cash? It goes on the credit card (economy.spend),
// so it counts in "Money spent on this project" too. Wins brrr into the money counter.
// Every hand ends on a results card with Romeo's face (owner rule for mini games).
// Cards are drawn in code until the owner's card pack is checked and styled.
// Tuning: casino_bets ("10|50|100|500"), casino_blackjack_pays (1.5), casino_dealer_stands (17).

import { fmt } from '../systems/economy.js';

const SUITS = [['♠', 'black'], ['♥', 'red'], ['♦', 'red'], ['♣', 'black']];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// The dealer is a bot. These are its lines, not a narrator.
const WIN_LINES = ['DEALER-BOT: Recalculating house edge…', 'DEALER-BOT: Please stop.', 'DEALER-BOT: That was a glitch. Probably.'];
const LOSE_LINES = ['DEALER-BOT: Thank you for your business expense.', 'DEALER-BOT: Card ACCEPTED.', 'DEALER-BOT: Try again. Statistically you are due. (You are not.)'];
const PUSH_LINES = ['DEALER-BOT: A tie. Nobody is happy.'];

export function createCasino({ state, tuning, economy, brrr, focus }) {
  // HIDDEN (owner): during SUPER FOCUS the deck quietly helps Romeo. casino_super_luck
  // is the chance each card is picked for him (best card for Romeo, worst for the dealer).
  const lucky = () => focus?.superFocus() && Math.random() < (tuning.casino_super_luck ?? 0.6);
  function pull(cards, forRomeo) {
    const d = hand.deck;
    if (!lucky()) return d.pop();
    const score = k => { const t = total([...cards, k]); return forRomeo ? (t > 21 ? -1 : t) : (t > 21 ? 99 : -t); };
    let best = d.length - 1;
    d.forEach((k, i) => { if (score(k) > score(d[best])) best = i; });
    return d.splice(best, 1)[0];
  }
  const pane = document.getElementById('app-casino');
  const C = (state.casino ||= { hands: 0, won: 0, lost: 0, biggest: 0 });
  let hand = null; // { bet, deck, me: [], dealer: [], done, result }
  let bet = null;

  const bets = () => String(tuning.casino_bets || '10|50|100|500').split('|').map(Number).filter(n => n > 0);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function newDeck() {
    const d = [];
    for (const [s, c] of SUITS) for (const r of RANKS) d.push({ r, s, c });
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }
  function total(cards) {
    let t = 0, aces = 0;
    for (const k of cards) { if (k.r === 'A') { aces++; t += 11; } else t += ['J', 'Q', 'K'].includes(k.r) ? 10 : Number(k.r); }
    while (t > 21 && aces--) t -= 10;
    return t;
  }
  const blackjack = cards => cards.length === 2 && total(cards) === 21;

  function deal() {
    if (!bet || !economy.spend(bet)) return;
    globalThis.sfx?.play('casino_deal', { gap: 0 });
    const deck = newDeck();
    hand = { bet, deck, me: [], dealer: [], done: false };
    hand.me.push(pull(hand.me, true), pull(hand.me, true));
    hand.dealer.push(pull(hand.dealer, false), pull(hand.dealer, false));
    if (blackjack(hand.me) || blackjack(hand.dealer)) finish();
    render();
  }
  function hit() {
    hand.me.push(pull(hand.me, true));
    globalThis.sfx?.play('casino_deal', { gap: 0 });
    if (total(hand.me) > 21) finish(); else if (total(hand.me) === 21) stand();
    render();
  }
  function stand() {
    while (total(hand.dealer) < (tuning.casino_dealer_stands || 17)) hand.dealer.push(pull(hand.dealer, false));
    finish();
    render();
  }
  function double() {
    if (!economy.spend(hand.bet)) return;
    hand.bet *= 2;
    hand.me.push(pull(hand.me, true));
    if (total(hand.me) > 21) { finish(); render(); } else stand();
  }

  function finish() {
    const me = total(hand.me), dl = total(hand.dealer);
    let back = 0, result;
    if (me > 21) result = 'BUST';
    else if (blackjack(hand.me) && !blackjack(hand.dealer)) { result = 'BLACKJACK!'; back = hand.bet * (1 + (tuning.casino_blackjack_pays || 1.5)); }
    else if (dl > 21 || me > dl) { result = 'WIN'; back = hand.bet * 2; }
    else if (me === dl) { result = 'PUSH'; back = hand.bet; }
    else result = 'LOSE';
    hand.done = true;
    hand.result = result;
    hand.net = back - hand.bet;
    C.hands++;
    if (back) { state.money += back; if (hand.net > 0) state.moneyEarned = (state.moneyEarned || 0) + hand.net; }
    if (hand.net > 0) { C.won += hand.net; C.biggest = Math.max(C.biggest, hand.net); globalThis.sfx?.play('casino_win'); }
    else if (hand.net < 0) { C.lost -= hand.net; globalThis.sfx?.play('casino_lose', { volume: 0.7 }); }
    const pick = a => a[Math.floor(Math.random() * a.length)];
    hand.line = pick(hand.net > 0 ? WIN_LINES : hand.net < 0 ? LOSE_LINES : PUSH_LINES);
  }

  // ---------- drawing ----------
  function cardEl(k, hidden) {
    const c = el('div', 'cz-card' + (hidden ? ' back' : ' ' + k.c));
    if (!hidden) c.append(el('b', null, k.r), el('i', null, k.s));
    return c;
  }
  function row(title, cards, hideSecond) {
    const r = el('div', 'cz-row');
    const shown = hideSecond ? [cards[0]] : cards;
    r.append(el('div', 'cz-label', `${title} · ${hideSecond ? total(shown) + ' + ?' : total(cards)}`));
    const hand = el('div', 'cz-hand');
    cards.forEach((k, i) => hand.append(cardEl(k, hideSecond && i === 1)));
    r.append(hand);
    return r;
  }
  function button(text, on, cls = '') {
    const b = el('button', 'small ' + cls, text);
    b.onclick = on;
    return b;
  }

  function render() {
    const top = el('div', 'cz-top');
    top.append(el('b', 'cz-logo', 'ROMEO\'S ONLINE CASINO'), el('span', 'cz-stats', `Hands ${C.hands} · Won $${fmt(C.won)} · Lost $${fmt(C.lost)}`));
    const table = el('div', 'cz-table');
    const bar = el('div', 'cz-bar');
    if (!hand || hand.done) {
      if (hand) {
        table.append(row('DEALER-BOT', hand.dealer, false), row('ROMEO', hand.me, false));
        // Results card with Romeo's face (owner rule).
        const res = el('div', 'cz-result ' + (hand.net > 0 ? 'win' : hand.net < 0 ? 'lose' : 'push'));
        const face = new Image();
        face.src = `../art/moments/${hand.net > 0 ? 'romeo_mood_money' : hand.net < 0 ? 'romeo_mood_panic' : 'romeo_mood_neutral'}.png`;
        const txt = el('div');
        txt.append(el('b', null, hand.result), el('span', 'cz-net', (hand.net >= 0 ? '+$' : '-$') + fmt(Math.abs(hand.net))), el('small', null, hand.line));
        res.append(face, txt);
        table.append(res);
      } else table.append(el('p', 'cz-empty', 'Pick a bet. Card is accepted when cash runs out.'));
      for (const b of bets()) bar.append(button('$' + fmt(b), () => { bet = b; render(); }, bet === b ? 'gold' : ''));
      bar.append(button(bet ? `DEAL $${fmt(bet)}` : 'DEAL', deal, 'gold cz-deal'));
    } else {
      table.append(row('DEALER-BOT', hand.dealer, true), row('ROMEO', hand.me, false));
      bar.append(el('span', 'cz-bet', `BET $${fmt(hand.bet)}`), button('HIT', hit, 'gold'), button('STAND', stand));
      if (hand.me.length === 2) bar.append(button('DOUBLE', double));
    }
    pane.replaceChildren(top, table, bar);
  }

  return { render };
}
