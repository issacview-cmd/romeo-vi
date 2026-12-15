// FOCUS: Romeo's energy. No cap.
//   Each Vibe code click costs focus_per_prompt.
//   Over 100 he works faster: every 10 extra Focus = +0.1x (150 = 1.5x).
//   Extra above 100 drains on its own, faster the bigger the stack.
//   At 0 he's fried and can't prompt until he drinks a soda, smokes or naps.
//   Napping (click the bed): free, no prompting for nap_seconds, then Focus fills to nap_fills_to.
//   Smoking: he can still prompt; when the joint ends, Focus fills to joint_fills_to.

export function createFocus({ state, tuning, notify, drainMultiplier, onFried, ideaMult = () => 1 }) {
  const smoking = () => Date.now() < state.smokingUntil;
  // SUPER FOCUS (owner): finish a whole joint (no strike-out) and for super_focus_seconds
  // prompts cost no Focus and Focus doesn't drain. The Focus bar glows in our colors.
  const superFocus = () => Date.now() < (state.superFocusUntil || 0);
  function giveSuperFocus() {
    state.superFocusUntil = Date.now() + (tuning.super_focus_seconds ?? 60) * 1000;
    globalThis.sfx?.synth?.('fanfare', 0.6);
    notify(`SUPER FOCUS! Prompts are free for ${tuning.super_focus_seconds ?? 60}s`, 'good');
  }

  // Speed bonus from Focus. Only extra Focus speeds him up; low Focus doesn't slow him.
  const bonus = () => Math.max(1, state.focus / 100);

  function spendPrompt() {
    if (superFocus()) return; // SUPER FOCUS: free prompts
    const cost = tuning.focus_per_prompt * drainMultiplier() * ideaMult('focus_cost');
    state.focus = Math.max(0, state.focus - cost);
    notify(`-${Math.round(cost)} Focus`, 'bad', true);
    if (state.focus === 0 && onFried) onFried();
  }

  function add(amount, why) {
    state.focus += amount;
    notify(`+${amount} Focus (${why})`, 'good');
  }

  function smoke() {
    if (smoking() || state.weed < 1) return false;
    state.weed -= 1;
    state.smokingUntil = Date.now() + tuning.joint_seconds * 1000;
    globalThis.sfx?.play('joint_light');
    state.smokePending = true;
    state.restKind = 'joint';
    notify('Lit up. Still vibe coding', 'neutral');
    return true;
  }

  // Free fallback so he's never stuck: a nap in bed.
  function nap() {
    if (smoking()) return false;
    state.smokingUntil = Date.now() + tuning.nap_seconds * 1000;
    state.smokePending = true;
    state.restKind = 'nap';
    notify('Napping. Not working', 'neutral');
    return true;
  }
  const restLabel = () => state.restKind === 'nap' ? 'Napping…' : 'Smoking…';

  function update(dt) {
    if (state.smokePending && !smoking()) {
      state.smokePending = false;
      const before = state.focus;
      const nap = state.restKind === 'nap';
      state.focus = Math.max(state.focus, nap ? tuning.nap_fills_to * ideaMult('sleep_focus') : tuning.joint_fills_to);
      notify(`+${Math.round(state.focus - before)} Focus (${nap ? 'nap' : 'joint'})`, 'good');
    }
    const extra = state.focus - 100;
    if (extra > 0 && !superFocus() && !(smoking() && state.restKind === 'joint')) { // no drain mid-joint: let it balloon
      const drain = (tuning.focus_overflow_drain_per_second + extra * 0.01) * drainMultiplier() * ideaMult('focus_drain') * dt;
      state.focus = Math.max(100, state.focus - drain);
    }
  }

  // Owner left it to Claude (2026-12-14): he keeps prompting while he smokes a joint. Naps still stop him.
  const napping = () => smoking() && state.restKind === 'nap';
  const canPrompt = () => state.focus > 0 && !napping();

  return { superFocus, giveSuperFocus, bonus, spendPrompt, add, smoke, nap, restLabel, smoking, napping, canPrompt, update };
}
