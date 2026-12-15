// DESKTOP: Romeo's computer, "RomeOS". Opening the PC shows a desktop with
// a ROMEO VI wallpaper, app icons (from the sheet's Desktop apps tab), a
// terminal that never stops scrolling fake work, and a taskbar.
// Apps open in one window over the desktop; Esc or × goes back to the desktop.

import { gameTime } from '../systems/clock.js';
import { fmt } from '../systems/economy.js';
import { bigNumber } from '../systems/numbers.js';

// Icon art from the art session (art/desktop/icon_<id>.png). Until a file
// exists the icon shows its short tag instead.
const ICONS = [
  { id: 'vibe', app: 'chat', name: 'Vibe Code', tag: '>_', color: '#3ce6ff' },
  { id: 'shop', app: 'shop', name: 'Shop', tag: '$', color: '#fbc731' },
  { id: 'kpis', app: 'kpis', name: 'KPIs', tag: '%', color: '#4fd463' },
  { id: 'settings', app: 'settings', name: 'Settings', tag: '::', color: '#a9aca3' },
  { id: 'consider', app: 'consider', name: 'Hardware (Consider the possibilities)', tag: '?!', color: '#ff46a0', unlock: s => s.promptsSent >= 15 },
  { id: 'abandoned', app: 'abandoned', name: 'Abandoned projects', tag: 'I-V', color: '#e6781e' },
  { id: 'calendar', app: 'calendar', name: 'Calendar', tag: '31', color: '#ffff55' },
  { id: 'email', app: 'email', name: 'Email', tag: '@', color: '#3ce6ff' },
  { id: 'casino', app: 'casino', name: 'Online Casino', tag: '♠', color: '#ff46a0', unlock: s => s.paydaysPaid >= 1 }, // owner: casino app, after the first payday
];

// ROMEO I to V. Opening one is sad.
const ABANDONED = [
  ['ROMEO I', 'A cube that moved. Once. The save file is 4 KB.'],
  ['ROMEO II', 'Had horses. The horses had no legs. "Version 2 will fix it."'],
  ['ROMEO III', 'Open world. The world never loaded. 300 hours.'],
  ['ROMEO IV', 'Multiplayer. Nobody else ever joined, including Romeo.'],
  ['ROMEO V', 'Was going to be better than GTA 5. GTA 5 is still better than GTA 5.'],
];

