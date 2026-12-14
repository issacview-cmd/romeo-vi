// CLOCK: in-game time. Every prompt is one hour (hours_per_prompt in Tuning),
// whoever sends it: Romeo, agents, robots, managers. Day 1 is a Monday.

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function totalHours(state, tuning) {
  return tuning.start_hour + state.clockPrompts * tuning.hours_per_prompt;
}

export function gameTime(state, tuning) {
  const hours = totalHours(state, tuning);
  const day = Math.floor(hours / 24) + 1;
  const hour = Math.floor(hours % 24);
  const clock = `${DAYS[(day - 1) % 7]} ${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
  return { day, hour, clock };
}

// How many paydays should have happened by now (Friday 9 AM each week).
export function paydaysDue(state, tuning) {
  return timesPassed(totalHours(state, tuning), (tuning.payday_weekday - 1) * 24 + tuning.payday_hour);
}

// How many times a weekly moment (`first` = hours into week 1) has passed by `hours`.
export const timesPassed = (hours, first) => hours < first ? 0 : Math.floor((hours - first) / 168) + 1;
