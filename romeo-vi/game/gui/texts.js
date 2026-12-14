// HOMIE EMAILS (owner: "text should be emails"): every few real minutes a friend
// emails Romeo (sheet tab "Homie texts"). A small "new email" ping slides in over
// the room; the full email waits in the Email app on the PC desktop, where Romeo's
// reply is already sent under it.
//   {net}   = net worth (cash minus card debt), e.g. -$1,240
//   {spent} = all money he has spent so far
// Recent ones are skipped so the same one doesn't come twice in a row.

import { unlocked } from '../systems/rules.js';
import { signed, fmt } from '../systems/economy.js';
import { gameTime } from '../systems/clock.js';

const MAX_INBOX = 60;

export function createTexts({ state, tuning, rows, economy, busy, onMail }) {
  const texts = rows.map(r => ({ id: r.id, who: r.who, text: r[Object.keys(r)[2]], replies: String(r[Object.keys(r)[3]] || '').split('|').filter(Boolean), weight: Number(r.weight) || 1, rule: r.unlock_rule_for_the_code }));
  const fill = s => s.replace('{net}', signed(economy.netWorth())).replace('{spent}', '$' + fmt(state.moneySpent || 0));
  const wait = () => (tuning.homie_text_min_seconds + Math.random() * (tuning.homie_text_max_seconds - tuning.homie_text_min_seconds)) * 1000;
  let nextAt = performance.now() + Math.min(60000, wait()); // first one comes a bit sooner
  state.inbox ||= [];

  const box = document.createElement('div');
  box.id = 'mailping';
  box.hidden = true;
  document.getElementById('stage').append(box);
  const el = (cls, text) => Object.assign(document.createElement('div'), { className: cls, textContent: text });

  function pick() {
    const recent = state.textsSeen ||= [];
    const pool = texts.filter(t => unlocked(t.rule, state) && !recent.includes(t.id));
    let r = Math.random() * pool.reduce((a, t) => a + t.weight, 0);
    return pool.find(t => (r -= t.weight) < 0) || pool[0];
  }

  // Subject line: the first few words of the email, like a real lazy subject.
  const subjectOf = body => { const w = body.split(/\s+/); return w.slice(0, 6).join(' ') + (w.length > 6 ? '…' : ''); };

  function show(t) {
    if (!t) return;
    (state.textsSeen ||= []).push(t.id);
    if (state.textsSeen.length > 8) state.textsSeen.shift();
    const body = fill(t.text), reply = t.replies.length ? fill(t.replies[Math.floor(Math.random() * t.replies.length)]) : '';
    const time = gameTime(state, tuning);
    state.inbox.unshift({ who: t.who, subject: subjectOf(body), body, reply, day: time.day, clock: time.clock, read: false });
    if (state.inbox.length > MAX_INBOX) state.inbox.length = MAX_INBOX;
    // The ping over the room.
    box.replaceChildren(el('mp-top', 'NEW EMAIL'), el('mp-who', t.who.toUpperCase()), el('mp-subj', subjectOf(body)), el('mp-hint', `${unread()} unread · check Email on the PC`));
    box.hidden = false;
    box.classList.remove('out');
    globalThis.sfx?.play('mail_ping', { volume: 0.8 });
    setTimeout(() => box.classList.add('out'), 4500);
    setTimeout(() => { box.hidden = true; }, 4900);
    onMail?.();
  }

  const unread = () => state.inbox.filter(m => !m.read).length;

  function update(now) {
    if (now < nextAt) return;
    if (busy()) { nextAt = now + 5000; return; } // not over a popup or the title screen
    nextAt = now + wait();
    show(pick());
  }

  return { update, unread, show: id => show(texts.find(t => t.id === id) || pick()) };
}