export function createDesktop({ economy, diary, ideas: ideasRef, state, tuning, pc, ideas, notify, ask, openMind, wipe }) {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ---------- icons ----------
  function drawIcons() {
    const list = $('desk-icons');
    list.replaceChildren();
    for (const ic of ICONS) {
      if (ic.unlock && !ic.unlock(state)) continue;
      const b = el('button', 'desk-icon');
      const art = el('span', 'desk-art', ic.tag);
      art.style.setProperty('--c', ic.color);
      const img = new Image();
      img.onload = () => art.replaceChildren(img);
      img.src = `../art/desktop/icon_${ic.id}.png`;
      const n = ic.app === 'email' ? (state.inbox || []).filter(m => !m.read).length : 0;
      const label = ic.id === 'vibe' && globalThis.romeoDelegate?.delegating() ? 'Delegate Code' : ic.name;
      b.append(art, el('span', 'desk-name', label));
      if (n) b.append(el('span', 'desk-badge', String(n))); // unread emails
      b.onclick = () => open(ic);
      list.append(b);
    }
  }

  function open(ic) {
    if (ic.app === 'consider') { pc.hide(); openMind(); return; } // it IS the Mind tree
    pc.openApp(ic.app, ic.name);
    if (ic.app === 'kpis') renderKpis();
    if (ic.app === 'abandoned') renderAbandoned();
    if (ic.app === 'settings') renderSettings();
    if (ic.app === 'calendar') renderCalendar();
    if (ic.app === 'email') renderEmail();
    if (ic.app === 'casino') globalThis.romeoCasino?.render();
  }

  // ---------- KPIs: real and useless stats ----------
  function renderKpis() {
    const rows = [
      ['Tokens burned', fmt(state.tokens)],
      ['Prompts sent', fmt(state.promptsSent)],
      ['Unique prompts', fmt(Object.keys(state.uniquePrompts || {}).length)],
      ['Money ever earned', `$${fmt(state.moneyEarned || 0)}`],
      ['Highest card debt', `$${fmt(state.highestDebt || 0)}`],
      ['Net worth (cash minus card)', (state.money - state.cardBalance < 0 ? '-$' : '$') + fmt(Math.abs(state.money - state.cardBalance))],
      ['Money spent on this project', `$${fmt(state.moneySpent || 0)}`],
      ['Side hustles', fmt(Object.keys(state.engines || {}).length)],
      ['Ideas had', fmt(Object.keys(state.ideas || {}).length)],
      ['Bots', fmt(Object.keys(state.slots || {}).filter(s => s.startsWith('bot_')).length)],
      ['Best baseball streak', fmt(state.bestStreak || 0)],
      ['Games finished', '0'],
      ['Bugs fixed', '0'],
      ['Percent better than GTA 6', 'calculating…'],
    ];
    const pane = $('app-kpis');
    pane.replaceChildren(...rows.map(([k, v]) => { const r = el('div', 'kpi-row'); r.append(el('span', null, k), el('b', null, v)); return r; }));
  }

  // ---------- Abandoned projects ----------
  function renderAbandoned() {
    const pane = $('app-abandoned');
    pane.replaceChildren(...ABANDONED.map(([name, sad]) => {
      const b = el('button', 'folder', name);
      b.onclick = () => ask({ title: name, text: sad, yes: 'Close it', no: 'Stare at it', escCloses: true });
      return b;
    }));
  }

  // ---------- Email: the homies' emails (gui/texts.js), newest first ----------
  // Click one to read it; Romeo's reply is already sent under it.
  let openMail = null;
  function renderEmail() {
    const pane = $('app-email'), inbox = state.inbox || [];
    if (!inbox.length) { pane.replaceChildren(el('p', 'mail-empty', 'No emails. The homies are busy. Or they gave up.')); return; }
    pane.replaceChildren(el('div', 'mail-head', `Inbox · ${inbox.filter(m => !m.read).length} unread`), ...inbox.map((m, i) => {
      const row = el('div', 'mail' + (m.read ? '' : ' unread') + (openMail === m ? ' open' : ''));
      const line = el('button', 'mail-line');
      line.append(el('b', 'mail-who', m.who), el('span', 'mail-subj', m.subject), el('span', 'mail-when', `Day ${m.day} · ${m.clock.replace(/^\w+ /, '')}`));
      line.onclick = () => { m.read = true; openMail = openMail === m ? null : m; renderEmail(); drawIcons(); };
      row.append(line);
      if (openMail === m) {
        const body = el('div', 'mail-body');
        body.append(el('div', 'mail-meta', `From: ${m.who}   To: Romeo`), el('p', null, m.body));
        if (m.reply) body.append(el('div', 'mail-reply-head', 'RE: ' + m.subject + ' (sent by Romeo)'), el('p', 'mail-reply', m.reply));
        if (m.claimId != null) { // missed money (owner): claim it right here
          const open = (state.claims || []).some(c => c.id === m.claimId);
          const b = el('button', 'small gold', open ? 'CLAIM' : 'CLAIMED');
          b.disabled = !open;
          b.onclick = () => { globalThis.romeoClaims?.claimById(m.claimId, b.getBoundingClientRect()); renderEmail(); };
          body.append(b);
        }
        if (m.offer) { // a declined credit card offer, still good (owner)
          const b = el('button', 'small gold', m.offer.used ? 'ACCEPTED' : 'ACCEPT OFFER');
          b.disabled = !!m.offer.used;
          b.onclick = () => { globalThis.romeoEconomy?.acceptOffer(m); renderEmail(); };
          body.append(b);
        }
        row.append(body);
      }
      return row;
    }));
  }

  // ---------- Settings: real ones, in a sketchy control panel ----------
  function renderSettings() {
    const pane = $('app-settings');
    const row = (label, control) => { const r = el('div', 'set-row'); r.append(el('span', null, label), control); return r; };
    const gta = el('button', 'small', 'Off');
    gta.onclick = () => { gta.textContent = 'On'; setTimeout(() => { gta.textContent = 'Off'; notify('Setting reverted by administrator (Romeo)', 'neutral'); }, 900); };
    const wipeBtn = el('button', 'small', 'Wipe save');
    wipeBtn.onclick = wipe;
    pane.replaceChildren(
      el('p', 'muted', 'RomeOS Control Panel (unlicensed copy)'),
      row('Make it better than GTA 6', gta),
      row('Start over from nothing', wipeBtn),
      ...['sfx', 'music', 'voice'].map(k => {
        const r = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.05, value: sfx.prefs[k] });
        r.oninput = () => { sfx.set(k, Number(r.value)); if (k === 'sfx') sfx.play('ui_click'); };
        return row({ sfx: 'Sound effects', music: 'Music (none yet)', voice: 'Voice (Romeo)' }[k], r);
      }),
      row('Mute everything', Object.assign(document.createElement('input'), { type: 'checkbox', checked: sfx.prefs.mute, onchange: e => sfx.set('mute', e.target.checked) })),
      Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Credits: voice lines from Super Dialogue Audio Pack by Dillon Becker (CC BY 4.0). Room sounds: NOX Sound Essentials (CC0).' }),
    );
  }

  // ---------- Terminal: fake work on a loop ----------
  const FILES = ['horses.js', 'weather.js', 'npc_dreams.py', 'physics_v7_final.js', 'tax_system.ts', 'main_FINAL_real.js', 'gta_killer.js', 'cube.js', 'feelings.json', 'multiverse.cpp'];
  const LINES = [
    f => `writing ${f}...`,
    f => `  + ${Math.ceil(Math.random() * 400)} lines in ${f}`,
    f => `  - ${Math.ceil(Math.random() * 400)} lines in ${f}`,
    () => `npm install ${['horse-economy', 'left-pad', 'make-it-good', 'vibes', 'gta6-but-better', 'is-even'][Math.floor(Math.random() * 6)]}`,
    () => `  added ${Math.ceil(Math.random() * 900)} packages`,
    () => `running tests...`,
    () => `  ✔ ${Math.ceil(Math.random() * 40)} passed  ✖ ${Math.floor(Math.random() * 3)} failed`,
    () => `  tests deleted (they were failing)`,
    f => `refactoring ${f} for the 9th time`,
    () => `git commit -m "${['final', 'final2', 'actually final', 'fix', 'fix fix', 'oops', 'it works now'][Math.floor(Math.random() * 7)]}"`,
    () => `build: ${(Math.random() * 100).toFixed(1)}% done`,
    () => `warning: scope increased`,
  ];
  let termTimer = 0, lastPrompt = '';
  function termLine(text, cls) {
    const t = $('desk-term');
    t.append(el('div', cls, text));
    while (t.children.length > 60) t.firstChild.remove();
    t.scrollTop = t.scrollHeight;
  }
  function tickTerminal(dt) {
    termTimer += dt;
    // Romeo's newest prompt shows up as a command when he sends one.
    const mine = [...state.chat].reverse().find(m => m.who === 'romeo');
    if (mine && mine.text !== lastPrompt) { lastPrompt = mine.text; termLine(`romeo@romeos-pc:~$ ${mine.text}`, 'term-cmd'); }
    if (termTimer < 0.45) return;
    termTimer = 0;
    const f = FILES[Math.floor(Math.random() * FILES.length)];
    const line = LINES[Math.floor(Math.random() * LINES.length)](f);
    termLine(line, /failed|warning/.test(line) && !/✖ 0/.test(line) ? 'term-warn' : /✔|added|done/.test(line) ? 'term-ok' : '');
  }

  // ---------- Calendar: 4 weeks from this Monday, paydays marked ----------
  // Every prompt is an hour, so the days fly by once the bots and Prompt + run.
  const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let calKey = '';
  // Last week plus the next 3, so recent stickers stay in view. Each day shows
  // tokens burned (gold star on the best day), paydays (job on Friday, side
  // hustles on their own days), milestone stickers and the GTA VI date.
  const STICKER = { first_bot: 'sticker_first_bot', first_payday: 'sticker_first_payday', first_rogue: 'sticker_first_rogue', server_room: 'sticker_server_room' };
  const art = name => Object.assign(new Image(), { src: `../art/calendar/${name}.png`, className: 'cal-sticker', alt: '' });
  function renderCalendar() {
    const { day, hour } = gameTime(state, tuning);
    const best = diary?.bestDay();
    const key = [day, state.paydaysPaid, Object.keys(state.engines || {}).length, state.gta?.day, Math.floor(Math.log10((state.dayTokens?.[day] || 0) + 1) * 10), best, Object.keys(state.milestones || {}).length].join('|');
    if (key === calKey && $('app-calendar').childElementCount) return;
    calKey = key;
    const start = Math.max(1, day - ((day - 1) % 7) - 7);
    const pay = k => Math.round((tuning.pay_first + tuning.pay_raise * k) * (ideasRef?.mult('weekly_pay') ?? 1));
    const hustles = (economy?.engines || []).filter(e => economy.engineOwned(e.id));
    const grid = el('div', 'cal-grid');
    for (const d of DAY) grid.append(el('div', 'cal-head', d));
    for (let d = start; d < start + 28; d++) {
      const wd = (d - 1) % 7 + 1, isPay = wd === tuning.payday_weekday;
      const gone = d < day || (d === day && hour >= tuning.payday_hour);
      const isGta = d === state.gta?.day, wasGta = state.gta?.delayedDays.includes(d);
      const cell = el('div', 'cal-day' + (d === day ? ' today' : '') + (d < day ? ' past' : '') + (isPay ? ' pay' : '') + (isGta ? ' gta' : ''));
      const top = el('div', 'cal-row');
      top.append(el('b', null, `Day ${d}`));
      for (const [id, img] of Object.entries(STICKER)) if (state.milestones?.[id] === d) { const s = art(img); s.title = diary.MILESTONES[id][0]; top.append(s); }
      if (d === best && d <= day) { const s = art('sticker_best_day'); s.title = 'Best day'; top.append(s); }
      cell.append(top);
      if (state.dayTokens?.[d]) cell.append(el('span', 'cal-tok', `${bigNumber(state.dayTokens[d])} tokens`));
      if (isPay) cell.append(el('span', 'cal-pay', gone ? 'paid' : `PAYDAY $${fmt(pay(Math.floor((d - tuning.payday_weekday) / 7)))}`));
      for (const e of hustles) if (e.weekday === wd) cell.append(el('span', 'cal-hustle', `${gone ? '✓' : '+$' + fmt(e.income)} ${e.name}`));
      if (isGta) cell.append(el('span', 'cal-gta', 'GTA VI RELEASE'));
      if (wasGta) { const s = art('delayed'); s.className = 'cal-delayed'; cell.append(s); }
      if (d === day) cell.append(el('span', 'cal-now', 'TODAY'));
      grid.append(cell);
    }
    // Hours (= prompts) until the next check.
    const first = (tuning.payday_weekday - 1) * 24 + tuning.payday_hour;
    const hours = tuning.start_hour + state.clockPrompts * tuning.hours_per_prompt;
    const next = hours < first ? first : first + 168 * (Math.floor((hours - first) / 168) + 1);
    const left = Math.ceil(next - hours);
    const head = el('div', 'cal-top');
    head.append(el('span', 'cal-day-now', `DAY ${day}  ${gameTime(state, tuning).clock.toUpperCase()}`),
      el('span', 'cal-next', `Payday in ${Math.floor(left / 24) ? Math.floor(left / 24) + ' day' + (Math.floor(left / 24) > 1 ? 's ' : ' ') : ''}${left % 24} hours`));
    const gtaLeft = (state.gta?.day || 0) - day;
    const gta = el('div', 'cal-gta-bar', `GTA VI in ${gtaLeft} day${gtaLeft === 1 ? '' : 's'}${state.gta?.delays ? ` · delayed ${state.gta.delays}×` : ''}`);
    $('app-calendar').replaceChildren(head, gta, grid);
  }

  // ---------- taskbar ----------
  function update(dt) {
    if (!pc.isOpen) return;
    tickTerminal(dt);
    if (pc.app === 'calendar') renderCalendar();
    $('task-clock').textContent = gameTime(state, tuning).clock;
    $('task-app').textContent = pc.app === 'desktop' ? '' : pc.appName;
  }

  return { drawIcons, update, open, renderEmail, get emailOpen() { return pc.isOpen && pc.app === 'email'; } };
}
