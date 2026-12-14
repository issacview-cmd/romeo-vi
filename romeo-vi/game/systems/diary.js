// DIARY: what the Calendar shows besides paydays.
//   - tokens burned each game day (every prompt is 1 hour, so every day has ~24
//     prompts; tokens per day is the number that actually grows)
//   - milestone days (first bot, first payday, first rogue computer, server room)
//   - the GTA VI release day: when the clock reaches it, it's DELAYED and jumps further out
// Saved in state.dayTokens, state.milestones and state.gta.

import { gameTime } from './clock.js';

export function createDiary({ state, tuning, notify }) {
  state.dayTokens ??= {};
  state.milestones ??= {};
  state.gta ??= { day: 30, delays: 0, delayedDays: [] };
  let lastTokens = state.tokens;

  const MILESTONES = {
    first_bot: ['First bot', () => Object.keys(state.slots || {}).some(s => s.startsWith('bot_'))],
    first_payday: ['First payday', () => state.paydaysPaid >= 1],
    first_rogue: ['First rogue computer', () => Object.values(state.slots || {}).some(p => p.rogue)],
    server_room: ['Server room', () => (state.roomsOwned || []).length > 1],
  };

  function update() {
    const { day } = gameTime(state, tuning);
    const gained = state.tokens - lastTokens;
    lastTokens = state.tokens;
    if (gained > 0 && !state.dayTokens[day]) {
      // A new day: keep the best day, drop days older than 60.
      const best = bestDay();
      for (const d of Object.keys(state.dayTokens)) if (Number(d) < day - 60 && Number(d) !== best) delete state.dayTokens[d];
    }
    if (gained > 0) state.dayTokens[day] = (state.dayTokens[day] || 0) + gained;

    for (const [id, [name, done]] of Object.entries(MILESTONES)) {
      if (!state.milestones[id] && done()) { state.milestones[id] = day; notify(`Milestone: ${name} (Day ${day})`, 'good'); }
    }

    // GTA VI: reaching the day delays it again, a bit longer each time.
    if (day >= state.gta.day) {
      state.gta.delayedDays.push(state.gta.day);
      if (state.gta.delayedDays.length > 20) state.gta.delayedDays.shift();
      state.gta.delays++;
      state.gta.day = day + Math.round(14 + 7 * state.gta.delays + Math.random() * 14);
      notify(`GTA VI delayed again. New date: Day ${state.gta.day}`, 'neutral');
    }
  }

  // The day with the most tokens so far (gold star).
  function bestDay() {
    let best = null, most = 0;
    for (const [d, n] of Object.entries(state.dayTokens)) if (n > most) { most = n; best = Number(d); }
    return best;
  }

  return { update, bestDay, MILESTONES };
}
