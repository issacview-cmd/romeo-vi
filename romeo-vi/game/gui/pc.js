// PC: Romeo's computer window with the AI chat.
// The game types Romeo's prompt into the box. Vibe code sends it. The AI's
// reply types out at reading speed, then the next prompt starts typing.
// Before each reply the AI shows a short task list that ticks off, like a
// real coding agent. "Thinking…" always sits at the bottom. It never finishes.

const MAX_CHAT = 60;

export function createPC({ state, tuning, prompting, focus, onSend, onTab }) {
  const $ = id => document.getElementById(id);
  const label = document.querySelector('#vibe .label');
  const win = $('pc'), log = $('log'), box = $('promptbox'), btn = $('vibe'), fill = $('vibe-fill');
  const pc = { open: false, typed: 0, app: 'chat', stepTimer: 0 };
  const STEP_ICON = { done: '✔', active: '◌', todo: '○' };

  // Puts a reply on screen: plain text is speech, (parentheses) are actions.
  function renderText(el, text) {
    el.replaceChildren();
    for (const part of text.split(/(\([^)]*\)?)/)) {
      if (!part) continue;
      const span = document.createElement('span');
      if (part.startsWith('(')) span.className = 'action';
      span.textContent = part;
      el.append(span);
    }
  }

  function bubble(who, text) {
    const row = document.createElement('div');
    row.className = 'msg ' + who;
    const b = document.createElement('div');
    b.className = 'bubble';
    renderText(b, text);
    row.append(b);
    log.append(row);
    return b;
  }

  // A task list: done steps are checked, the current one spins, the rest wait.
  function planBlock(steps, doneCount) {
    const row = document.createElement('div');
    row.className = 'msg plan';
    const ul = document.createElement('ul');
    steps.forEach((step, i) => {
      const li = document.createElement('li');
      const status = i < doneCount ? 'done' : i === doneCount ? 'active' : 'todo';
      li.className = status;
      const icon = Object.assign(document.createElement('i'), { textContent: STEP_ICON[status] });
      li.append(icon, document.createTextNode(step));
      ul.append(li);
    });
    row.append(ul);
    log.append(row);
    return row;
  }

  function scroll() { log.scrollTop = log.scrollHeight; }

  // Draws the answer in progress: its task list, then the reply typing out.
  function drawPending() {
    const p = state.pending;
    pc.planEl?.remove(); pc.replyEl?.parentElement.remove();
    pc.planEl = null; pc.replyEl = null;
    if (!p) return;
    if (p.steps.length) pc.planEl = planBlock(p.steps, p.stepsDone);
    if (p.stepsDone >= p.steps.length) pc.replyEl = bubble('ai', p.reply.slice(0, Math.floor(p.replyShown)));
    scroll();
  }

  function show() {
    globalThis.sfx?.play('pc_boot', { volume: 0.5 });
    log.replaceChildren();
    pc.planEl = null; pc.replyEl = null;
    for (const m of state.chat) m.who === 'plan' ? planBlock(m.steps, m.steps.length) : bubble(m.who, m.text);
    drawPending();
    pc.open = true;
    win.hidden = false;
    scroll();
  }

  // Apps open in one window over the desktop (gui/desktop.js has the icons).
  // 'desktop' = no app open, just the wallpaper, icons and terminal.
  const NAMES = { chat: 'Vibe Code', shop: 'Shop', kpis: 'KPIs', settings: 'Settings', abandoned: 'Abandoned projects', calendar: 'Calendar', email: 'Email', casino: 'Online Casino' };
  function openApp(name, title) {
    if (!pc.open) show();
    $('appwin').hidden = name === 'desktop';
    for (const p of document.querySelectorAll('.app-pane')) p.hidden = p.id !== 'app-' + name;
    pc.app = name;
    pc.appName = name === 'chat' && globalThis.romeoDelegate?.delegating() ? 'Delegate Code' : title || NAMES[name] || name;
    const ICON = { chat: 'vibe', shop: 'shop', kpis: 'kpis', settings: 'settings', abandoned: 'abandoned', calendar: 'calendar', email: 'email', casino: 'casino' };
    const t = $('appwin-title');
    t.replaceChildren();
    if (ICON[name]) t.append(Object.assign(new Image(), { src: `../art/desktop/icon_${ICON[name]}.png`, className: 'win-icon', onerror() { this.remove(); } })); // no art yet: no icon
    t.append(pc.appName);
    onTab(name);
    if (name === 'chat') scroll();
  }
  $('app-close').addEventListener('click', () => openApp('desktop'));

  function hide() { pc.open = false; win.hidden = true; }

  function send() {
    if (state.pending || pc.typed < prompting.current().text.length) return;
    const answer = prompting.send(Date.now());
    if (!answer) return;
    globalThis.sfx?.play('prompt_done');
    if (pc.open) bubble('romeo', state.chat[state.chat.length - 1].text);
    pc.typed = 0;
    state.pending = { ...answer, stepsDone: 0, replyShown: 0 };
    pc.stepTimer = 0;
    if (pc.open) drawPending();
    onSend();
  }

  // Runs every frame, open or not, so the chat keeps going in the background.
  function update(now, dt) {
    const p = state.pending;
    if (p && p.stepsDone < p.steps.length) {
      // Tick off one thinking step at a time.
      pc.stepTimer += dt;
      if (pc.stepTimer >= tuning.thinking_step_seconds) {
        pc.stepTimer = 0;
        p.stepsDone += 1;
        if (pc.open) drawPending();
      }
    } else if (p) {
      // Then type the reply out at reading speed.
      p.replyShown = Math.min(p.reply.length, p.replyShown + tuning.reply_letters_per_second * dt);
      if (pc.open) {
        if (!pc.replyEl) drawPending();
        renderText(pc.replyEl, p.reply.slice(0, Math.floor(p.replyShown)));
        scroll();
      }
      if (p.replyShown >= p.reply.length) {
        if (p.steps.length) state.chat.push({ who: 'plan', steps: p.steps });
        state.chat.push({ who: 'ai', text: p.reply });
        if (state.chat.length > MAX_CHAT) state.chat.splice(0, state.chat.length - MAX_CHAT);
        state.pending = null;
        pc.planEl = null; pc.replyEl = null;
      }
    } else {
      const full = prompting.current().text;
      const before = Math.floor(pc.typed);
      pc.typed = Math.min(full.length, pc.typed + tuning.prompt_type_letters_per_second * dt);
      if (pc.open && Math.floor(pc.typed) > before) globalThis.sfx?.play(`key_clack_${1 + Math.floor(Math.random() * 4)}`, { volume: 0.35 });
    }

    if (!pc.open) return;
    const text = prompting.current().text;
    box.textContent = state.pending ? '' : text.slice(0, Math.floor(pc.typed));
    const total = (state.cooldownLength || tuning.vibe_cooldown_seconds) * 1000;
    const cool = Math.max(0, Math.min(1, 1 - (state.cooldownUntil - Date.now()) / total));
    fill.style.width = (cool * 100) + '%';
    btn.disabled = cool < 1 || !!state.pending || pc.typed < text.length || !focus.canPrompt();
    label.textContent = focus.napping() ? focus.restLabel() : state.focus <= 0 ? 'Fried' : globalThis.romeoDelegate?.delegating() ? `Delegate code ×${globalThis.romeoDelegate.delegateBonus().toFixed(1)}` : 'Vibe code';
    $('thinking-dots').textContent = '.'.repeat(1 + Math.floor(now / 400) % 3);
  }

  btn.addEventListener('click', send);
  $('pc-close').addEventListener('click', hide);
  // Esc: close the app, then log off.
  addEventListener('keydown', e => { if (e.key !== 'Escape' || !pc.open) return; pc.app === 'desktop' ? hide() : openApp('desktop'); });

  // Adds a line to the chat (AUTO uses it): saved, and drawn now if Vibe Code is open.
  function addLine(who, text) {
    state.chat.push({ who, text });
    if (state.chat.length > 200) state.chat.splice(0, state.chat.length - 200);
    if (pc.open) { bubble(who, text); drawPending(); scroll(); }
  }

  return { show, hide, openApp, update, addLine, get isOpen() { return pc.open; }, get app() { return pc.app; }, get appName() { return pc.appName; } };
}
