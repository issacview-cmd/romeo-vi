// CLAIM BOXES (owner: "money that needs to be claimed should be in pop up boxes to
// be claimed, nothing should pop off without the player understanding").
// Paydays and side hustles wait here (state.claims, systems/economy.js) until you
// click CLAIM. Then the money brrrs out of the box into the money counter.
// "Auto-claim" in the Shop (shop_auto_claim) claims them for you.

import { fmt } from '../systems/economy.js';
import { gameTime } from '../systems/clock.js';

const SHOW = 3; // boxes on screen at once; the rest wait behind "Claim all"

// MISSED CLAIMS (owner): a box stays up claim_box_seconds. If you miss it, it becomes an
// email with a CLAIM button, and every claim_repop_seconds it pops back up until claimed.

export function createClaims({ state, economy, brrr, tuning, onMail }) {
  const wrap = document.createElement('div');
  wrap.id = 'claims';
  document.getElementById('stage').append(wrap);
  let key = '';

  // r: where the box was on screen (taken before the boxes redraw).
  function claim(c, box, r = box.getBoundingClientRect()) {
    if (!economy.claim(c)) return;
    brrr.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, amount: c.amount, kind: 'money', fmt: n => '$' + fmt(n), to: 'money' });
    globalThis.sfx?.play('collect');
    render(true);
  }

  function render(force) {
    const now = Date.now();
    const list = (state.claims || []).filter(c => !c.showUntil || now < c.showUntil);
    const k = list.map(c => c.id).join() + '|' + (state.claims || []).length;
    if (!force && k === key) return;
    key = k;
    wrap.replaceChildren();
    list.slice(0, SHOW).forEach(c => {
      const box = document.createElement('div');
      box.className = 'claim';
      // EMAIL VIBE (owner): the box reads like a new-email ping from Payroll.
      box.innerHTML = '<small>NEW EMAIL · PAYROLL</small><em></em><b></b><span></span><button>CLAIM</button>';
      box.querySelector('em').textContent = c.title;
      box.querySelector('b').textContent = '+$' + fmt(c.amount);
      box.querySelector('span').textContent = c.from || '';
      box.querySelector('button').onclick = e => { e.stopPropagation(); claim(c, box); };
      wrap.append(box);
    });
    if (list.length > 1) {
      const all = document.createElement('button');
      all.className = 'claim-all';
      const total = list.reduce((a, c) => a + c.amount, 0);
      all.textContent = `CLAIM ALL (${list.length}) +$${fmt(total)}`;
      all.onclick = e => {
        e.stopPropagation();
        const rects = [...wrap.querySelectorAll('.claim')].map(b => b.getBoundingClientRect());
        const from = i => rects[Math.min(i, rects.length - 1)] || all.getBoundingClientRect();
        [...list].forEach((c, i) => setTimeout(() => claim(c, null, from(i)), i * 120));
      };
      wrap.append(all);
    }
  }

  let lastCheck = 0;
  function update() {
    const now = Date.now();
    if (now - lastCheck > 500) {
      lastCheck = now;
      let mail = false, pop = false;
      for (const c of state.claims || []) {
        if (!c.showUntil || now < c.showUntil) continue;
        if (!c.mailed) { // missed: into Email
          c.mailed = true; mail = true;
          c.nextPop = now + (tuning?.claim_repop_seconds ?? 90) * 1000;
          (state.inbox ||= []).unshift({ who: 'Payroll', subject: `Unclaimed: ${c.title} +$${fmt(c.amount)}`,
            body: `You have money waiting: $${fmt(c.amount)} (${c.from || 'pay'}). It will keep asking.`, claimId: c.id, read: false,
            day: gameTime(state, tuning).day, clock: gameTime(state, tuning).clock });
        } else if (now >= c.nextPop) { // pop back up
          c.showUntil = now + (tuning?.claim_box_seconds ?? 15) * 1000;
          c.nextPop = now + (tuning?.claim_repop_seconds ?? 90) * 1000;
          pop = true;
        }
      }
      if (mail) { onMail?.(); globalThis.sfx?.play('mail_ping'); }
      if (pop) { globalThis.sfx?.play('payday', { volume: 0.6 }); render(true); }
      if (mail) render(true);
    }
    render(false);
  }
  // Claim from Email: brrr out of the button.
  function claimById(id, rect) {
    const c = (state.claims || []).find(x => x.id === id);
    if (c) claim(c, null, rect);
    return !!c;
  }

  return { update, render, claimById };
}
