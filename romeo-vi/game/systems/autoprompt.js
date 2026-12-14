// AUTO PROMPT: one AUTO button on the main PC (in Vibe Code), bought once in
// the Shop. While it's on, the main PC sends a prompt by itself every
// auto_prompt_seconds. "Prompt speed" (repeatable, Shop)
// makes it faster. Sheet tab "Auto prompts". It runs on the real clock, so it
// keeps going while the game is closed (up to offline_max_hours) and the
// welcome-back window shows what piled up.
// Owner rules: AUTO uses Romeo's Focus like clicking does, and every prompt
// waits for his approval. When approvals_max pile up, AUTO pauses until he
// walks back to the PC and clicks through them. "Auto-approve" (one-time buy)
// skips the approvals.

import { unlocked, num } from './rules.js';

export function createAutoPrompt({ state, tuning, rows, economy, ideas, getFocus }) {
  const hooks = {};
  const row = id => rows.find(r => r.id === id);
  const AUTO = row('ap_auto'), SPEED = row('ap_speed'), APPROVE = row('ap_approve');
  const autoApprove = () => !!state.owned.ap_approve;
  state.approvals ||= 0;
  // Why AUTO is paused right now, or null if it's running.
  const blocked = () => !getFocus().canPrompt() ? 'focus' : !autoApprove() && state.approvals >= tuning.approvals_max ? 'approvals' : null;
  const owned = () => !!state.owned.ap_auto;
  const speedBuys = () => state.owned.ap_speed || 0;
  const on = () => owned() && !!state.autoOn;

  // Seconds between auto prompts: each Prompt speed buy multiplies it by the sheet's effect.
  const seconds = () => tuning.auto_prompt_seconds * num(SPEED.effect) ** speedBuys();
  const price = r => r === SPEED ? num(SPEED.price) * num(SPEED.price_growth) ** speedBuys() : num(r.price);
  const once = r => r === AUTO || r === APPROVE;
  // Auto-approve also needs AUTO itself (it showed up alone before AUTO unlocked).
  const visible = () => [AUTO, SPEED, APPROVE].filter(r => r && ((once(r) && state.owned[r.id]) || (unlocked(r.unlock_rule_for_the_code, state) && (r !== APPROVE || state.owned[AUTO.id]))));

  function buy(r) {
    if ((once(r) && state.owned[r.id]) || !economy.spend(price(r))) return false;
    state.owned[r.id] = (state.owned[r.id] || 0) + 1;
    if (r === AUTO) state.autoOn = true; // switch on right away
    hooks.onBuy?.(r);
    return true;
  }
  function toggle() { if (owned()) { state.autoOn = !state.autoOn; state.autoNext = 0; } }

  // Up to n prompts from the main PC, each costing Focus and (until Auto-approve)
  // one approval. Returns how many actually went out.
  function send(n) {
    let sent = 0;
    while (sent < n && !blocked()) {
      getFocus().spendPrompt();
      if (!autoApprove()) state.approvals += 1;
      sent++;
    }
    if (sent) fire(sent);
    return sent;
  }
  function approve(k = state.approvals) { state.approvals = Math.max(0, state.approvals - k); }

  // n prompts from the main PC: tokens, the prompt bank and the clock, like Romeo's own.
  function fire(n) {
    const each = (tuning.tokens_per_prompt_min + tuning.tokens_per_prompt_max) / 2 * ideas.mult('tokens_per_prompt');
    const tokens = Math.round(n * each);
    state.tokens += tokens;
    state.promptsSent += n;
    state.promptBank += n;
    state.clockPrompts += n;
    state.autoPrompts = (state.autoPrompts || 0) + n;
    hooks.onFire?.(n); // main.js: shows the prompt in the Vibe Code chat so you SEE it working
    return tokens;
  }

  // Real clock, not frame time: a slow or hidden window never falls behind.
  function update() {
    const now = Date.now();
    if (!on() || blocked()) { state.autoNext = 0; return; } // paused: no catch-up later
    const step = seconds() * 1000;
    if (!state.autoNext) state.autoNext = now + Math.min(step, 1500); // first one right away, so buying it visibly works
    let n = 0;
    while (now >= state.autoNext) { state.autoNext += step; n++; }
    if (n) send(n);
  }

  // On load: what piled up while the game was closed. Null if nothing did.
  function offline() {
    if (!on() || !state.autoNext) return null;
    const now = Date.now(), step = seconds() * 1000;
    const from = Math.max(state.autoNext - step, now - tuning.offline_max_hours * 3600e3);
    const n = Math.floor((now - from) / step);
    state.autoNext = now + step;
    if (n < 1) return null;
    const t0 = state.tokens, sent = send(n);
    if (!sent) return null;
    return { seconds: (now - from) / 1000, prompts: sent, tokens: state.tokens - t0, name: 'AUTO', stopped: blocked() };
  }

  return { hooks, AUTO, SPEED, APPROVE, blocked, approve, autoApprove, visible, buy, toggle, price, owned, on, seconds, update, offline };
}
