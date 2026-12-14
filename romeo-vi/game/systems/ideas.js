// IDEAS: the Mind tree. Romeo spends prompts (the prompt bank) on ideas in his
// head. Rows come from the sheet's Mind tree tab; rows marked "Cut" in
// Your call are skipped.
// Effects (column "Effect (for the code)", several joined with |):
//   mult:key:N    multiplies something (tokens_per_prompt, prompts_per_click,
//                 player_click, bot_output, cooldown, rogue, wander,
//                 charge_time, focus_cost, focus_drain, sleep_focus, weekly_pay)
//   add:key:N     adds to something (soda_focus, focus_start)
//   unlock:id     lets a computer / bot / chair / desk tier up
//   words:x / isms:x   new prompt words or Romeo-isms (rule "idea:<id>" in those tabs)
//   cash:weekly_pay:N  one-time cash, N paychecks
//   weed:free_payday   a free joint each payday
// Saved: state.ideas = { idea_id: 1 }.

export function createIdeas({ state, tuning, rows, notify }) {
  state.ideas ??= {};
  const ideas = rows.filter(r => r.id && String(r.your_call).toLowerCase() !== 'cut').map(r => ({
    id: r.id, name: r.idea, branch: r.branch, depth: Number(r.depth), cost: Number(r.cost_prompts),
    needs: r.needs_first || '', what: r.what_it_does,
    effects: String(r.effect_for_the_code || '').split('|').map(s => s.trim()).filter(Boolean),
  }));
  const byId = Object.fromEntries(ideas.map(i => [i.id, i]));
  const branches = [...new Set(ideas.map(i => i.branch))];

  const owned = id => !!state.ideas[id];
  // You can see an idea once what it needs is bought (or it needs nothing).
  const revealed = i => !i.needs || !byId[i.needs] || owned(i.needs);
  const canBuy = i => !owned(i.id) && revealed(i) && state.promptBank >= i.cost;

  // Every owned effect of one kind, split into parts.
  function effects(kind) {
    const out = [];
    for (const id in state.ideas) for (const e of byId[id]?.effects || []) {
      const parts = e.split(':');
      if (parts[0] === kind) out.push(parts.slice(1));
    }
    return out;
  }
  const mult = key => effects('mult').filter(p => p[0] === key).reduce((a, p) => a * Number(p[1]), 1);
  const add = key => effects('add').filter(p => p[0] === key).reduce((a, p) => a + Number(p[1]), 0);
  const has = (kind, key) => effects(kind).some(p => p[0] === key);

  // One paycheck right now (same math as payday in economy.js).
  const paycheck = () => (tuning.pay_first + tuning.pay_raise * state.paydaysPaid) * mult('weekly_pay');

  function buy(id) {
    const i = byId[id];
    if (!i || !canBuy(i)) return false;
    state.promptBank -= i.cost;
    state.ideas[id] = 1;
    notify(`New idea: ${i.name}`, 'good');
    for (const e of i.effects) {
      const [k, , n] = e.split(':');
      if (k === 'cash') {
        const cash = Math.round(paycheck() * Number(n));
        state.money += cash;
        state.moneyEarned += cash;
        notify(`+$${cash.toLocaleString()} (${i.name})`, 'good');
      }
    }
    return true;
  }

  return { ideas, byId, branches, owned, revealed, canBuy, buy, mult, add, has, paycheck };
}
