// RULES: reads the little rule words the sheet uses for the code.
//   Numbers: "1,100" -> 1100, "15%" -> 0.15
//   Unlock rules: start | prompts>=60 | paydays>=1 | agents>=10 |
//                 opening:20 | owned:agent_intern>=5 | event:ram_problem
//   Effects: none | focus+40 | weed+1 | focus_drain*0.8

export function num(v) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (s.endsWith('%')) return Number(s.slice(0, -1)) / 100;
  return Number(s);
}

// Is this rule met right now?
export function unlocked(rule, state) {
  rule = String(rule || 'start').trim();
  if (rule === 'start') return true;
  let m;
  if ((m = rule.match(/^opening:(\d+)$/))) return state.openingIndex >= Number(m[1]);
  if ((m = rule.match(/^prompts>=(\d+)$/))) return state.promptsSent >= Number(m[1]);
  if ((m = rule.match(/^paydays>=(\d+)$/))) return state.paydaysPaid >= Number(m[1]);
  if ((m = rule.match(/^agents>=(\d+)$/))) {
    const total = Object.entries(state.owned).filter(([id]) => id.startsWith('agent_')).reduce((a, [, n]) => a + n, 0);
    return total >= Number(m[1]);
  }
  if ((m = rule.match(/^owned:(\w+)>=(\d+)$/))) return (state.owned[m[1]] || 0) >= Number(m[2]);
  if ((m = rule.match(/^event:(\w+)$/))) return !!state.events[m[1]];
  // Computers owned (computers>=4)
  if ((m = rule.match(/^computers>=(\d+)$/))) return Object.keys(state.slots || {}).filter(k => k.startsWith('pc_')).length >= Number(m[1]);
  // An idea bought in the Mind tree (idea:g_horses)
  if ((m = rule.match(/^idea:(\w+)$/))) return !!state.ideas?.[m[1]];
  console.warn('Unknown unlock rule:', rule);
  return false;
}

// Splits "focus+40" into { key: 'focus', op: '+', amount: 40 }.
export function parseEffect(effect) {
  const m = String(effect || 'none').match(/^(\w+)([+*])([\d.]+)$/);
  return m ? { key: m[1], op: m[2], amount: Number(m[3]) } : null;
}
