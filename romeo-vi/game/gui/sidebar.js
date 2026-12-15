// SIDEBAR: the left column beside the room. Always on: live KPIs and one
// meter per bot. The baseball mini game docks above it while a joint burns.
// Bar look from the art session's spec (art/bot_meters.py): gold cycle bar
// on a dark frame, 4-pip battery, striped "MAX" when a bot is too fast to read.

import { fmt, signed } from '../systems/economy.js';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const MODE = { charging: 'charging', to_charger: 'walking', wander: 'distracted', to_pc: 'walking', idle: 'working' };
const MODE_COLOR = { working: '#ffff55', walking: '#3ce6ff', charging: '#7cfc8a', distracted: '#ff6b6b' };

export function createSidebar({ state, station, bots, world }) {
  const el = document.getElementById('kpanel');
  const time = {}; // per bot: seconds spent in each mode, for the split bar
  let redraw = 0, editing = false;
  // Which room each bot spot is in, so the panel shows the bots of Romeo's room.
  const roomOf = {};
  for (const r of world.rooms) for (const o of r.objects) if (o.slot?.startsWith('bot_')) roomOf[o.slot] = r;

  // Bot names: click a bot's name to rename it (saved in state.slots[slot].name).
  el.addEventListener('click', e => {
    const name = e.target.closest('.kp-name');
    if (!name || editing) return;
    editing = true;
    const slot = name.dataset.slot;
    const box = Object.assign(document.createElement('input'), { className: 'kp-rename', value: name.textContent, maxLength: 18 });
    name.replaceWith(box); box.focus(); box.select();
    const done = save => {
      if (!editing) return;
      editing = false;
      const v = box.value.trim();
      if (save && state.slots[slot]) { if (v) state.slots[slot].name = v; else delete state.slots[slot].name; }
      render();
    };
    box.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); });
    box.addEventListener('blur', () => done(true));
  });

  function update(dt) {
    for (const [slot, b] of Object.entries(bots.bots)) {
      const t = time[slot] ||= { working: 0, walking: 0, charging: 0, distracted: 0 };
      t[MODE[b.mode] || 'working'] += dt;
    }
    redraw -= dt;
    if (redraw > 0) return;
    redraw = 0.25;
    if (!editing) render();
  }

  // FIT RULES (owner: no scroll bar, everything fits the space it has):
  //  1. Full bot rows if they fit.
  //  2. Else compact rows: name, mode and battery only (no rate/time bars).
  //  3. Else show as many bots as fit, plus "+N more bots".
  function fit(list) {
    el.classList.remove('compact');
    if (el.scrollHeight <= el.clientHeight) return;
    el.classList.add('compact');
    const rows = [...el.querySelectorAll('.kp-bot')];
    let hidden = 0;
    while (el.scrollHeight > el.clientHeight && rows.length > 1) { rows.pop().remove(); hidden++; }
    if (hidden) {
      const more = document.createElement('div');
      more.className = 'kp-more'; more.textContent = `+${hidden} more bot${hidden > 1 ? 's' : ''}`;
      el.querySelector('.kp-key')?.before(more);
      if (el.scrollHeight > el.clientHeight && rows.length > 1) { rows.pop().remove(); more.textContent = `+${hidden + 1} more bots`; }
    }
  }

  function render() {
    const here = world.byId?.[state.romeoRoom] || world.rooms.find(r => r.id === state.romeoRoom) || world.rooms[0];
    const list = Object.entries(bots.bots).filter(([slot]) => !roomOf[slot] || roomOf[slot] === here);
    const pcs = Object.keys(state.slots || {}).filter(s => s.startsWith('pc_'));
    const covered = pcs.filter(p => bots.bots['bot_' + p.slice(3)]).length;
    const rows = [
      ['Tokens burned', fmt(state.tokens)],
      ['Prompts sent', fmt(state.promptsSent)],
      ['Prompt bank', fmt(state.promptBank || 0)],
      ['Computers', fmt(pcs.length)],
      ['Farm coverage', pcs.length ? Math.round(covered / pcs.length * 100) + '%' : '—'],
      ['Net worth', signed(state.money - state.cardBalance)],
      ['Hours worked on the game', Math.floor(state.clockPrompts).toLocaleString()],
      ['Games finished', '0'],
    ];
    const kpis = rows.map(([k, v]) => `<div class="kp-row"><span>${k}</span><b${k === 'Net worth' && v.startsWith('-') ? ' style="color:#ff6b6b"' : ''}>${v}</b></div>`).join('');
    // Prompts/sec over the last 60 s vs a perfect bot of the same tier.
    const now = Date.now();
    let farmReal = 0, farmPerfect = 0;
    const rateBar = (real, perfect) => {
      const pct = perfect ? Math.min(100, real / perfect * 100) : 0;
      const band = pct < 40 ? '#c81e28' : pct < 70 ? '#e6781e' : '#ffff55';
      return `<div class="kp-rate"><span>${real.toFixed(2)}/s of ${perfect.toFixed(2)}/s</span><b style="color:${band}">${Math.round(pct)}%</b><div class="kp-ratebar"><i style="width:${pct}%;background:${band}"></i></div></div>`;
    };
    const meters = list.map(([slot, b]) => {
      const data = state.slots[slot];
      b.log = (b.log || []).filter(([t]) => now - t < 60000);
      b.born ||= now;
      const real = b.log.reduce((a, [, p]) => a + p, 0) / Math.max(5, Math.min(60, (now - b.born) / 1000));
      const perfect = station.perfectRate(slot);
      farmReal += real; farmPerfect += perfect;
      const tierName = station.botTiers.tierRow(data.tier || 1)?.bot_tier || 'Bot';
      const fast = station.botSpeed(data) >= 4 * world.tile - 0.01;
      const charge = b.mode === 'charging' ? 1 - Math.max(0, b.timer) / (b.chargeTotal || 1) : Math.max(0, b.clicks) / Math.max(1, station.clicksPerCharge(data));
      const pips = Math.ceil(charge * 4);
      const battery = [0, 1, 2, 3].map(i => `<i class="${i < pips ? (pips === 1 ? 'low' : 'on') : ''}"></i>`).join('');
      const t = time[slot] || {}, total = Object.values(t).reduce((a, n) => a + n, 0) || 1;
      const split = Object.keys(MODE_COLOR).map(m => `<span style="width:${(t[m] || 0) / total * 100}%;background:${MODE_COLOR[m]}"></span>`).join('');
      return `<div class="kp-bot"><span class="kp-name" data-slot="${slot}" title="Click to rename">${esc(data.name || `${tierName} ${b.n}`)}</span><span class="kp-mode" style="color:${MODE_COLOR[MODE[b.mode]]}">${fast ? 'MAX' : MODE[b.mode]}</span><span class="kp-batt">${battery}</span><div class="kp-split">${split}</div>${rateBar(real, perfect)}</div>`;
    }).join('');
    el.innerHTML = `<div class="kp-title">KPIs</div>${kpis}` +
      (list.length ? `<div class="kp-title">BOTS <small>${esc(here.name)}</small></div><div class="kp-farm">ROOM ${rateBar(farmReal, farmPerfect)}</div>${meters}<div class="kp-key">${Object.entries(MODE_COLOR).map(([m, c]) => `<span><i style="background:${c}"></i>${m}</span>`).join('')}</div>` : '');
    fit(list);
    if (!list.length && Object.keys(bots.bots).length) el.insertAdjacentHTML('beforeend', `<div class="kp-title">BOTS <small>${esc(here.name)}</small></div><div class="kp-more">No bots in this room yet</div>`);
  }

  return { update };
}
