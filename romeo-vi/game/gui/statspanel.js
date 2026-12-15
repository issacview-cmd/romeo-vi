// STATS PANEL (owner: "this game is all numbers"): the right column.
//   LIVE: rolling per-second rates (tokens, prompts, money, Focus), measured over
//         the last few seconds, with the digits easing so they always move.
//   COMPUTERS: every owned computer: model, tier, multipliers, cooldown/ready bar, rogue.
//   BOTS: every bot: tier, what it's doing, battery, speed, clicks per charge, IQ.
// It hides while the baseball mini game uses the right column, and on phones.

import { fmt } from '../systems/economy.js';
import { bigNumber } from '../systems/numbers.js';

const MODELS = ['TI-99', 'PET', 'MAC', 'IBM'];
const MODE = { charging: 'CHARGING', to_charger: 'WALKING', wander: 'DISTRACTED', to_pc: 'WALKING', idle: 'WORKING' };
const MODE_COLOR = { WORKING: '#ffff55', WALKING: '#3ce6ff', CHARGING: '#7cfc8a', DISTRACTED: '#ff6b6b' };

export function createStatsPanel({ state, station, bots, focus }) {
  const col = document.getElementById('rightcol');
  const panel = document.createElement('aside');
  panel.id = 'statspanel';
  col.append(panel);

  // ---------- live rates ----------
  let lastBank = state.promptBank, madeTotal = 0;
  const made = () => { madeTotal += Math.max(0, state.promptBank - lastBank); lastBank = state.promptBank; return madeTotal; };
  const RATES = [
    ['TOKENS / SEC', () => state.tokens, '#3ce6ff'],
    ['PROMPTS / SEC', () => made(), '#ff46a0'], // prompts made (spending ideas doesn't count against it)
    ['MONEY / SEC', () => state.moneyEarned || 0, '#ffff55'],
    ['FOCUS / SEC', () => state.focus, '#4b8dff'],
  ];
  const samples = []; // [time, ...values]
  const shown = RATES.map(() => 0);
  const rateEls = RATES.map(([label, , color]) => {
    const row = document.createElement('div');
    row.className = 'sp-rate';
    row.innerHTML = `<span>${label}</span><b style="color:${color}">0</b>`;
    return row.querySelector('b');
  });
  const live = document.createElement('div');
  live.className = 'sp-live';
  live.innerHTML = '<div class="kp-title">LIVE</div>';
  for (const b of rateEls) live.append(b.parentElement);
  const lists = document.createElement('div');
  panel.append(live, lists);

  const rate = i => {
    if (samples.length < 2) return 0;
    const a = samples[0], b = samples.at(-1), dt = (b[0] - a[0]) / 1000;
    return dt > 0 ? (b[i + 1] - a[i + 1]) / dt : 0;
  };
  const num = v => {
    const a = Math.abs(v);
    const s = a >= 1e6 ? bigNumber(a) : a >= 100 ? fmt(Math.round(a)) : a.toFixed(2);
    return (v < 0 ? '-' : v > 0 ? '+' : '') + s;
  };

  // ---------- computers and bots ----------
  const bar = (frac, color) => `<i class="sp-bar"><i style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%;background:${color}"></i></i>`;
  function pcRows(now) {
    const pcs = station.slotsOf('pc').filter(s => station.owned(s.o.slot));
    if (!pcs.length) return '';
    let h = `<div class="kp-title">COMPUTERS <small>${pcs.length}</small></div>`;
    for (const f of pcs) {
      const slot = f.o.slot, pc = state.slots[slot], T = station.pcTiers;
      const step = (pc.tier || 1) - 1 + (T.maxed(pc) ? 1 : 0);
      const model = MODELS[Math.min(3, step)];
      const cd = station.cooldownMs(pc), left = Math.max(0, (pc.readyAt || 0) - now);
      const status = pc.rogue ? '<em class="bad">ROGUE</em>' : left > 0 ? `${(left / 1000).toFixed(1)}s` : '<em class="good">READY</em>';
      h += `<div class="sp-item"><div class="sp-head"><b>#${station.num(slot)} ${model}</b><small>T${pc.tier || 1}</small>${status}</div>`
        + bar(pc.rogue ? 0 : 1 - left / cd, pc.rogue ? '#ff4d4d' : left > 0 ? '#ff963c' : '#4fd463')
        + `<div class="sp-stats">×${T.mult(pc, 'pc_ram').toFixed(2)} PROMPTS · ×${T.mult(pc, 'pc_gpu').toFixed(2)} TOKENS · CD ${(cd / 1000).toFixed(1)}s</div></div>`;
    }
    return h;
  }
  function botRows() {
    const list = Object.entries(bots.bots);
    if (!list.length) return '';
    let h = `<div class="kp-title">BOTS <small>${list.length}</small></div>`;
    for (const [slot, b] of list) {
      const data = state.slots[slot] || {}, T = station.botTiers;
      const per = station.clicksPerCharge(data), batt = Math.max(0, 1 - (b.clicks || 0) / per);
      const mode = MODE[b.mode] || 'WORKING';
      h += `<div class="sp-item"><div class="sp-head"><b>${data.name || `Bot ${station.num(slot)}`}</b><small>T${data.tier || 1}</small><em style="color:${MODE_COLOR[mode]}">${mode}</em></div>`
        + bar(batt, batt > 0.3 ? '#7cfc8a' : '#ff4d4d')
        + `<div class="sp-stats">IQ ×${T.mult(data, 'up_iq').toFixed(2)} · ${per} CLICKS/CHARGE · SPEED ${(station.botSpeed(data) / 32).toFixed(2)}</div></div>`;
    }
    return h;
  }

  let redraw = 0;
  function update(dt) {
    const now = Date.now();
    panel.hidden = !document.getElementById('baseball').hidden;
    if (panel.hidden) return;
    samples.push([now, ...RATES.map(r => r[1]())]);
    while (samples.length > 2 && now - samples[0][0] > 5000) samples.shift();
    // Rolling digits: ease toward the measured rate every frame.
    RATES.forEach((_, i) => {
      shown[i] += (rate(i) - shown[i]) * Math.min(1, dt * 3);
      rateEls[i].textContent = num(shown[i]);
    });
    redraw -= dt;
    if (redraw > 0) return;
    redraw = 0.25;
    lists.innerHTML = pcRows(now) + botRows();
  }

  return { update };
}
